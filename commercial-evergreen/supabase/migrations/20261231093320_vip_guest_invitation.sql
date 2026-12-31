-- Independent website intake only. The existing signed invitation and the
-- original bind/settle transactions remain authoritative for seats and payments.
begin;
set local lock_timeout='4s';
set local search_path=pg_catalog;
do $$
begin
  if (select project_ref from website_intake.settings where singleton) is distinct from 'xihextvkmyznsunuyquy'
    or (select md5(prosrc) from pg_proc where oid='public.website_vip_intake(text,jsonb,text)'::regprocedure)
       is distinct from '1a0763cfb425ef3e3eef8e9c711e1c65'
    or to_regclass('website_intake.transformation_bookings') is null
  then raise exception 'Wrong intake baseline'; end if;
end $$;

-- A null vip_live denotes an older authenticated order or a challenge.
-- A candidate is a conflict check only. uid is not assigned until payment.
alter table website_intake.orders
  add column vip_live boolean,
  add column vip_candidate uuid,
  add column vip_activated_at timestamptz,
  add column vip_sent_at timestamptz,
  add column vip_mail_started timestamptz,
  drop constraint commercial_identity,
  add constraint commercial_identity check (
    (vip_live is null and vip_candidate is null and vip_activated_at is null and vip_sent_at is null and
      ((uid is not null and customer is not null) or
       (offer='challenge' and uid is null and customer is null and subscription is null
        and start_at is not null and end_at=start_at+interval '1008 hours'
        and end_at is not null and (state<>'paid' or payment is not null))))
    or (vip_live is not null and offer='vip' and customer is not null
        and (session is null or session ~ (case when vip_live then '^cs_live_' else '^cs_test_' end))
        and (uid is null)=(vip_activated_at is null)
        and (uid is null or (paid_at is not null and subscription is not null
          and (vip_candidate is null or vip_candidate=uid)))
        and (vip_sent_at is null or vip_activated_at is not null))
  );
create unique index vip_one_pending_candidate on website_intake.orders(vip_candidate)
  where vip_candidate is not null and state<>'expired';

-- The service role cannot read the private schema directly. As with the
-- original intake, this is its sole interface for these operations.
create function public.website_vip_guest(op text,p jsonb,target text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  cfg website_intake.settings; sale website_intake.orders; app website_intake.cases;
  expiry timestamptz; ts timestamptz; proposed uuid:=(p->>'candidate')::uuid;
  live_mode boolean:=(p->>'live')::boolean; account_id uuid:=(p->>'uid')::uuid;
begin
  if target is distinct from 'xihextvkmyznsunuyquy' or live_mode is null then
    raise exception 'Invalid target'; end if;
  if op in ('vip_reservation','vip_prepare') then
    select * into strict cfg from website_intake.settings where singleton for update;
    ts:=clock_timestamp();
    if cfg.project_ref is distinct from target or not cfg.enabled or not coalesce(cfg.reconciled_until>ts,false)
      then return '{"error":"closed"}'; end if;
    select * into app from website_intake.cases where id=(p->>'source')::uuid and state='approved';
    select expires_at into expiry from website_intake.places where case_id=app.id and state='reserved'
      and expires_at=(p->>'deadline')::timestamptz and expires_at>ts;
    if expiry is null then return '{"error":"ineligible"}'; end if;
    if exists(select from website_intake.member_holds where (email=app.email or uid=proposed) and expires_at>ts)
      then return '{"error":"overlap"}'; end if;
    select * into sale from website_intake.orders where offer='vip' and state<>'expired'
      and (source_id=app.id or email=app.email or uid=proposed or vip_candidate=proposed);
    if found and (sale.source_id<>app.id or sale.email<>app.email or sale.vip_live is distinct from live_mode
       or sale.state not in ('open','creating') or sale.uid is not null)
      then return '{"error":"duplicate"}'; end if;
    if sale.id is null and expiry<ts+interval '31 minutes' then return '{"error":"deadline"}'; end if;
    if op='vip_reservation' then return jsonb_build_object('source',app.id,'email',app.email); end if;
    if app.email is distinct from p->>'email' or coalesce(p->>'customer','') !~ '^cus_[A-Za-z0-9]+$'
      then return '{"error":"ineligible"}'; end if;
    if sale.id is not null then
      if sale.customer is distinct from p->>'customer' or sale.vip_candidate is distinct from proposed
        then return '{"error":"overlap"}'; end if;
      return to_jsonb(sale);
    end if;
    insert into website_intake.orders(offer,source_id,name,email,expires_at,customer,cents,vip_live,vip_candidate)
    values('vip',app.id,app.name,app.email,least(expiry,ts+interval '23 hours'),p->>'customer',19900,live_mode,proposed)
    returning * into sale;
    return to_jsonb(sale);
  end if;
  select * into sale from website_intake.orders where id=(p->>'id')::uuid and offer='vip' and vip_live=live_mode for update;
  ts:=clock_timestamp();
  if not found or sale.state<>'paid' or sale.paid_at is null or sale.end_at<=ts or sale.removed_at is not null
    or sale.subscription is distinct from p->>'subscription' or sale.customer is distinct from p->>'customer'
    or sale.session is distinct from p->>'session' or sale.email is distinct from p->>'email'
    or (sale.uid is not null and sale.uid is distinct from account_id)
    or (sale.vip_candidate is not null and sale.vip_candidate is distinct from account_id)
    or account_id is null then return '{"error":"ineligible"}'; end if;
  if op='vip_link' then
    if sale.uid is null then
      update website_intake.orders set uid=account_id,vip_activated_at=ts,vip_mail_started=ts
        where id=sale.id returning * into sale;
    end if;
    if sale.vip_sent_at is null and sale.vip_mail_started<ts-interval '23 hours' then return '{"error":"review"}'; end if;
  elsif op='vip_sent' and sale.uid=account_id then
    update website_intake.orders set vip_sent_at=coalesce(vip_sent_at,ts) where id=sale.id returning * into sale;
  else raise exception 'Unexpected guest operation'; end if;
  return to_jsonb(sale);
end $$;
revoke all on function public.website_vip_guest(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.website_vip_guest(text,jsonb,text) to service_role;
notify pgrst, 'reload schema';
commit;
