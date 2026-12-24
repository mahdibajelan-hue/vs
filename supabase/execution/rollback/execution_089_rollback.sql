-- Rollback of execution/089: the content without «total» and «lead», and no fixed place for the head of the project.
do $$ declare d text; begin
  d := pg_get_functiondef('public.ex_bd_freeze_content(uuid)'::regprocedure);
  execute regexp_replace(d, ' ''total'', \(select count\(\*\) from ex_eng_docs t .*? limit 1\),', '');
  d := pg_get_functiondef('public.ex_bd_freeze_open(uuid,jsonb)'::regprocedure);
  execute regexp_replace(d, 'if exists \(select 1 from jsonb_array_elements\(p->''signers''\) with ordinality z\(s, o\) .*?end if;\s*', '');
end $$;
select ex_bd_mirror();
notify pgrst, 'reload schema';
