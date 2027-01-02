-- Extend only the existing service-role membership read. CREATE OR REPLACE preserves its grants.
create or replace function public.admin_membership_snapshot_v1(detail boolean default false, coaching boolean default false)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
select public.admin_directory_snapshot_v1(detail,coaching) || jsonb_build_object(
-- Only the active, verified prepaid term per account. Never join orders into recurring sales.
'bandAnnual',coalesce((select jsonb_object_agg(owner_id,jsonb_build_object(
 'order',upper(left(id::text,8)),'start',activated_at,'end',expires_at,'paidAt',paid_at,'amount',cents/100.0
 )) from (
  select distinct on (owner_id) owner_id,id,activated_at,expires_at,paid_at,cents
  from elite_band.orders
  where sku='bundle' and cents=26900 and state='paid' and owner_id is not null
    and session_id ~ '^cs_live_.+' and payment_id ~ '^pi_.+' and charge_id ~ '^ch_.+'
    and paid_at<=now() and activated_at<=now() and expires_at>now()
    and expires_at=activated_at+interval '12 months'
  order by owner_id,expires_at desc,id
 ) active_bundles),'{}'::jsonb),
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
