-- Commercial project only. A v1 reservation stays dated, including an open checkout.
begin;
set local lock_timeout='4s';
set local search_path=pg_catalog;
do $$ begin
  if current_user <> 'postgres' or (select project_ref from website_intake.settings where singleton)
      is distinct from 'xihextvkmyznsunuyquy' or
     (select md5(prosrc) from pg_proc where oid='public.website_transformation_intake(text,jsonb,text)'::regprocedure)
      is distinct from '60f113cecc95f0cbdb133f43fb7827a1'
    then raise exception 'Review commercial baseline'; end if;
end $$;
alter table website_intake.orders
  add column activate_on_login boolean not null default false,
  drop constraint commercial_identity,
  drop constraint orders_check1,
  add constraint orders_check1 check (state<>'paid' or
    (session is not null and paid_at is not null and (offer='vip')=(subscription is not null)
     and ((start_at is not null and end_at is not null and start_at<end_at)
       or (activate_on_login and start_at is null and end_at is null)))),
  add constraint login_window check (not activate_on_login or
    (offer='challenge' and uid is null and customer is null and vip_live is null
      and start_at is null and end_at is null and fulfilled_at is null)),
  add constraint commercial_identity check (
    (vip_live is null and vip_candidate is null and vip_activated_at is null and vip_sent_at is null and
      ((uid is not null and customer is not null) or
       (offer='challenge' and uid is null and customer is null and subscription is null
        and ((activate_on_login and start_at is null and end_at is null) or
            (start_at is not null and end_at=start_at+interval '1008 hours' and end_at is not null)) and (state<>'paid' or payment is not null))))
    or (vip_live is not null and offer='vip' and customer is not null
        and (session is null or session ~ (case when vip_live then '^cs_live_' else '^cs_test_' end))
        and (uid is null)=(vip_activated_at is null)
        and (uid is null or (paid_at is not null and subscription is not null
          and (vip_candidate is null or vip_candidate=uid)))
        and (vip_sent_at is null or vip_activated_at is not null))
  );

alter table website_intake.transformation_bookings
  alter column start_on drop not null,
  drop constraint transformation_bookings_consent_version_check,
  add constraint transformation_bookings_consent_version_check check (
    (consent_version='six-week-v1' and start_on is not null) or
    (consent_version='six-week-v2' and start_on is null));

