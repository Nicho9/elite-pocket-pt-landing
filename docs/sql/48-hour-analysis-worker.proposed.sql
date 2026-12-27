-- Approval only, main project bbxhhjyvzwkddazcioqr. Schedule last.
-- The existing Vault must hold the website's ANALYSIS48_WORKER_SECRET.
begin;
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets
    where name='analysis48_worker_secret' and length(decrypted_secret) >= 43) then
    raise exception 'Missing assessment worker configuration';
  end if;
  if to_regprocedure('public.website_analysis_v1(text,jsonb)') is null then
    raise exception 'Assessment RPC is not installed';
  end if;
end $$;

select cron.schedule('website-analysis48-v1','*/5 * * * *',$job$
  select net.http_post(
    url := 'https://www.elitepocketpt.com/api/analysis/worker',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||decrypted_secret),
    body := '{}'::jsonb, timeout_milliseconds := 55000
  ) from vault.decrypted_secrets where name='analysis48_worker_secret' and length(decrypted_secret) >= 43
    and exists (
      select 1 from analysis48.mail where accepted is null and not failed and due<=now()
      union all
      select 1 from analysis48.diary where created<now()-interval '30 days'
        or (registered is null and created<now()-interval '1 day')
    );
$job$);
commit;
