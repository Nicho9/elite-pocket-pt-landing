-- Synthetic PostgreSQL fixture only. Never run against a hosted project.
begin;
do $test$
declare
  ref constant text:='xihextvkmyznsunuyquy';
  today date:=(clock_timestamp() at time zone 'Asia/Dubai')::date;
  selected date:=today+14;
  base jsonb:=jsonb_build_object('live',false,'guest',repeat('G',43),'email','Guest@Example.Test',
    'bucket',repeat('K',43),'consent',true,'name','Guest Buyer','code','INTENT50','startOn',selected);
  sale jsonb; saved jsonb; attempt jsonb; claim jsonb; actor jsonb;
  fingerprint text; settings jsonb;
begin
  if inet_server_addr() is not null or current_setting('port') <> '55128' then raise exception 'Local fixture required'; end if;
  select md5(prosrc) into strict fingerprint from pg_proc where proname='website_vip_intake';
  select to_jsonb(s) into strict settings from website_intake.settings s;
  if has_function_privilege('anon','public.website_transformation_intake(text,jsonb,text)','execute')
    or has_function_privilege('authenticated','public.website_transformation_intake(text,jsonb,text)','execute')
    or not has_function_privilege('service_role','public.website_transformation_intake(text,jsonb,text)','execute')
    or has_schema_privilege('service_role','website_intake','usage') then raise exception 'Permission leak'; end if;
  if public.website_transformation_intake('challenge_prepare',base||'{"startOn":"2027-02-30"}',ref)->>'error' is distinct from 'date'
    or public.website_transformation_intake('challenge_prepare',base||jsonb_build_object('startOn',today+15),ref)->>'error' is distinct from 'date'
    or public.website_transformation_intake('challenge_prepare',base||jsonb_build_object('startOn',today-1),ref)->>'error' is distinct from 'date'
    then raise exception 'Booking window'; end if;
  sale:=public.website_transformation_intake('challenge_prepare',base,ref);
  if sale->>'uid' is not null or sale->>'customer' is not null or sale->>'cents' is distinct from '9950'
    or sale->>'email' is distinct from 'guest@example.test'
    or (sale->>'start_at')::timestamptz is distinct from (selected::timestamp at time zone 'Asia/Dubai')
    or (sale->>'end_at')::timestamptz is distinct from ((selected+42)::timestamp at time zone 'Asia/Dubai')
    then raise exception 'Wrong guest, price or access period'; end if;
  if public.website_transformation_intake('challenge_prepare',base,ref) is distinct from sale
    or public.website_transformation_intake('challenge_prepare',base||jsonb_build_object('guest',repeat('H',43)),ref)->>'error' is distinct from 'duplicate'
    or public.website_transformation_intake('challenge_prepare',base||jsonb_build_object('startOn',selected-1),ref)->>'error' is distinct from 'duplicate'
    then raise exception 'Attempt takeover'; end if;
  attempt:=base||jsonb_build_object('id',sale->>'id');
  if public.website_transformation_intake('challenge_status',attempt-'guest',ref)->>'error' is distinct from 'ineligible'
    or public.website_transformation_intake('challenge_bind',attempt||'{"session":"cs_live_bad"}',ref)->>'error' is distinct from 'duplicate'
    then raise exception 'Unverified status or wrong mode'; end if;
  sale:=public.website_transformation_intake('challenge_bind',attempt||'{"session":"cs_test_cancel"}',ref);
  sale:=public.website_transformation_intake('challenge_settle',sale||'{"live":false,"state":"expired","event":"evt_cancel"}',ref);
  if sale->>'state' is distinct from 'expired' or sale->>'paid_at' is not null then raise exception 'Cancellation'; end if;
  sale:=public.website_transformation_intake('challenge_prepare',base,ref);
  sale:=public.website_transformation_intake('challenge_bind',sale||'{"live":false,"session":"cs_test_failed"}',ref);
  sale:=public.website_transformation_intake('challenge_settle',sale||'{"live":false,"payment":"pi_failed","state":"failed","event":"evt_fail"}',ref);
  if sale->>'state' is distinct from 'failed' or sale->>'paid_at' is not null then raise exception 'Failed payment'; end if;
  sale:=public.website_transformation_intake('challenge_prepare',base,ref);
  sale:=public.website_transformation_intake('challenge_bind',sale||'{"live":false,"session":"cs_test_success"}',ref);
  attempt:=sale||jsonb_build_object('live',false,'state','paid','payment','pi_success','paid_at',clock_timestamp(),'event','evt_success');
  saved:=public.website_transformation_intake('challenge_settle',attempt,ref);
  if saved->>'state' is distinct from 'paid' or saved->>'fulfilled_at' is not null
    or public.website_transformation_intake('challenge_settle',attempt,ref) is distinct from saved
    or public.website_transformation_intake('challenge_prepare',base,ref)->>'error' is distinct from 'duplicate'
    or (select count(*) from website_intake.receipts where order_id=(saved->>'id')::uuid)<>1
    then raise exception 'Duplicate or unverified purchase'; end if;
  attempt:=attempt||'{"recipient":"owner"}';
  claim:=public.website_transformation_intake('challenge_claim',attempt,ref);
  if claim->>'claim' is null or public.website_transformation_intake('challenge_claim',attempt,ref)->>'error' is distinct from 'retry'
    or public.website_transformation_intake('challenge_sent',attempt||claim||'{"provider":"mail_one"}',ref)->>'recorded' is distinct from 'true'
    or public.website_transformation_intake('challenge_claim',attempt,ref)->>'sent' is distinct from 'true'
    then raise exception 'Notification replay'; end if;
  attempt:=attempt||'{"recipient":"buyer"}';
  claim:=public.website_transformation_intake('challenge_claim',attempt,ref);
  update website_intake.transformation_delivery set lease_until=now()-interval '1 second' where order_id=(saved->>'id')::uuid and recipient='buyer';
  if public.website_transformation_intake('challenge_claim',attempt,ref)->>'claim' is null then raise exception 'Retry unavailable'; end if;
  update website_intake.transformation_delivery set first_attempt=now()-interval '24 hours' where order_id=(saved->>'id')::uuid and recipient='buyer';
  if public.website_transformation_intake('challenge_claim',attempt,ref)->>'error' is distinct from 'review' then raise exception 'Unsafe delayed retry'; end if;
  actor:=jsonb_build_object('actor',gen_random_uuid(),'live',false);
  if not (public.website_transformation_intake('challenge_purchases',actor,ref)->'purchases'
    @> jsonb_build_array(jsonb_build_object('id',saved->>'id','state','paid','owner_sent',true,'buyer_sent',false)))
    or public.website_transformation_intake('challenge_purchases',actor||'{"live":true}',ref)->'purchases' @> jsonb_build_array(jsonb_build_object('id',saved->>'id'))
    then raise exception 'Admin purchase filter'; end if;
  if fingerprint is distinct from (select md5(prosrc) from pg_proc where proname='website_vip_intake')
    or settings is distinct from (select to_jsonb(s) from website_intake.settings s) then raise exception 'VIP modified'; end if;
end $test$;
rollback;
