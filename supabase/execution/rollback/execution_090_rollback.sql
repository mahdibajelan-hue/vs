-- Rollback of execution/090. The packages made so far are lost with their tables.
do $$ declare d text; begin
  d := pg_get_functiondef('public.ex_bd_freeze_data(uuid)'::regprocedure);
  execute replace(d, '''releases'', ex_bd_release_list(p_project), ''copies'', ex_bd_release_copies(p_project), ', '');
end $$;
select ex_bd_mirror();
drop function if exists public.ex_release_look(text);
do $$ declare s text; f text; begin
  foreach s in array array['bd', 'dd'] loop
    foreach f in array array['release_list(uuid)', 'release_copies(uuid)', 'release_open(uuid,jsonb)', 'release_files(uuid)', 'release_void(uuid,text)', 'release_state(uuid,uuid)', 'copy_of(uuid,uuid)'] loop execute format('drop function if exists public.ex_%s_%s', s, f); end loop;
    execute format('drop table if exists ex_%s_releases', s);
  end loop;
end $$;
notify pgrst, 'reload schema';
