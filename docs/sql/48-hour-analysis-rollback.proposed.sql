-- REVIEW ONLY. bbxhhjyvzwkddazcioqr. Operational rollback after the website is withdrawn.
-- This preserves diary, lead, opt-in and delivery history. Reconcile outstanding sends first.
begin;
set local lock_timeout = '3s';

do $$
begin
  if exists (select 1 from cron.job where jobname = 'website-analysis48-v1') then
    if not cron.unschedule('website-analysis48-v1') then
      raise exception 'Unable to remove the assessment schedule';
    end if;
    if exists (select 1 from cron.job where jobname = 'website-analysis48-v1') then
      raise exception 'Assessment schedule remains active';
    end if;
  end if;
end $$;

revoke execute on function public.website_analysis_v1(text,jsonb) from service_role;
update marketing_attribution.allowed_destinations
set active = false where path = '/48-hour-analysis';
commit;
