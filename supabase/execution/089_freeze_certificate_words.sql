-- execution/089: what the freeze certificate says and who signs it. The signed content also tells how many documents the
-- register has (so «all documents» is said only when it is true) and which signer is the head of the project; he signs last.
-- The operator gives an opinion on the documents and signs no certificate. Needs 084–086. Idempotent.
-- Rollback: rollback/execution_089_rollback.sql
do $$ declare d text; a text; begin
  d := pg_get_functiondef('public.ex_bd_freeze_content(uuid)'::regprocedure);
  if position('''total''' in d) = 0 then
    a := '''external'', f.external,'; if position(a in d) = 0 then raise exception 'ex_bd_freeze_content is not the expected version'; end if;
    execute replace(d, a, a || ' ''total'', (select count(*) from ex_eng_docs t where t.project_id = f.project_id and t.stream = ''basic'' and t.status <> ''superseded''), ''lead'', (select btrim(s->>''title'') from jsonb_array_elements(f.signers) s where exists (select 1 from master_project_team t where t.project_id = f.project_id and t.user_id = (s->>''user_id'')::uuid and t.position_key = ''executive'') limit 1),');
  end if;
  d := pg_get_functiondef('public.ex_bd_freeze_open(uuid,jsonb)'::regprocedure);
  if position('آخرین امضاکننده' in d) = 0 then
    a := 'for x in select * from jsonb_to_recordset(coalesce(p->''external'', ''[]''))'; if position(a in d) = 0 then raise exception 'ex_bd_freeze_open is not the expected version'; end if;
    execute replace(d, a, 'if exists (select 1 from jsonb_array_elements(p->''signers'') with ordinality z(s, o) join master_project_team t on t.project_id = p_project and t.user_id = (z.s->>''user_id'')::uuid and t.position_key = ''executive'' where z.o < jsonb_array_length(p->''signers'')) then raise exception ''مجری طرح آخرین امضاکننده است؛ ترتیب امضاها را اصلاح کنید.''; end if;
  ' || a);
  end if;
end $$;
do $$ declare c text; begin -- the position's description, whatever its column is called
  select column_name into c from information_schema.columns where table_schema = 'public' and table_name = 'um_positions' and column_name in ('description', 'duties', 'note') limit 1;
  if c is not null then execute format('update um_positions set %1$I = replace(%1$I, '' و امضای گواهی تثبیت'', '''') where key = ''operator_rep'' and %1$I like ''%% و امضای گواهی تثبیت%%''', c); end if;
end $$;
select ex_bd_mirror();
notify pgrst, 'reload schema';
