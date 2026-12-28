-- MAIN only. Narrow projections for verified server requests. No raw receipts or provider tokens.
begin;
-- Refuse a pre-existing namespace before applying any grants.
create schema admin_reporting;
revoke all on schema admin_reporting from public, anon, authenticated;
create view admin_reporting.terms as
select c.user_id,c.lineage_key,c.provider,c.body,
case when c.provider in ('apple','google') and c.body->>'product_id' in ('elite_pocket_pt_annual','elite_pocket_pt_monthly')
  then 'app'
 when c.provider='stripe' and b.manages_paid_vip and p.entitlement_tier='vip' then 'vip'
 when c.provider='stripe' and not b.manages_paid_vip and p.price_id is not null and p.entitlement_tier is null then 'app'
 else 'unknown' end as product
from commercial_reporting.current c
left join stripe_lifecycle.bindings b on c.provider='stripe' and b.id::text=c.subscription_id::text and b.user_id=c.user_id
left join stripe_lifecycle.prices p on p.price_id=b.price_id and p.plan=c.body->>'plan' and p.product_id=c.body->>'product_id'
where c.environment='Production';

create view admin_reporting.sales as
select t.*,c.product,e.purchased,c.body->>'period_end' as latest_end,
 c.body->>'transaction_id'=t.transaction_id as latest, c.body->>'period_start' as latest_start
from commercial_reporting.transactions t
left join admin_reporting.terms c on c.lineage_key=t.lineage_key and c.provider=t.provider and c.user_id=t.user_id
left join lateral (select min(occurred_at) purchased from commercial_reporting.events e
 where e.environment='Production' and e.provider=t.provider and e.user_id=t.user_id and e.lineage_key=t.lineage_key
 and e.event_type in ('purchase','renewal') and e.body->>'transaction_id'=t.transaction_id) e on true
where t.environment='Production';
revoke all on admin_reporting.terms,admin_reporting.sales from public,anon,authenticated;

create function public.admin_directory_snapshot_v1(detail boolean default false, coaching boolean default false)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
select jsonb_build_object('asOf',now(),
'people',coalesce((select jsonb_agg(jsonb_build_object(
  'id',u.id,'eligible',public.marketing_reporting_eligible_v1(u.id),'access',public.user_has_app_access(u.id),
  'order',u.six_week_order,'revoked',u.six_week_revoked_at,'start',u.six_week_start::timestamp at time zone 'Asia/Dubai',
  'end',u.six_week_expires_at,'tier',u.subscription_tier,'partner',u.partnership_program,'lifting',u.is_lifting_zone_member,
  'status',u.subscription_status,'registered',u.created_date,
  'designated',case when coaching then exists(select from public.vip_coaching_clients v where v.user_id=u.id) end,
  'pending',exists(select from public."Subscription" s where s.user_id=u.id and s.cancel_at_period_end and s.current_period_end>now() and s.status in ('active','trialing')),
  'profile',case when detail then activities.profile end
) order by u.created_date desc,u.id) from public."User" u
 left join (select distinct on(a.id) a.id,to_jsonb(a) profile from public.admin_user_activity_overview a where detail) activities
 on activities.id=u.id),'[]'::jsonb))
$$;
revoke all on function public.admin_directory_snapshot_v1(boolean,boolean) from public,anon,authenticated;
grant execute on function public.admin_directory_snapshot_v1(boolean,boolean) to service_role;

create function public.admin_membership_snapshot_v1(detail boolean default false, coaching boolean default false)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
select public.admin_directory_snapshot_v1(detail,coaching) || jsonb_build_object(
'terms',coalesce((select jsonb_agg(jsonb_build_object(
 'id',user_id,'key',lineage_key,'product',product,'provider',provider,'plan',body->>'plan','sku',body->>'product_id',
 'verified',body->>'verification'='verified' and body->>'environment'='Production' and body->>'schema_version'='1',
 'kind',body->>'kind','status',body->>'payment_status','paying',body->'paying','active',body->'provider_access_active',
 'refund',body->'transaction_refunded','start',body->>'period_start','end',body->>'period_end','renew',body->'auto_renew',
 'amount',case when body#>>'{money,status}'='verified' then body#>>'{money,amount}' end,'currency',body#>>'{money,currency}'
 )) from admin_reporting.terms),'[]'::jsonb),
'history',coalesce((select jsonb_agg(jsonb_build_object('id',user_id,'key',lineage_key,'type',event_type,'at',occurred_at,
 'provider',provider,'product',body->>'product_id') order by occurred_at desc)
 from commercial_reporting.events where environment='Production' and occurred_at<=now()),'[]'::jsonb),
'payments',coalesce((select jsonb_agg(jsonb_build_object('id',user_id,'key',lineage_key,'provider',provider,
 'at',purchased,'verifiedAt',verified_at,'plan',plan,'kind',kind,'refund',refunded,
 'amount',case when money->>'status'='verified' then money->>'amount' end,'currency',money->>'currency','product',product)
 order by purchased desc nulls last) from admin_reporting.sales),'[]'::jsonb))
$$;
revoke all on function public.admin_membership_snapshot_v1(boolean,boolean) from public,anon,authenticated;
grant execute on function public.admin_membership_snapshot_v1(boolean,boolean) to service_role;
commit;