create or replace function public.website_transformation_intake(op text, p jsonb, target text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  sale website_intake.orders;
  booking website_intake.transformation_bookings;
  delivery website_intake.transformation_delivery;
  ts timestamptz := clock_timestamp();
  attempts integer; paid timestamptz;
  outcome text; destination text; mail_claim uuid;
  contact text := lower(btrim(p->>'email'));
  is_live boolean := (p->>'live')::boolean;
begin
  if target is distinct from 'xihextvkmyznsunuyquy' or
     (select project_ref from website_intake.settings where singleton) is distinct from target
     or is_live is null then raise exception 'Commercial target mismatch'; end if;
  if op='challenge_ready' then
    return jsonb_build_object('code','INTENT50','activationHours',168);
  elsif op='challenge_purchases' then
    if (p->>'actor')::uuid is null then return '{"error":"ineligible"}'; end if;
    return jsonb_build_object('purchases',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',o.id,'name',o.name,'email',o.email,'state',o.state,'cents',o.cents,
        'activate_on_login',o.activate_on_login,'start_at',o.start_at,'end_at',o.end_at,'paid_at',o.paid_at,'fulfilled_at',o.fulfilled_at,
        'owner_sent',exists(select from website_intake.transformation_delivery d
          where d.order_id=o.id and d.recipient='owner' and d.sent_at is not null),
        'buyer_sent',exists(select from website_intake.transformation_delivery d
          where d.order_id=o.id and d.recipient='buyer' and d.sent_at is not null)
      ) order by o.created_at desc)
      from website_intake.orders o join website_intake.transformation_bookings b on b.order_id=o.id
      where o.offer='challenge' and b.live=is_live and o.state in ('paid','review','refunded')
    ),'[]'::jsonb));
  elsif op='challenge_prepare' then
    if coalesce(p->>'guest','') !~ '^[A-Za-z0-9_-]{43}$' or coalesce(p->>'bucket','') !~ '^[A-Za-z0-9_-]{43}$'
       or p->>'code' is distinct from 'INTENT50' or p->'consent' is distinct from 'true'::jsonb
       or coalesce(contact,'') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
       or length(contact)>254 or length(btrim(coalesce(p->>'name',''))) not between 2 and 100
       or (p->>'name') ~ '[[:cntrl:]]'
       or p ? 'startOn' or p->>'terms' is distinct from 'six-week-v2'
       then return '{"error":"ineligible"}'; end if;
    insert into website_intake.throttle as t values(p->>'bucket',1,ts+interval '15 minutes')
      on conflict(k) do update set hits=case when t.until_at<=ts then 1 else t.hits+1 end,
        until_at=case when t.until_at<=ts then excluded.until_at else t.until_at end returning hits into attempts;
    if attempts>10 then return '{"error":"limited"}'; end if;

    -- Existing unique_contact also prevents races with any legacy checkout.
    perform pg_advisory_xact_lock(hashtextextended('six-week:'||contact,0));
    select * into sale from website_intake.orders where offer='challenge' and email=contact and state<>'expired' for update;
    if found then
      select * into booking from website_intake.transformation_bookings where order_id=sale.id;
      if not found or booking.live<>is_live then return '{"error":"duplicate"}'; end if;
      if sale.state='failed' or (sale.state='creating' and sale.session is null and sale.expires_at<=ts) then
        -- A failed asynchronous session is terminal. Never release a bound open
        -- session on the clock alone, as payment evidence could still be in flight.
        update website_intake.orders set state='expired',revision=revision+1 where id=sale.id;
      elsif booking.guest_hash=p->>'guest' and booking.consent_version='six-week-v2' and sale.name=p->>'name'
            and sale.state in ('creating','open') then return to_jsonb(sale);
      else return '{"error":"duplicate"}'; end if;
    end if;
    insert into website_intake.orders(offer,source_id,name,email,expires_at,cents,activate_on_login)
      values('challenge',gen_random_uuid(),p->>'name',contact,ts+interval '45 minutes',9950,true)
      returning * into sale;
    insert into website_intake.transformation_bookings values(sale.id,p->>'guest',is_live,null,'six-week-v2','INTENT50');
    return to_jsonb(sale);
  end if;

  select * into sale from website_intake.orders where id=(p->>'id')::uuid and offer='challenge' and uid is null for update;
  if not found then return '{"error":"ineligible"}'; end if;
  select * into booking from website_intake.transformation_bookings where order_id=sale.id and live=is_live;
  if not found then return '{"error":"ineligible"}'; end if;
  if op='challenge_setup' then
    if not sale.activate_on_login or booking.consent_version<>'six-week-v2' or sale.removed_at is not null
      or sale.state<>'paid' or sale.payment is null then return '{"error":"ineligible"}'; end if;
    if p->>'bucket' is not null then
      insert into website_intake.throttle as t values(p->>'bucket',1,ts+interval '15 minutes')
        on conflict(k) do update set hits=case when t.until_at<=ts then 1 else t.hits+1 end,
          until_at=case when t.until_at<=ts then excluded.until_at else t.until_at end returning hits into attempts;
      if attempts>8 then return '{"error":"limited"}'; end if;
    end if;
    return to_jsonb(sale);
  elsif op='challenge_status' then
    if booking.guest_hash is distinct from p->>'guest' then return '{"error":"ineligible"}'; end if;
    return to_jsonb(sale);
  elsif op='challenge_bind' then
    if sale.state not in ('creating','open') or (sale.session is not null and sale.session is distinct from p->>'session')
       or coalesce(p->>'session','') !~ (case when is_live then '^cs_live_' else '^cs_test_' end)
       then return '{"error":"duplicate"}'; end if;
    update website_intake.orders set state='open',session=p->>'session' where id=sale.id returning * into sale;
    return to_jsonb(sale);
  elsif op='challenge_settle' then
    if sale.session is null or sale.session is distinct from p->>'session'
       or coalesce(p->>'event','') !~ '^(evt_|read-)' then return '{"error":"ineligible"}'; end if;
    if exists(select from website_intake.receipts where event_id=p->>'event' and order_id=sale.id)
      then return to_jsonb(sale); end if;
    if sale.revision is distinct from (p->>'revision')::int then return '{"error":"retry"}'; end if;
    outcome:=p->>'state';
    if outcome is null or outcome not in ('paid','expired','failed','refunded','review')
       or sale.state in ('expired','failed','refunded','creating')
       or (sale.state in ('paid','review') and outcome in ('expired','failed'))
       or (sale.state='review' and outcome='paid')
       or (outcome<>'expired' and coalesce(p->>'payment','') !~ '^pi_')
       or (sale.payment is not null and sale.payment is distinct from p->>'payment')
       then return '{"error":"review"}'; end if;
    if outcome='paid' then
      paid:=(p->>'paid_at')::timestamptz;
      if paid is null or paid<date_trunc('second',sale.created_at) or paid>ts+interval '2 minutes'
         or paid>=sale.end_at then outcome:='review'; end if;
    end if;
    update website_intake.orders set state=outcome,revision=revision+1,payment=p->>'payment',
      paid_at=case when outcome='paid' then coalesce(paid_at,paid) else paid_at end
      where id=sale.id returning * into sale;
    insert into website_intake.receipts(event_id,order_id,result) values(p->>'event',sale.id,outcome);
    return to_jsonb(sale);
  elsif op in ('challenge_claim','challenge_sent') then
    destination:=p->>'recipient';
    if sale.state<>'paid' or sale.payment is distinct from p->>'payment' or sale.paid_at is null
       or destination is null or destination not in ('owner','buyer') then return '{"error":"ineligible"}'; end if;
    if op='challenge_sent' then
      update website_intake.transformation_delivery set sent_at=ts,provider_id=p->>'provider'
        where order_id=sale.id and recipient=destination and claim=(p->>'claim')::uuid
          and sent_at is null and length(p->>'provider')>0;
      if not found then return '{"error":"retry"}'; end if;
      return '{"recorded":true}';
    end if;
    select * into delivery from website_intake.transformation_delivery where order_id=sale.id and recipient=destination;
    if delivery.sent_at is not null then return '{"sent":true}'; end if;
    -- Provider keys last 24 hours. Never retry an ambiguous send outside that
    -- window. Surface missing receipts to the administrator for manual review.
    if delivery.first_attempt<=ts-interval '23 hours' then return '{"error":"review"}'; end if;
    if delivery.lease_until>ts then return '{"error":"retry"}'; end if;
    mail_claim:=gen_random_uuid();
    insert into website_intake.transformation_delivery(order_id,recipient,first_attempt,lease_until,claim)
      values(sale.id,destination,ts,ts+interval '90 seconds',mail_claim)
      on conflict(order_id,recipient) do update set lease_until=excluded.lease_until,claim=excluded.claim;
    return jsonb_build_object('claim',mail_claim);
  end if;
  raise exception 'Unsupported transformation operation';
end $$;
revoke all on function public.website_transformation_intake(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.website_transformation_intake(text,jsonb,text) to service_role;
notify pgrst, 'reload schema';
commit;
