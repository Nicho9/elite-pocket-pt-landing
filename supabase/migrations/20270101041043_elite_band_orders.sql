-- Main app project. The deployment explicitly opens stock after verification.
set local lock_timeout='4s';
do $$ begin
 if (select md5(prosrc) from pg_proc where oid='public.user_has_app_access(uuid)'::regprocedure)
   is distinct from 'e443492cf794d32eabb5162ab057b53f' then raise exception 'Access predicate changed, review before applying'; end if;
end $$;
create schema elite_band;
revoke all on schema elite_band from public,anon,authenticated,service_role;
create table elite_band.inventory(
 singleton boolean primary key default true check(singleton), enabled boolean not null default false,
 on_hand int not null default 0 check(on_hand between 0 and 10000),
 countries text[] not null default '{*}', revision int not null default 0
);
insert into elite_band.inventory default values;
-- A reservation has no paid receipt, delivery data or grant until Stripe confirms payment.
create table elite_band.orders(
 id uuid primary key, sku text not null check(sku in ('member','bundle')),
 owner_id uuid, email text, created_at timestamptz not null default now(),
 source_hash text, countries text[] not null, session_id text unique,
 state text not null default 'held' check(state in ('held','released','paid','refunded','disputed')),
 payment_id text unique, charge_id text unique, paid_at timestamptz, cents int,
 delivery jsonb, activated_at timestamptz, expires_at timestamptz,
 dispatched_at timestamptz, tracking text, costs jsonb not null default '{}',
 messages jsonb not null default '{}', revision int not null default 0,
 check ((paid_at is null and state in ('held','released')) or
   (paid_at is not null and state in ('paid','refunded','disputed') and payment_id is not null
    and charge_id is not null and session_id is not null and email is not null and delivery is not null
    and cents is not null and cents=case when sku='member' then 10400 else 26900 end)),
 check (activated_at is null or (sku='bundle' and owner_id is not null and expires_at>activated_at))
);
create index band_owner on elite_band.orders(owner_id,expires_at) where sku='bundle' and state='paid';
alter table elite_band.inventory enable row level security;
alter table elite_band.orders enable row level security;
revoke all on all tables in schema elite_band from public,anon,authenticated,service_role;
-- Existing invoker predicate keeps profile RLS and all its original entitlement sources.
create function elite_band.has_pass(who uuid) returns boolean language sql stable security definer
set search_path=pg_catalog as $$
 select exists(select from elite_band.orders where owner_id=who and sku='bundle'
  and state='paid' and activated_at<=now() and expires_at>now()
  and (who=auth.uid() or current_setting('role')='service_role'));
