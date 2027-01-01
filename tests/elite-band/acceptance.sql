-- Run only in an isolated database with Supabase Auth and the band migration.
-- A verified, active QA profile and an inactive QA profile are required.
-- psql -v ON_ERROR_STOP=1 -f tests/elite-band/acceptance.sql
begin;
do $$begin
 if inet_server_addr() is not null or current_setting('listen_addresses')<>'' then raise exception 'local socket only'; end if;
 if has_function_privilege('anon','public.elite_band_v1(text,jsonb)','execute')
  or has_function_privilege('authenticated','public.elite_band_v1(text,jsonb)','execute')
  or has_table_privilege('authenticated','elite_band.orders','SELECT') then raise exception 'privilege leak'; end if;
end$$;
do $$
declare
 existing public."User"; other public."User"; r jsonb; k uuid:=gen_random_uuid(); pid uuid:=gen_random_uuid();
 i jsonb; receipt jsonb; first_access timestamptz; vendor text; initial int;
begin
 select * into strict existing from public."User" where email like 'band-qa-%@example.test' and subscription_status='active';
 select * into strict other from public."User" where email like 'band-qa-%@example.test' and subscription_status is null and role='user' limit 1;
 i:=public.elite_band_v1('availability','{}');
 initial:=(i->>'held')::int+1;
 perform public.elite_band_v1('configure',jsonb_build_object('revision',i->'revision','on_hand',initial,'enabled',true,'countries','["US"]'::jsonb));
 r:=public.elite_band_v1('reserve',jsonb_build_object('id',k,'uid',other.id,'sku','member','email',other.email));
 assert r->>'ineligible'='true';
 foreach vendor in array array['apple','google','stripe'] loop
   -- The test harness models provider-specific billing outside the access projection.
   -- Authenticated checks read the same projected status for every provider.
   k:=gen_random_uuid();
   r:=public.elite_band_v1('reserve',jsonb_build_object('id',k,'uid',existing.id,'sku','member','email',existing.email,'source',vendor));
   assert r->>'state'='held';
   perform public.elite_band_v1('release',jsonb_build_object('id',k));
 end loop;
 assert (select u from public."User" u where u.id=existing.id) is not distinct from existing;
 k:=gen_random_uuid();
 perform public.elite_band_v1('reserve',jsonb_build_object('id',k,'sku','bundle','source','local'));
 assert public.elite_band_v1('reserve',jsonb_build_object('id',pid,'sku','bundle'))->>'closed'='true';
 perform public.elite_band_v1('attach',jsonb_build_object('id',k,'session','cs_test_fixture'));
 assert public.elite_band_v1('activate',jsonb_build_object('id',k))->>'activated_at' is null;
 receipt:=jsonb_build_object('id',k,'session','cs_test_fixture','sku','bundle','payment',pid,'charge',pid,
  'cents',26900,'paid',now(),'email',other.email,'delivery','{"address":{"country":"US"}}'::jsonb);
 begin
   perform public.elite_band_v1('paid',receipt||'{"cents":10400}');
   raise exception 'Wrong price accepted';
 exception when check_violation then null; end;
 begin
   perform public.elite_band_v1('paid',receipt||'{"delivery":{"address":{"country":"GB"}}}');
   raise exception 'Wrong destination accepted';
 exception when raise_exception then if sqlerrm<>'Receipt mismatch' then raise; end if;end;
 perform public.elite_band_v1('paid',receipt);
 perform public.elite_band_v1('paid',receipt);
 r:=public.elite_band_v1('activate',jsonb_build_object('id',k));
 assert (r->>'owner_id')::uuid=other.id;
 first_access:=(r->>'expires_at')::timestamptz;
 assert first_access=now()+interval '12 months';
 assert public.elite_band_v1('activate',jsonb_build_object('id',k))=r;
 assert (public.elite_band_v1('availability','{}')->>'on_hand')::int=initial-1;
 perform set_config('request.jwt.claim.sub',other.id::text,true);
 assert public.user_has_app_access(other.id);
 update elite_band.orders set activated_at=now()-interval '13 months',expires_at=now()-interval '1 day' where id=k;
 assert not public.user_has_app_access(other.id);
 assert (select u from public."User" u where u.id=other.id) is not distinct from other;
 raise notice 'PASS private RPC, eligibility, stock, price, country, duplicate events, existing account, access, expiry, unchanged profiles';
end$$;
rollback;
