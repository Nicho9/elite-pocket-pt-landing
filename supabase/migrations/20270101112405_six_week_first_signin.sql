-- Main app project. No mutation of existing windows or subscription fields.
begin;
set local lock_timeout='4s';
do $$ begin
  if current_user<>'postgres' or
    (select md5(prosrc) from pg_proc where oid='public.my_six_week_window_v1()'::regprocedure)
      is distinct from 'a7211ac3807ec1e67e527c8231c41643' then raise exception 'Review six-week baseline'; end if;
end $$;
-- The managed extension must stay in the non-API extensions schema.
-- Revoke direct grants where the database owner has permission. Hosted
-- extension ownership remains with Supabase. Never expose this schema via REST.
do $$ declare f regprocedure; begin
  if not exists(select from pg_extension where extname='http') then
    create extension http with schema extensions;
    for f in select d.objid::regprocedure from pg_depend d join pg_extension e on e.oid=d.refobjid
      where d.classid='pg_proc'::regclass and d.refclassid='pg_extension'::regclass
        and d.deptype='e' and e.extname='http'
    loop
      execute format('revoke execute on function %s from public, anon, authenticated, service_role',f);
    end loop;
  end if;
end $$;
create schema t6_login;
revoke all on schema t6_login from public,anon,authenticated,service_role;
grant usage on schema t6_login to authenticated,service_role;
create table t6_login.orders(
  order_id uuid primary key, member_id uuid unique not null,
  payment text unique not null check(payment ~ '^pi_[a-zA-Z0-9]+$'),
  email text not null, paid_at timestamptz not null,
  linked_at timestamptz not null default clock_timestamp(),
  check_key text check(length(check_key)=43),
  activated_at timestamptz, expires_at timestamptz,
  check(linked_at>=paid_at and linked_at<paid_at+interval '168 hours'),
  check((activated_at is null and check_key is not null and expires_at is null) or
    (activated_at is not null and activated_at>=linked_at and activated_at<paid_at+interval '168 hours'
     and check_key is null and expires_at is not null and expires_at>activated_at))
);
alter table t6_login.orders enable row level security;
revoke all on t6_login.orders from public,anon,authenticated,service_role;

