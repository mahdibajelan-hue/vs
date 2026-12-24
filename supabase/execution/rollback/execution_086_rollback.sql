-- Rollback of 086. Copies stamped electronically stay (their files are whole); the record of which stamps they carry is lost.
do $$ declare d text; f record; begin
  d := pg_get_functiondef('public.ex_eng_afd_guard()'::regprocedure);
  d := replace(d, 'if auth.uid() is not null then new.uploaded_by := auth.uid(); new.stamps := ''[]''; new.cycle_id := null; end if;', 'new.uploaded_by := auth.uid();');
  execute replace(replace(d, 'new.uploaded_at, new.stamps)', 'new.uploaded_at)'), 'old.uploaded_at, old.stamps)', 'old.uploaded_at)');
  execute replace(pg_get_functiondef('public.my_engineering_notifications()'::regprocedure), ' and not exists (select 1 from ex_eng_doc_cycles y where y.doc_id = d.id and y.result = ''approved'' and lower(coalesce(y.file_path, '''')) like ''%.pdf'')) /* no pdf to stamp */ afd', ') afd');
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ '^ex_(bd|dd)_' and position('ex_project_tag(id)' in p.prosrc) > 0 loop
    execute replace(pg_get_functiondef(f.oid), 'ex_project_tag(id)', 'upper(coalesce(nullif(btrim(project_code), ''''), ''PRJ''))');
  end loop;
  for f in select oid::regprocedure p from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ex_bd_next_code', 'ex_dd_next_code', 'ex_bd_stamp_plan', 'ex_dd_stamp_plan', 'ex_bd_stamp_store', 'ex_dd_stamp_store', 'ex_bd_op_ok', 'ex_dd_op_ok', 'ex_project_tag', 'ex_tag_of_name') loop execute format('drop function if exists %s', f.p); end loop;
end $$;
create or replace function public.ex_dd_credit(d ex_eng_docs, p_day date, c jsonb, out step text, out pct numeric) language plpgsql stable security definer set search_path to 'public' as $f$
begin select k.step, k.pct into step, pct from ex_bd_credit(d, p_day, c) k; if step = 'no_afd' then step := 'approved'; pct := (c->>'approved')::numeric; end if; end $f$;
alter table ex_eng_afd drop column if exists stamps, drop column if exists cycle_id;
notify pgrst, 'reload schema';
