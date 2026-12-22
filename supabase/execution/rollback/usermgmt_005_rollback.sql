-- rollback of usermgmt/005: the module gate policies, the stamp and the two functions go
do $$ declare r record; begin
  for r in select tablename from pg_policies where schemaname = 'public' and policyname = 'app_module_gate' loop
    execute format('drop policy if exists app_module_gate on public.%I', r.tablename);
  end loop;
end $$;
drop trigger if exists trg_rasta_module_access_stamp on public.rasta_user_module_access;
drop function if exists public.rasta_module_access_stamp();
drop function if exists public.app_can(text, text, uuid);
drop function if exists public.app_module_open(text);
