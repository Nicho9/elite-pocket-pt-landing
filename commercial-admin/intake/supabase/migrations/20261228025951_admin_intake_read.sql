-- COMMERCIAL INTAKE only. Passive reads, no expiration maintenance or Stripe polling.
begin;
create function public.admin_intake_report_v1(scope text,detail boolean)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
select coalesce(jsonb_agg(jsonb_build_object(
 'id',o.id,'uid',case when scope<>'finance' then o.uid end,'offer',o.offer,
 'name',case when detail and scope<>'finance' then o.name end,
 'email',case when detail and scope<>'finance' then o.email end,
 'state',o.state,'cents',o.cents,'start',o.start_at,'end',o.end_at,'paid',o.paid_at,
 'removed',o.removed_at,'fulfilled',o.fulfilled_at,'cancel',o.cancel_at_end,
 'receipt',case when scope='finance' and o.payment is not null then md5(o.payment) end,
 'verified',o.session like 'cs\_live\_%' escape '\' and o.paid_at is not null and
    ((o.offer='challenge' and o.payment is not null) or (o.offer='vip' and o.subscription is not null)),
 'guest',o.uid is null,'registered',o.created_at,
 'confirmation',case when scope='members' and detail then (select max(d.sent_at)
    from website_intake.transformation_delivery d where d.order_id=o.id and d.recipient='buyer') end
) order by o.created_at desc,o.id),'[]'::jsonb)
from website_intake.orders o left join website_intake.transformation_bookings b on b.order_id=o.id
where ((o.offer='challenge' and scope in ('members','finance')) or (o.offer='vip' and scope in ('vip','finance')))
and (b.live is true or (b.order_id is null and o.session like 'cs\_live\_%' escape '\'))
$$;
revoke all on function public.admin_intake_report_v1(text,boolean) from public,anon,authenticated;
grant execute on function public.admin_intake_report_v1(text,boolean) to service_role;
commit;
