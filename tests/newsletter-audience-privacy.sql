-- Main project, after the newsletter audience permission migration.
-- Metadata only. No customer rows, credentials, worker actions or message writes.
begin read only;
do $checks$
declare
  audience regclass := 'public.newsletter_audience_v1'::regclass;
  client_role text;
  api regprocedure;
begin
  foreach client_role in array array['anon','authenticated'] loop
    if has_table_privilege(client_role, audience, 'SELECT')
       or has_any_column_privilege(client_role, audience, 'SELECT') then
      raise exception 'Audience read still available for %', client_role;
    end if;
  end loop;
  if not has_schema_privilege('service_role','public','USAGE')
     or not has_table_privilege('service_role', audience, 'SELECT') then
    raise exception 'Consultation service reader unavailable';
  end if;
  foreach api in array array[
    'public.newsletter_directory_v1(jsonb)'::regprocedure,
    'public.newsletter_save_audience_v1(jsonb)'::regprocedure,
    'public.newsletter_totals_v1()'::regprocedure,
    'public.newsletter_service_v1(text,jsonb)'::regprocedure
  ] loop
    if has_function_privilege('anon', api, 'EXECUTE')
       or has_function_privilege('authenticated', api, 'EXECUTE')
       or not has_function_privilege('service_role', api, 'EXECUTE')
       or not (select prosecdef from pg_proc where oid=api) then
      raise exception 'Unexpected audience RPC boundary for %', api;
    end if;
  end loop;
end
$checks$;
rollback;
