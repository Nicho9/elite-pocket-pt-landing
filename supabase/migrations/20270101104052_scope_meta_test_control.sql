-- Supabase's API enforces safeupdate. Limit the one-shot update to the locked control row.
do $$
declare
  original text := pg_get_functiondef('web_meta.manage(text,jsonb)'::regprocedure);
  marker text := 'update web_meta.control set test_code=null;';
begin
  if strpos(original,marker)=0 then raise exception 'unexpected Meta worker definition'; end if;
  execute replace(original,marker,
    'update web_meta.control set test_code=null where singleton and enabled_at is null and test_code is not null;');
end $$;