-- Only the server can link the paid order after proving possession of its signed
-- email link plus the account password (or creating a new account on request).
create function t6_login.setup(op text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  oid_ uuid := (p->>'id')::uuid;
  buyer uuid;
  addr text := lower(btrim(p->>'email'));
  sale t6_login.orders;
begin
  if oid_ is null then raise exception 'Missing purchase'; end if;
  if op is null or op not in ('inspect','link') then raise exception 'Invalid operation'; end if;
  if op='link' then perform pg_advisory_xact_lock(hashtextextended(oid_::text,0)); end if;
  select * into sale from t6_login.orders where order_id=oid_;
  if found or exists (select from public."User" where six_week_order=oid_) then
    return '{"state":"used"}';
  end if;
  if addr is null or addr='' then raise exception 'Invalid request'; end if;
  if exists(select from auth.users where lower(email)=addr) then
    select a.id into strict buyer from auth.users a join public."User" m on m.id=a.id
      where lower(a.email)=addr and lower(m.email)=addr and a.email_confirmed_at is not null
      and a.deleted_at is null and a.is_anonymous is false and (a.banned_until is null or a.banned_until<=now())
      and coalesce(a.raw_app_meta_data->>'account_deletion_pending','false')='false'
      and m.role='user' and m.six_week_order is null
      for share of a,m;
    if exists(select from t6_login.orders where member_id=buyer) then return '{"state":"review"}'; end if;
  elsif exists(select from public."User" where lower(email)=addr) then return '{"state":"review"}';
  end if;
  if op='inspect' then return jsonb_build_object('state',case when buyer is null then 'new' else 'existing' end,'uid',buyer); end if;
  if buyer is null or buyer is distinct from (p->>'uid')::uuid or op is distinct from 'link'
    then raise exception 'Account mismatch'; end if;
  insert into t6_login.orders(order_id,member_id,payment,email,paid_at,check_key)
    values(oid_,buyer,p->>'payment',addr,(p->>'paid_at')::timestamptz,p->>'key');
  return '{"state":"linked"}';
end $$;
revoke all on function t6_login.setup(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function t6_login.setup(text,jsonb) to service_role;
create function public.six_week_setup(op text,p jsonb) returns jsonb
language sql security invoker set search_path='' as $$select t6_login.setup(op,p)$$;
revoke all on function public.six_week_setup(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.six_week_setup(text,jsonb) to service_role;

-- The app already calls this RPC before its subscription gate. Only a fresh
-- post-setup mobile session qualifies. A refresh keeps its original session ID.
create function t6_login.read_window() returns jsonb
language plpgsql security definer set search_path='' set http.timeout_msec='3200'
as $$
declare
  uid_ uuid:=auth.uid();
  sale t6_login.orders;
  login_at timestamptz;
  first_day date;
  deadline timestamptz;
  response extensions.http_response;
begin
  if uid_ is null then return null; end if;
  select * into sale from t6_login.orders
    where member_id=uid_ and activated_at is null for update;
  if found and lower(auth.email())=sale.email
    and coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb->>'x-client-info' like 'supabase-flutter/%' then
    select s.created_at into login_at from auth.sessions s
      join auth.users a on a.id=s.user_id join public."User" m on m.id=a.id
      where s.id=(auth.jwt()->>'session_id')::uuid and s.user_id=uid_ and s.user_agent like 'Dart/%'
        and s.created_at>=sale.linked_at and s.created_at<sale.paid_at+interval '168 hours'
        and s.created_at<=clock_timestamp() and (s.not_after is null or s.not_after>now())
        and lower(a.email)=sale.email and lower(m.email)=sale.email and a.email_confirmed_at is not null
        and a.deleted_at is null and a.is_anonymous is false and (a.banned_until is null or a.banned_until<=now())
        and coalesce(a.raw_app_meta_data->>'account_deletion_pending','false')='false'
        and m.role='user' and m.six_week_order is null;
    if login_at is not null then
      first_day:=(login_at at time zone 'Asia/Dubai')::date;
      deadline:=(first_day+42)::timestamp at time zone 'Asia/Dubai';
      if deadline<=clock_timestamp() then return null; end if;
      -- Fixed destination. Only the private per-order proof leaves this database.
      begin
        select * into response from extensions.http_post(
          'https://www.elitepocketpt.com/api/transformation/verify',
          jsonb_build_object('order',sale.order_id,'key',sale.check_key)::text,'application/json');
        if response.status is distinct from 200 or
          response.content::jsonb->>'verified' is distinct from sale.order_id::text then return null; end if;
      exception when others then
        -- Denied, unavailable or malformed payment confirmation. Leave pending for retry.
        return null;
      end;
      perform t6.allocate_member(uid_,sale.email,sale.order_id,first_day,deadline);
      update t6_login.orders set activated_at=login_at,expires_at=deadline,check_key=null where order_id=sale.order_id;
    end if;
  end if;
  return (select jsonb_build_object('uid',u.id,'starts_on',u.six_week_start,
      'expires_at',u.six_week_expires_at,'server_at',now())
    from public."User" u where u.id=uid_ and lower(u.email)=lower(auth.email())
      and u.six_week_order is not null and u.six_week_revoked_at is null and now()<u.six_week_expires_at);
end $$;
revoke all on function t6_login.read_window() from public,anon,authenticated,service_role;
grant execute on function t6_login.read_window() to authenticated;
create or replace function public.my_six_week_window_v1() returns jsonb
language sql volatile security invoker set search_path='' as $$select t6_login.read_window()$$;
revoke all on function public.my_six_week_window_v1() from public,anon,service_role;
grant execute on function public.my_six_week_window_v1() to authenticated;
notify pgrst,'reload schema';
commit;
