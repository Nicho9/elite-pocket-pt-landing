-- Main app project only. No existing profiles, credentials or memberships are
-- changed on install. Stripe lifecycle continues to own subsequent renewals.
set local lock_timeout='4s';
do $$ begin
  if not exists(select 1 from stripe_lifecycle.prices where price_id='price_1TWYIrLuPG1NFWdshQCzSGbQ'
    and product_id='prod_UVZRh2QGAARwPy' and entitlement_tier='vip' and currency='usd'
    and plan='monthly' and unit_amount=19900 and enabled)
    or not exists(select from stripe_lifecycle.control where singleton and ingestion_enabled and mode='apply')
    then raise exception 'VIP lifecycle unavailable'; end if;
end $$;
create schema vip_payments;
revoke all on schema vip_payments from public,anon,authenticated,service_role;
create table vip_payments.activations(
  order_id uuid primary key, source_id uuid unique not null, owner_id uuid not null,
  customer_id text not null, subscription_id text unique not null, session_id text unique not null,
  paid_at timestamptz not null, granted_at timestamptz not null default clock_timestamp(),
  amount int not null check(amount in (14925,19900)), created_account boolean not null,
  added_to_directory boolean not null
);
alter table vip_payments.activations enable row level security;
revoke all on vip_payments.activations from public,anon,authenticated,service_role;

