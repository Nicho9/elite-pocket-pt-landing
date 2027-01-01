-- Verify just one server-authenticated diary. No lookup by email alone.
create function public.website_analysis_device_v1(p_id uuid, p_email text)
returns bigint
language sql stable security definer
set search_path = ''
as $$
  select floor(extract(epoch from (d.created + interval '30 days')) * 1000)::bigint
    from analysis48.diary d
   where d.id = p_id and d.verified is not null
     and d.created > now() - interval '30 days'
     and (p_email is null or d.email = lower(btrim(p_email)))
$$;
revoke all on function public.website_analysis_device_v1(uuid,text) from public, anon, authenticated;
grant execute on function public.website_analysis_device_v1(uuid,text) to service_role;
