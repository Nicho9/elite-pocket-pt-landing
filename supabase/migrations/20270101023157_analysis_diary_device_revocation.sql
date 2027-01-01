-- Only keyed fingerprints are recorded. The parent diary owns their lifetime.
create table analysis48.device_revocations (
  diary_id uuid not null references analysis48.diary(id) on delete cascade,
  fingerprint text not null check (fingerprint ~ '^[a-zA-Z0-9_-]{43}$'),
  primary key (diary_id, fingerprint)
);
alter table analysis48.device_revocations enable row level security;
revoke all on analysis48.device_revocations from public, anon, authenticated, service_role;

create function public.website_analysis_authorization_v1(
  p_id uuid, p_email text, p_device text, p_session text, p_action text
) returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  deadline bigint;
begin
  if p_device is null or p_action is null or p_action not in ('check','exit','forget')
    or (p_action = 'exit' and p_session is null) then return null; end if;
  deadline := public.website_analysis_device_v1(p_id, p_email);
  if deadline is null then return null; end if;
  if exists (select from analysis48.device_revocations
             where diary_id = p_id and fingerprint = p_device) then return null; end if;
  if p_action = 'forget' then
    insert into analysis48.device_revocations values (p_id, p_device) on conflict do nothing;
  elsif exists (select from analysis48.device_revocations
                where diary_id = p_id and fingerprint = p_session) then
    return null;
  elsif p_action = 'exit' then
    insert into analysis48.device_revocations values (p_id, p_session) on conflict do nothing;
  end if;
  return deadline;
end $$;
revoke all on function public.website_analysis_authorization_v1(uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.website_analysis_authorization_v1(uuid,text,text,text,text) to service_role;
