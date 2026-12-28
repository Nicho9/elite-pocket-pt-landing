-- Intake only. No changes to ordering or access.
revoke execute on function public.admin_intake_report_v1(text,boolean) from service_role;
