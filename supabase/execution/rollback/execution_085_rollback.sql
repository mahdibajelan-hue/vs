-- Rollback of 085. The circulation of detailed design (lists, transmittals, comments, validity, freeze, opinions) is lost; the
-- register, its cycles and the copies stay, and what was signed stays in the trust center.
drop policy if exists dd_files_write on storage.objects;
drop policy if exists ex_eng_afd_insert_detail on ex_eng_afd;
do $$ declare d text; f record; t record; begin
  d := replace(pg_get_functiondef('public.my_engineering_notifications()'::regprocedure), 'v := v || ex_dd_notices();', '');
  execute replace(d, 'c.doc_id = d.id and c.result = ''pending'' and c.transmittal_id is null', 'c.doc_id = d.id and c.result = ''pending''');
  execute replace(pg_get_functiondef('public.ofc_can_own_meetings()'::regprocedure), ' or ex_dd_is_head()', '');
  execute replace(pg_get_functiondef('public.ofc_mn_can_create()'::regprocedure), ' or ex_dd_is_head()', '');
  execute regexp_replace(pg_get_functiondef('public.esg_facts(uuid)'::regprocedure), '\n\s*when ''ex_dd_freezes'' then [^\n]*', '');
  execute regexp_replace(pg_get_functiondef('public.esg_can_see(uuid)'::regprocedure), '\n\s*if d\.source_table = ''ex_dd_freezes'' then [^\n]*', '');
  execute replace(pg_get_functiondef('public.ex_doc_review(uuid,text,date)'::regprocedure), 'result = ''pending'' and transmittal_id is null order by', 'result = ''pending'' order by');
  execute regexp_replace(pg_get_functiondef('public.ex_doc_submit(uuid,text,text,date)'::regprocedure), 'if auth\.uid\(\) is not null then raise exception ''[^'']*''; end if;\s*', '');
  execute replace(pg_get_functiondef('public.ex_eng_cycle_sync()'::regprocedure), '(stream = ''basic'' or last.transmittal_id is not null)', 'stream = ''basic''');
  for t in select oid::regclass r from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'ex\_dd\_%' loop execute format('drop table if exists %s cascade', t.r); end loop;
  for f in select tgname, tgrelid::regclass r from pg_trigger where not tgisinternal and tgname like 'ex\_dd\_%' loop execute format('drop trigger if exists %I on %s', f.tgname, f.r); end loop;
  for f in select oid::regprocedure p from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'ex\_dd\_%' or proname in ('ex_bd_mirror', 'ex_bd_twin', 'ex_bd_say')) loop execute format('drop function if exists %s cascade', f.p); end loop;
end $$;
drop index if exists ex_eng_doc_cycles_transmittal;
-- the foreign key to ex_bd_transmittals comes back only when no submission of detailed design names a transmittal
do $$ begin
  if not exists (select 1 from ex_eng_doc_cycles c where c.transmittal_id is not null and not exists (select 1 from ex_bd_transmittals t where t.id = c.transmittal_id)) then
    alter table ex_eng_doc_cycles add constraint ex_eng_doc_cycles_transmittal_id_fkey foreign key (transmittal_id) references ex_bd_transmittals(id) on delete cascade;
  end if;
end $$;
update rasta_modules set label_fa = 'پیشرفت مهندسی و آمادگی اجرا' where key = 'engineering';
notify pgrst, 'reload schema';
