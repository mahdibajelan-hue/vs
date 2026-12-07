-- Moves the tables of maintenance/2026_12_cleanup.sql back into «public».
-- The deleted demo history (ex_audit, ex_register_history of the demo projects) cannot be brought back from here.
begin;
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'zz_archive' loop
    if to_regclass('public.' || quote_ident(t)) is null then
      execute format('alter table zz_archive.%I set schema public', t);
    end if;
  end loop;
end $$;
commit;
