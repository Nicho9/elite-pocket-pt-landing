-- One transaction, commercial project only. The existing VIP RPC, settings,
-- registrations, indexes, rows and permissions are deliberately left in place.
begin;
set local search_path = pg_catalog;
set local lock_timeout = '4s';
do $guard$
begin
  if current_user <> 'postgres'
     or (select project_ref from website_intake.settings where singleton) is distinct from 'xihextvkmyznsunuyquy'
     or (select project from d06_private.identity) is distinct from 'xihextvkmyznsunuyquy'
     or (select md5(prosrc) from pg_proc where oid='public.website_vip_intake(text,jsonb,text)'::regprocedure)
        is distinct from '1a0763cfb425ef3e3eef8e9c711e1c65'
  then raise exception 'Unexpected project or commercial baseline'; end if;
end $guard$;

-- Stripe guest payments have neither an app UID nor a reusable Stripe Customer.
alter table website_intake.orders
  alter column uid drop not null, alter column customer drop not null,
  add constraint commercial_identity check (
    (uid is not null and customer is not null) or
    (offer='challenge' and uid is null and customer is null and subscription is null
      and start_at is not null and end_at=start_at+interval '1008 hours'
      and end_at is not null and (state<>'paid' or payment is not null))
  );

create table website_intake.transformation_bookings(
  order_id uuid primary key references website_intake.orders,
  guest_hash text not null check(guest_hash ~ '^[A-Za-z0-9_-]{43}$'),
  live boolean not null,
  start_on date not null check(start_on >= date '2027-01-01'),
  consent_version text not null check(consent_version='six-week-v1'),
  code text not null check(code='INTENT50')
);
create table website_intake.transformation_delivery(
  order_id uuid references website_intake.transformation_bookings,
  recipient text check(recipient in ('owner','buyer')),
  first_attempt timestamptz not null, lease_until timestamptz not null,
  claim uuid not null, sent_at timestamptz, provider_id text,
  primary key(order_id,recipient)
);
alter table website_intake.transformation_bookings enable row level security;
alter table website_intake.transformation_delivery enable row level security;
revoke all on website_intake.transformation_bookings, website_intake.transformation_delivery
  from public,anon,authenticated,service_role;

-- Only the commercial server can use this interface. No app accounts, seats,
-- programme assignments or subscriptions are created here.
create function public.website_transformation_intake(op text, p jsonb, target text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  sale website_intake.orders;
  booking website_intake.transformation_bookings;
  delivery website_intake.transformation_delivery;
  ts timestamptz := clock_timestamp();
  today date := (ts at time zone 'Asia/Dubai')::date;
  chosen date; start_time timestamptz; attempts integer; paid timestamptz;
  outcome text; destination text; mail_claim uuid;
  contact text := lower(btrim(p->>'email'));
  is_live boolean := (p->>'live')::boolean;
begin
  if target is distinct from 'xihextvkmyznsunuyquy' or
     (select project_ref from website_intake.settings where singleton) is distinct from target
     or is_live is null then raise exception 'Commercial target mismatch'; end if;
  if op='challenge_ready' then
    return jsonb_build_object('code','INTENT50','min',greatest(date '2027-01-01',today),'max',today+14);
  elsif op='challenge_purchases' then
    if (p->>'actor')::uuid is null then return '{"error":"ineligible"}'; end if;
    return jsonb_build_object('purchases',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',o.id,'name',o.name,'email',o.email,'state',o.state,'cents',o.cents,
        'start_at',o.start_at,'end_at',o.end_at,'paid_at',o.paid_at,'fulfilled_at',o.fulfilled_at,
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
       or coalesce(p->>'startOn','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       then return '{"error":"ineligible"}'; end if;
    begin
      chosen:=(p->>'startOn')::date;
    exception when datetime_field_overflow or invalid_datetime_format then return '{"error":"date"}';
    end;
    if chosen not between greatest(date '2027-01-01',today) and today+14 then return '{"error":"date"}'; end if;
    start_time:=chosen::timestamp at time zone 'Asia/Dubai';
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
      elsif booking.guest_hash=p->>'guest' and booking.start_on=chosen and sale.name=p->>'name'
            and sale.state in ('creating','open') then return to_jsonb(sale);
      else return '{"error":"duplicate"}'; end if;
    end if;
    insert into website_intake.orders(offer,source_id,name,email,expires_at,cents,start_at,end_at)
      values('challenge',gen_random_uuid(),p->>'name',contact,ts+interval '45 minutes',9950,
        start_time,(chosen+42)::timestamp at time zone 'Asia/Dubai') returning * into sale;
    insert into website_intake.transformation_bookings values(sale.id,p->>'guest',is_live,chosen,'six-week-v1','INTENT50');
    return to_jsonb(sale);
  end if;

  select * into sale from website_intake.orders where id=(p->>'id')::uuid and offer='challenge' and uid is null for update;
  if not found then return '{"error":"ineligible"}'; end if;
  select * into booking from website_intake.transformation_bookings where order_id=sale.id and live=is_live;
  if not found then return '{"error":"ineligible"}'; end if;
  if op='challenge_status' then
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
