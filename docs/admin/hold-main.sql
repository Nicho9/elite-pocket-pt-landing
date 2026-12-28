-- Manual containment. Retains all entries, versions and source data.
begin;
revoke execute on function public.admin_finance_record_v1(uuid,uuid,integer,jsonb),
 public.admin_directory_snapshot_v1(boolean,boolean),public.admin_finance_snapshot_v1(),public.admin_membership_snapshot_v1(boolean,boolean) from service_role;
commit;
