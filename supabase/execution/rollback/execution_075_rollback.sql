-- removes the basic design of the demo project DEMO-42 (seeded by execution/075, with anything added to it since), its
-- budget entries included. Afterwards 075 can be run again for fresh data.
do $$ declare pid uuid; begin
  select id into pid from master_projects where project_code = 'DEMO-42';
  if pid is null then return; end if;
  delete from ex_bd_statements where project_id = pid;
  delete from fin_contracts where master_project_id = pid and contract_type = 'basic_design';
  delete from ex_bd_contracts where project_id = pid;
  alter table ex_eng_afd disable trigger ex_eng_afd_guard;
  delete from ex_eng_afd where project_id = pid;
  alter table ex_eng_afd enable trigger ex_eng_afd_guard;
  delete from ex_eng_docs where project_id = pid and stream = 'basic';
  delete from ex_bd_transmittals where project_id = pid;
  delete from ex_bd_lists where project_id = pid;
end $$;
