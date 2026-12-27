-- REVIEW ONLY. bbxhhjyvzwkddazcioqr. Optional reversal of an EMPTY installation.
-- Requires separate approval, operational rollback first and no campaigns using this path.
-- Never run for a live cohort. The whole transaction fails if any assessment data exists.
begin;
set local lock_timeout = '3s';
lock table analysis48.diary, analysis48.mail in access exclusive mode;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'website-analysis48-v1')
     or has_function_privilege('service_role','public.website_analysis_v1(text,jsonb)','EXECUTE')
     or exists (select 1 from marketing_attribution.allowed_destinations
                where path = '/48-hour-analysis' and active) then
    raise exception 'Complete operational rollback first';
  end if;
  if exists (select 1 from analysis48.diary) or exists (select 1 from analysis48.mail) then
    raise exception 'Retained assessment data found. Keep the schema and reconcile delivery and retention.';
  end if;
end $$;
drop function public.website_analysis_v1(text,jsonb) restrict;
drop table analysis48.mail restrict;
drop table analysis48.diary restrict;
drop schema analysis48 restrict;
delete from marketing_attribution.allowed_destinations
where path = '/48-hour-analysis' and active = false;
commit;
