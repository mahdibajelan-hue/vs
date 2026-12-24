-- Rollback of execution/088. Stamped files and their records stay; the QR codes on them no longer open anything.
drop function if exists public.ex_stamp_look(text, text);
do $$ declare d text; begin
  d := pg_get_functiondef('public.ex_bd_stamp_store(uuid,uuid,uuid,text,text,bigint,text,jsonb)'::regprocedure);
  execute replace(d, 'and stamps @> (select jsonb_agg(jsonb_build_object(''k'', x->''k'')) from jsonb_array_elements(p_stamps) x) /* kinds of stamps */)', 'and stamps @> p_stamps)');
end $$;
drop index if exists idx_ex_eng_afd_stamps;
drop index if exists idx_ex_eng_afd_sha;
select ex_bd_mirror();
notify pgrst, 'reload schema';