create function vip_payments.account(op text,p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
  addr text:=lower(btrim(p->>'email'));
  ord uuid:=(p->>'order')::uuid; source_id_arg uuid:=(p->>'source')::uuid;
  candidate uuid:=(p->>'candidate')::uuid;
  cust text:=p->>'customer'; sub text:=p->>'subscription'; sess text:=p->>'session';
  period_end timestamptz:=(p->>'end_at')::timestamptz; paid timestamptz:=(p->>'paid_at')::timestamptz;
  cents int:=(p->>'amount')::int;
  a auth.users; u public."User"; receipt vip_payments.activations;
  binding uuid:=gen_random_uuid(); directory_added boolean;
begin
  if op not in ('check','activate') or op is null or coalesce(addr,'')='' or addr is distinct from p->>'email'
    or not exists(select from stripe_lifecycle.control where singleton and ingestion_enabled and mode='apply')
    or not exists(select from stripe_lifecycle.prices where price_id='price_1TWYIrLuPG1NFWdshQCzSGbQ'
       and entitlement_tier='vip' and enabled)
    then raise exception 'Invalid VIP operation'; end if;

  -- Only the private server calls activate after signed-event reconciliation,
  -- charge verification and committed conversion of the reserved seat.
  if op='activate' then
    if ord is null or source_id_arg is null or coalesce(sess,'') !~ '^cs_live_[a-zA-Z0-9]+$'
       or coalesce(sub,'') !~ '^sub_[a-zA-Z0-9]+$' or coalesce(cust,'') !~ '^cus_[a-zA-Z0-9]+$'
       or p->>'price' is distinct from 'price_1TWYIrLuPG1NFWdshQCzSGbQ' or cents is null or cents not in (19900,14925)
       or paid is null or period_end is null or paid>clock_timestamp()+interval '2 minutes'
       or period_end<=paid or period_end<=clock_timestamp() or not isfinite(paid) or not isfinite(period_end)
       then raise exception 'Invalid paid VIP receipt'; end if;
    perform pg_advisory_xact_lock(hashtextextended(cust,9814));
    select * into receipt from vip_payments.activations where order_id=ord;
    if found then
      if (receipt.source_id,receipt.customer_id,receipt.subscription_id,receipt.session_id)
        is distinct from (source_id_arg,cust,sub,sess)
        or not exists(select from auth.users au join public."User" usr on usr.id=au.id
          where au.id=receipt.owner_id and lower(au.email)=addr and lower(usr.email)=addr
            and au.deleted_at is null and usr.stripe_subscription_id=sub and usr.stripe_customer_id=cust
            and usr.subscription_status='active' and usr.subscription_tier='vip')
        then raise exception 'VIP receipt mismatch'; end if;
      return jsonb_build_object('uid',receipt.owner_id,'created',receipt.created_account);
    end if;
  end if;

  select * into a from auth.users where lower(btrim(email))=addr and deleted_at is null for update;
  if a.id is null then
    if exists(select from public."User" where lower(btrim(email))=addr) or candidate is not null
      then return '{"conflict":true}'; end if;
    return '{"missing":true}';
  end if;
  select * into u from public."User" where id=a.id for update;
  if u.id is null or lower(btrim(u.email)) is distinct from addr or u.role is distinct from 'user'
     or a.is_anonymous or a.banned_until>clock_timestamp() or coalesce(a.email_change,'')<>''
     or coalesce(a.raw_app_meta_data->>'account_deletion_pending','false')='true'
     or exists(select from auth.users where lower(btrim(email))=addr and deleted_at is null and id<>a.id)
     or exists(select from public."User" where lower(btrim(email))=addr and id<>a.id)
     or (a.email_confirmed_at is null and (op='check' or candidate is not null))
     or (op='activate' and case when candidate is null then
           a.raw_app_meta_data->>'vip_order' is distinct from ord::text else candidate<>a.id end)
     or u.apple_subscription_expires_at>clock_timestamp() or u.google_subscription_expires_at>clock_timestamp()
     or (u.six_week_expires_at>clock_timestamp() and u.six_week_revoked_at is null)
     or u.subscription_tier='vip' or u.membership_tag is not null or u.is_lifting_zone_member
     or coalesce(u.partnership_program::text,'none')<>'none'
     or lower(coalesce(u.subscription_status,'none')) not in ('none','inactive','canceled','cancelled','expired')
     or exists(select from public."Subscription" where user_id=u.id and status not in ('canceled','inactive'))
     or (u.stripe_subscription_id is not null and not exists(select from public."Subscription"
          where user_id=u.id and payment_provider='stripe' and stripe_subscription_id=u.stripe_subscription_id
          and status in ('inactive','canceled')))
     then return '{"conflict":true}'; end if;
  if op='check' then return jsonb_build_object('uid',u.id,'customer',u.stripe_customer_id); end if;
  if (u.stripe_customer_id is not null and u.stripe_customer_id<>cust)
     or exists(select from stripe_lifecycle.bindings where customer_id=cust and user_id<>u.id)
     or exists(select from public."User" where stripe_customer_id=cust and id<>u.id)
     or exists(select from stripe_lifecycle.bindings where subscription_id=sub)
     or exists(select from public."Subscription" where stripe_subscription_id=sub)
     then return '{"conflict":true}'; end if;

  -- Install the same immutable owner binding and projection as the lifecycle
  -- worker. Before this point a guest subscription has no user_id metadata.
  insert into stripe_lifecycle.bindings
    (id,subscription_id,customer_id,user_id,price_id,manages_paid_vip,proof_kind,proof_hash)
    values(binding,sub,cust,u.id,p->>'price',true,'verified_server_metadata',
           encode(sha256(convert_to(concat_ws('|',ord,source_id_arg,sess,cust,sub,u.id,p->>'price'),'UTF8')),'hex'));
  insert into public."Subscription"
    (id,user_id,stripe_subscription_id,payment_provider,tier,status,current_period_end,cancel_at_period_end)
    values(binding,u.id,sub,'stripe','vip','active',period_end,coalesce((p->>'cancel_at_end')::boolean,false));
  update public."User" set subscription_tier='vip',subscription_status='active',
    stripe_subscription_id=sub,stripe_customer_id=cust,subscription_ends_at=period_end,
    subscription_end_date=(period_end at time zone 'UTC')::date where id=u.id;
  insert into public.vip_coaching_clients(user_id) values(u.id) on conflict (user_id) do nothing;
  directory_added:=found;
  insert into vip_payments.activations(order_id,source_id,owner_id,customer_id,subscription_id,session_id,
    paid_at,amount,created_account,added_to_directory)
    values(ord,source_id_arg,u.id,cust,sub,sess,paid,cents,candidate is null,directory_added);
  return jsonb_build_object('uid',u.id,'created',candidate is null);
end $$;
revoke all on function vip_payments.account(text,jsonb) from public,anon,authenticated,service_role;
grant usage on schema vip_payments to service_role;
grant execute on function vip_payments.account(text,jsonb) to service_role;
create function public.vip_paid_account_v1(op text,p jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog as $$
begin
  if current_user<>'service_role' then raise exception 'Service only'; end if;
  return vip_payments.account(op,p);
end $$;
revoke all on function public.vip_paid_account_v1(text,jsonb) from public,anon,authenticated;
grant execute on function public.vip_paid_account_v1(text,jsonb) to service_role;
-- Automatic paid provisioning is not consent to marketing. Preserve the
-- normal signup trigger and any earlier explicit opt-in. GoTrue may set
-- app_metadata after the insert. This opt-out flag is never used for identity,
-- authorisation or account linking.
do $$ begin
  if (select md5(prosrc) from pg_proc where oid='public.add_app_signup_to_email_list()'::regprocedure)
      is distinct from '5fe4e9ae3237f9331a0ca9be7fa09f58'
    then raise exception 'Signup trigger changed'; end if;
end $$;
CREATE OR REPLACE FUNCTION public.add_app_signup_to_email_list()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if exists(select from auth.users where id=new.id and raw_user_meta_data->>'skip_automatic_newsletter'='true') then
    return new;
  end if;
  if new.email is not null
     and trim(new.email) <> ''
     and coalesce(new.role, '') <> 'admin'
     and lower(trim(new.email)) not like '%@elitepocketpt.local'
     and lower(trim(new.email)) not like '%@deleted.elitepocketpt.local'
  then
    insert into public.email_list_signup (
      email,
      name,
      source,
      is_active,
      created_by
    )
    values (
      lower(trim(new.email)),
      nullif(trim(new.full_name), ''),
      'app_signup',
      true,
      'system_auto_app_signup'
    )
    on conflict do nothing;
  end if;

  return new;
end;
$function$;
notify pgrst, 'reload schema';
