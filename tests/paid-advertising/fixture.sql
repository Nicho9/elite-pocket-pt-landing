-- Throwaway test cluster created by the backend test runner only.
BEGIN;
DO $$ BEGIN
 IF current_setting('listen_addresses')<>'' OR to_regclass('net.requests') IS NULL
     OR current_setting('data_directory') NOT LIKE '/private/tmp/eppt-meta-%/db' THEN
  RAISE EXCEPTION 'Fixture cluster required';
 END IF;
END $$;
UPDATE meta_paid.sync SET account_name='Demo • Elite Pocket PT',timezone_name='Asia/Dubai',
  enabled=true,identity_at=now(),recent_completed_at=now()-interval '52 minutes',
  history_next=(now() AT TIME ZONE 'Asia/Dubai')::date-34;
INSERT INTO meta_paid.campaigns
SELECT i::text, (ARRAY['Six-week transformation','VIP Coaching','App discovery','Returning athletes',
 'Coaching enquiries','Mobility programme','January training','Free training guide','Winter challenge'])[i],
 'OUTCOME_LEADS',status,status,now(),gen_random_uuid(),true
FROM generate_series(1,9) i, LATERAL (SELECT CASE WHEN i<4 THEN 'ACTIVE' ELSE 'PAUSED' END status) p;

INSERT INTO meta_paid.daily(account_id,report_day,grain,campaign_id,campaign_name,objective,adset_id,adset_name,
 ad_id,ad_name,currency,timezone_name,measures,availability,retrieved_at,scan_id)
SELECT s.account_id,(now() AT TIME ZONE s.timezone_name)::date-day_offset,level,c.campaign_id,c.campaign_name,c.objective,
 CASE WHEN level<>'campaign' THEN c.campaign_id||'01' END,CASE WHEN level<>'campaign' THEN 'Dubai athletes' END,
 CASE WHEN level='ad' THEN c.campaign_id||'0101' END,CASE WHEN level='ad' THEN 'C01 Training film' END,
 s.currency,s.timezone_name,jsonb_build_object(
   'spend',spend::text,'impressions',(n*131)::text,'clicks',(n*3)::text,'inline_link_clicks',(n*2)::text,
   'reach',(n*87)::text,'frequency','1.506','attribution_setting','7d_click, 1d_view',
   'actions',jsonb_build_array(jsonb_build_object('action_type','landing_page_view','value',n::text),
     jsonb_build_object('action_type','onsite_conversion.post_net_like','value',(n/4)::text),
     jsonb_build_object('action_type','mobile_app_install','value',(n/5)::text)),
   'results',jsonb_build_array(jsonb_build_object('indicator','actions:offsite_conversion.fb_pixel_purchase','values',jsonb_build_array(
      jsonb_build_object('value',purchases::text,'attribution_windows',jsonb_build_array('default'))))),
   'cost_per_result',CASE WHEN purchases=0 THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('indicator','actions:offsite_conversion.fb_pixel_purchase','values',jsonb_build_array(
      jsonb_build_object('value',(spend/purchases)::text,'attribution_windows',jsonb_build_array('default'))))) END
 ),'{}',now()-interval '52 minutes',gen_random_uuid()
FROM meta_paid.sync s CROSS JOIN meta_paid.campaigns c CROSS JOIN generate_series(0,59) day_offset
 CROSS JOIN unnest(ARRAY['campaign','adset','ad']) level
 CROSS JOIN LATERAL (SELECT (5+((110-day_offset)/5.0 + 6*cos(day_offset*0.6)+4*sin(day_offset*1.7)+5*(day_offset%2)) * (CASE WHEN c.campaign_id::int<4 THEN 4-c.campaign_id::int ELSE 0.35 END))::int n) v
 CROSS JOIN LATERAL (SELECT (n*1.92)::numeric(8,2) spend, CASE WHEN day_offset=0 THEN 0 ELSE greatest(1,n/9) END purchases) a
WHERE c.campaign_id::int<=3 OR (c.campaign_id::int<=8 AND day_offset>=10+c.campaign_id::int*2);
COMMIT;
