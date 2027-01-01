-- Additive only. No trigger, backfill, or replacement of the existing VIP functions.
begin;
set local lock_timeout='4s';
do $$ begin
  if (select project_ref from website_intake.settings where singleton) is distinct from 'xihextvkmyznsunuyquy'
    or (select md5(prosrc) from pg_proc where oid='public.website_vip_intake(text,jsonb,text)'::regprocedure)
       is distinct from '1a0763cfb425ef3e3eef8e9c711e1c65'
    or (select md5(prosrc) from pg_proc where oid='public.website_vip_guest(text,jsonb,text)'::regprocedure)
       is distinct from 'f0e0cf3762fac86165380105120869a6'
    then raise exception 'Unexpected commercial VIP baseline'; end if;
end $$;

create table website_intake.vip_invitation_delivery (
  application uuid not null references website_intake.cases(id),
  deadline timestamptz not null,
  is_live boolean not null,
  state text not null default 'pending' check(state in ('pending','accepted','failed','unknown','delivered')),
  revision integer not null default 0,
  first_attempt timestamptz,
  lease_until timestamptz,
  provider_id uuid,
  primary key (application,deadline)
);
alter table website_intake.vip_invitation_delivery enable row level security;
revoke all on website_intake.vip_invitation_delivery from public,anon,authenticated,service_role;

create function public.website_vip_approval_mail(op text,p jsonb,target text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
  app_id uuid := (p->>'id')::uuid;
  live boolean := (p->>'live')::boolean;
  ts timestamptz := clock_timestamp();
  d website_intake.vip_invitation_delivery;
  a website_intake.cases;
  result jsonb;
  outcome text := p->>'outcome';
begin
  if target is distinct from 'xihextvkmyznsunuyquy' or live is null or (p->>'actor')::uuid is null then
    raise exception 'Invalid invitation request';
  end if;
  if op='vip_mail_status' then
    select coalesce(jsonb_object_agg(m.application,jsonb_build_object(
      'state',case when m.state='pending' and m.lease_until<=ts then 'unknown' else m.state end,
      'deadline',m.deadline,'revision',m.revision,
      'retry',m.provider_id is null and m.state in ('pending','unknown','failed')
        and (m.lease_until is null or m.lease_until<=ts)
        and (m.first_attempt is null or m.first_attempt>ts-interval '23 hours')
        and m.deadline>ts+interval '31 minutes'
        and not exists(select from website_intake.orders o where o.offer='vip' and o.source_id=m.application and o.state<>'expired')
      )),'{}') into result
    from website_intake.vip_invitation_delivery m
    join website_intake.places b on b.case_id=m.application and b.expires_at=m.deadline and b.state='reserved'
    join website_intake.cases c on c.id=m.application and c.state='approved'
    where m.is_live=live;
    return jsonb_build_object('items',result);
  end if;

  if op in ('vip_mail_approve','vip_mail_claim') then
    -- Same serialization point and lock ordering as website_vip_intake.
    perform 1 from website_intake.settings where singleton for update;
    select * into a from website_intake.cases where id=app_id for update;
    if not found then return '{"error":"review"}'; end if;
  end if;
  if op='vip_mail_approve' then
    if a.state<>'review' then return '{"error":"review"}'; end if;
    result:=public.website_vip_intake('approve',p,target);
    if result->>'state' is distinct from 'approved' then return result; end if;
    insert into website_intake.vip_invitation_delivery(application,deadline,is_live)
      values(app_id,(result->>'deadline')::timestamptz,live);
    return result;
  end if;

  select * into d from website_intake.vip_invitation_delivery
    where application=app_id and deadline=(p->>'deadline')::timestamptz and is_live=live for update;
  if not found or d.revision is distinct from (p->>'revision')::integer then return '{"error":"retry"}'; end if;
  ts:=clock_timestamp();
  if op='vip_mail_claim' then
    if d.provider_id is not null or d.state not in ('pending','unknown','failed') or d.lease_until>ts
       or d.first_attempt<=ts-interval '23 hours' or a.state<>'approved'
       or d.deadline<=ts+interval '31 minutes'
       or exists(select from website_intake.orders o where o.offer='vip' and o.source_id=app_id and o.state<>'expired')
       then return '{"error":"review"}'; end if;
    result:=public.website_vip_guest('vip_reservation',jsonb_build_object('source',app_id,'deadline',d.deadline,'live',live),target);
    if result->>'email' is distinct from a.email or (result->>'source')::uuid is distinct from app_id
      then return '{"error":"review"}'; end if;
    update website_intake.vip_invitation_delivery set first_attempt=coalesce(first_attempt,ts),
      state='pending',lease_until=ts+interval '90 seconds',revision=revision+1
      where application=app_id and deadline=d.deadline returning * into d;
    return jsonb_build_object('id',app_id,'name',a.name,'email',a.email,'deadline',d.deadline,'revision',d.revision);
  elsif op='vip_mail_finish' and d.state='pending' and d.lease_until is not null
      and outcome in ('accepted','failed','unknown') then
    if (outcome='accepted') is distinct from ((p->>'provider')::uuid is not null) then raise exception 'Missing provider receipt'; end if;
    update website_intake.vip_invitation_delivery set state=outcome,provider_id=(p->>'provider')::uuid,lease_until=null,
      revision=revision+1 where application=app_id and deadline=d.deadline;
    return jsonb_build_object('state',outcome);
  elsif op='vip_mail_receipt' and d.provider_id is not null and d.state='accepted' then
    if outcome is null then return jsonb_build_object('provider',d.provider_id); end if;
    if outcome in ('delivered','failed') and d.provider_id=(p->>'provider')::uuid then
      update website_intake.vip_invitation_delivery set state=outcome,revision=revision+1
        where application=app_id and deadline=d.deadline;
      return jsonb_build_object('state',outcome);
    end if;
  end if;
  return '{"error":"retry"}';
end $$;
revoke all on function public.website_vip_approval_mail(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.website_vip_approval_mail(text,jsonb,text) to service_role;
notify pgrst, 'reload schema';
commit;
