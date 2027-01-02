begin;
-- The consented activity table requires a real session. Keep summaries in the
-- same private schema without introducing fake sessions or writing event logs.
create table marketing_attribution.website_daily (
  day date not null,
  page text not null check (page in ('/','pricing','/6-week-transformation','/vip-coaching/apply',
    '/48-hour-analysis','/vip-webinars','/vip-webinars/post-workout-nutrition/register')),
  device text not null check (device in ('mobile','desktop')),
  country text not null check (country in ('AE','GB')),
  source text not null check (source in ('unknown','meta','facebook','fb','instagram','ig','google','youtube',
    'linkedin','tiktok','email','newsletter','whatsapp','eppt','bing','threads','x')),
  campaign text not null check (campaign ~ '^(unknown|[0-9]{1,22})$'),
  ad text not null check (ad ~ '^(unknown|[0-9]{1,22})$'),
  metric text not null check (metric ~ '^[A-Za-z0-9/-]{1,100}$'),
  n bigint not null check (n > 0),
  check (country='AE' or (source='unknown' and campaign='unknown' and ad='unknown')),
  primary key (day,page,device,country,source,campaign,ad,metric)
);
alter table marketing_attribution.website_daily enable row level security;
revoke all on marketing_attribution.website_daily from public,anon,authenticated,service_role;

create function marketing_attribution.website_count(payload jsonb, region text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  today date := (statement_timestamp() at time zone 'Asia/Dubai')::date;
  campaign_number text;
  ad_number text;
begin
  if not exists(select from marketing_attribution.acquisition_control
    where singleton and enabled and individual_attribution_enabled and acquisition_start_at<=now())
    then return false; end if;
  -- Only use public IDs already in EPPT's paid reporting catalogue. Never write
  -- an arbitrary URL value, even if it looks like an advert number.
  if region='AE' then
    if payload->>'ad' <> 'unknown' then
      select d.ad_id,d.campaign_id into ad_number,campaign_number
      from meta_paid.daily d where d.ad_id=payload->>'ad' and d.ad_id ~ '^[0-9]{1,22}$'
        and d.campaign_id ~ '^[0-9]{1,22}$' order by d.report_day desc limit 1;
    end if;
    if campaign_number is null and payload->>'campaign' <> 'unknown' then
      select c.campaign_id into campaign_number from meta_paid.campaigns c
        where c.campaign_id=payload->>'campaign' and c.campaign_id ~ '^[0-9]{1,22}$' limit 1;
    end if;
  end if;
  insert into marketing_attribution.website_daily as totals
    (day,page,device,country,source,campaign,ad,metric,n)
  select today,part.page,payload->>'device',region,payload->>'source',
    coalesce(campaign_number,'unknown'),coalesce(ad_number,'unknown'),e.key,e.value::int
  from (values (payload->>'page',payload->'counts'),('pricing',payload->'prices')) part(page,items)
    cross join lateral jsonb_each_text(part.items) e
  where e.value::int between 1 and 32
  order by part.page,e.key
  on conflict (day,page,device,country,source,campaign,ad,metric)
  do update set n=totals.n+excluded.n;
  return found;
end $$;

create function marketing_attribution.website_totals(lo date,hi date,selected text)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
    select device,country,source,campaign,ad,metric,sum(n) as n
    from marketing_attribution.website_daily
    where page=selected and day between greatest(lo,(now() at time zone 'Asia/Dubai')::date-29) and hi
    group by device,country,source,campaign,ad,metric limit 20001
  ) t
$$;

create function public.marketing_website_count_v1(payload jsonb,region text)
returns boolean language sql security invoker set search_path='' as $$
  select marketing_attribution.website_count(payload,region)
$$;
create function public.marketing_website_totals_v1(lo date,hi date,selected text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select marketing_attribution.website_totals(lo,hi,selected)
$$;
revoke all on function marketing_attribution.website_count,marketing_attribution.website_totals,
  public.marketing_website_count_v1,public.marketing_website_totals_v1 from public,anon,authenticated;
grant execute on function marketing_attribution.website_count,marketing_attribution.website_totals,
  public.marketing_website_count_v1,public.marketing_website_totals_v1 to service_role;
select cron.schedule('marketing-website-daily-expiry','0 20 * * *',$job$
  delete from marketing_attribution.website_daily where day<(now() at time zone 'Asia/Dubai')::date-29
$job$);
commit;