$$;
revoke all on function elite_band.has_pass(uuid) from public;
grant usage on schema elite_band to anon,authenticated,service_role;
grant execute on function elite_band.has_pass(uuid) to anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.user_has_app_access(uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
    select exists (
        select 1
        from public."User" u
        where u.id = uid
        and (
            u.role = 'admin'
            or elite_band.has_pass(u.id)
            or u.is_lifting_zone_member = true
            or (u.six_week_order is not null and u.six_week_revoked_at is null
                and now() >= (u.six_week_start::timestamp at time zone 'Asia/Dubai')
                and now() < u.six_week_expires_at)
            or u.partnership_program in ('lifting_zone','partner')
            or (
                u.subscription_status = 'active'
            )
            or (
                u.subscription_status in ('trial','trialing')
                and u.subscription_end_date >= now()
            )
        )
    );
$function$;

create function elite_band.manage(op text,p jsonb) returns jsonb language plpgsql security definer
set search_path=pg_catalog as $$
declare
 inv elite_band.inventory; o elite_band.orders; k uuid:=(p->>'id')::uuid;
 who uuid:=(p->>'uid')::uuid; addr text:=lower(trim(p->>'email')); a auth.users;
 held int; summary jsonb; msg text:=p->>'kind'; dest text[];
begin
 if op='finance' then
   return coalesce((select jsonb_agg(jsonb_build_object('id',id,'charge',charge_id,'paid',paid_at,
     'cents',cents,'sku',sku,'state',state,'costs',costs)) from elite_band.orders where paid_at is not null),'[]');
 end if;
 select * into strict inv from elite_band.inventory for update;
 -- Only release missing sessions once a Checkout can no longer be created.
 -- Attached holds wait for Stripe, including delayed payments.
 update elite_band.orders set state='released',source_hash=null,email=null
   where state='held' and session_id is null and created_at<now()-interval '40 minutes';
 select count(*) into held from elite_band.orders where state='held';
 if op='configure' then
   select array_agg(distinct val order by val) into dest from jsonb_array_elements_text(p->'countries') val;
   if (p->>'revision')::int is distinct from inv.revision or (p->>'on_hand')::int<held or
     dest is null or (dest<>'{*}' and exists(select from unnest(dest) x where x!~'^[A-Z]{2}$'))
     then return '{"conflict":true}'; end if;
   update elite_band.inventory set enabled=(p->>'enabled')::boolean,on_hand=(p->>'on_hand')::int,
     countries=dest,revision=revision+1 returning * into inv;
 end if;
 summary:=to_jsonb(inv)||jsonb_build_object('held',held,'available',inv.on_hand-held);
 if op in ('configure','availability') then return summary; end if;
 if op='admin' then return summary||jsonb_build_object('orders',coalesce(
   (select jsonb_agg(to_jsonb(b)-'source_hash'-'countries' order by paid_at desc)
     from elite_band.orders b where paid_at is not null),'[]'::jsonb)); end if;
 select * into o from elite_band.orders where id=k for update;
 if op='reserve' then
   if p->>'sku'='member' then
     if who is null or not exists(select from auth.users au join public."User" u on u.id=au.id
       where au.id=who and lower(au.email)=addr and au.deleted_at is null and au.email_confirmed_at is not null
        and (au.banned_until is null or au.banned_until<now()) and not au.is_anonymous
        and lower(u.email)=addr and public.user_has_app_access(who)
        and (u.role<>'admin' or u.subscription_status='active' or elite_band.has_pass(who)))
       then return '{"ineligible":true}'; end if;
   elsif p->>'sku'<>'bundle' or who is not null or addr is not null then raise exception 'Bad request'; end if;
   if o.id is not null then
     if o.state<>'held' or (o.owner_id,o.sku,o.source_hash) is distinct from (who,p->>'sku',p->>'source')
       then return '{"conflict":true}'; end if;
     return to_jsonb(o);
   end if;
   if not inv.enabled or held>=inv.on_hand then return '{"closed":true}'; end if;
   if (select count(*) from elite_band.orders where state='held' and
      (source_hash=p->>'source' or owner_id=who))>=2 then return '{"limit":true}'; end if;
   insert into elite_band.orders(id,sku,owner_id,email,countries,source_hash)
    values(k,p->>'sku',who,addr,inv.countries,p->>'source') returning * into o;
   return to_jsonb(o);
 end if;
 if o.id is null then raise exception 'Unknown reservation'; end if;
 if op='attach' then
   if o.state<>'held' or (o.session_id is not null and o.session_id<>p->>'session') then raise exception 'Hold conflict'; end if;
   update elite_band.orders set session_id=p->>'session' where id=k returning * into o;
 elsif op='release' and o.state='held' and o.session_id is not distinct from p->>'session' then
   update elite_band.orders set state='released',source_hash=null,email=null where id=k returning * into o;
 elsif op='paid' then
   if o.session_id is distinct from p->>'session' or o.sku is distinct from p->>'sku' or
      (o.sku='member' and o.email is distinct from addr) or addr is null or
      not coalesce(o.countries='{*}' or (p#>>'{delivery,address,country}')=any(o.countries),false)
      then raise exception 'Receipt mismatch'; end if;
   if o.state='held' then
     update elite_band.inventory set on_hand=on_hand-1,revision=revision+1;
     update elite_band.orders set state='paid',source_hash=null,email=addr,delivery=p->'delivery',
       payment_id=p->>'payment',charge_id=p->>'charge',paid_at=(p->>'paid')::timestamptz,
       cents=(p->>'cents')::int where id=k returning * into o;
   elsif (o.payment_id,o.charge_id) is distinct from (p->>'payment',p->>'charge')
     then raise exception 'Unexpected receipt'; end if;
 elsif op='activate' and o.sku='bundle' and o.state='paid' and o.activated_at is null then
   select * into a from auth.users where lower(trim(email))=o.email and deleted_at is null for update;
   if a.id is null and not exists(select from public."User" where lower(trim(email))=o.email)
     then return '{"missing":true}'; end if;
   if a.id is null or a.is_anonymous or a.email_confirmed_at is null or a.banned_until>now()
     or coalesce(a.email_change,'')<>'' or a.raw_app_meta_data->>'account_deletion_pending'='true'
     or exists(select from auth.users where lower(trim(email))=o.email and id<>a.id and deleted_at is null)
     or exists(select from public."User" where lower(trim(email))=o.email and id<>a.id)
     or not exists(select from public."User" where id=a.id and lower(trim(email))=o.email)
     then raise exception 'Account review required'; end if;
   update elite_band.orders set owner_id=a.id,activated_at=now(),expires_at=now()+interval '12 months'
     where id=k returning * into o;
 elsif op='sent' and msg in ('customer','owner','dispatch') then
   update elite_band.orders set messages=messages||jsonb_build_object(msg,p->>'receipt') where id=k returning * into o;
 elsif op='flag' and o.payment_id=p->>'payment' and p->>'state' in ('disputed','refunded') then
   update elite_band.orders set state=p->>'state',revision=revision+1 where id=k returning * into o;
 elsif op in ('dispatch','costs') then
   if (p->>'revision')::int is distinct from o.revision or o.paid_at is null then return '{"conflict":true}'; end if;
   if op='dispatch' then
     if o.state<>'paid' or o.dispatched_at is not null or o.owner_id is null then return '{"conflict":true}'; end if;
     update elite_band.orders set dispatched_at=now(),tracking=p->>'tracking',revision=revision+1 where id=k returning * into o;
   else
     update elite_band.orders set costs=p->'costs',revision=revision+1 where id=k returning * into o;
   end if;
 elsif op not in ('activate','read','release') then raise exception 'Unknown action';
 end if;
 return to_jsonb(o);
end $$;
revoke all on function elite_band.manage(text,jsonb) from public,anon,authenticated;
grant execute on function elite_band.manage(text,jsonb) to service_role;
create function public.elite_band_v1(op text,p jsonb) returns jsonb language sql security invoker
set search_path=pg_catalog as $$ select elite_band.manage(op,p); $$;
revoke all on function public.elite_band_v1(text,jsonb) from public,anon,authenticated;
grant execute on function public.elite_band_v1(text,jsonb) to service_role;
