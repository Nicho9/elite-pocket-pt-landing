-- Main website project only. Keep the privileged reader and all base-table policies.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '15s';

do $guard$
begin
  if not exists (
    select from pg_catalog.pg_class
    where oid = 'public.newsletter_audience_v1'::regclass and relkind = 'v'
  ) then
    raise exception 'Expected the newsletter audience view';
  end if;
end
$guard$;

revoke select on table public.newsletter_audience_v1 from anon, authenticated;

do $verify$
declare
  audience regclass := 'public.newsletter_audience_v1'::regclass;
begin
  -- Includes SELECT obtained via PUBLIC, inherited roles or individual columns.
  if has_any_column_privilege('anon', audience, 'SELECT')
     or has_any_column_privilege('authenticated', audience, 'SELECT') then
    raise exception 'Unexpected effective audience read grant';
  end if;
  if not has_schema_privilege('service_role', 'public', 'USAGE')
     or not has_table_privilege('service_role', audience, 'SELECT') then
    raise exception 'Audience service access unavailable';
  end if;
end
$verify$;
commit;
