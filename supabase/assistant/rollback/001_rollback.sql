-- Undo of assistant/001. The nightly records and the members' list are removed with it.
do $$
declare r record; f oid; src text;
begin
  for r in select * from (values
    ('ph_extra_counts', '(asst_server() or rasta_user_can_access_master_project(p))', 'rasta_user_can_access_master_project(p)'),
    ('fin_land_summary', 'if not asst_server() and not la_can_view', 'if not la_can_view'),
    ('ex_bd_rules', '(asst_server() or ex_can_view(c.project_id))', 'ex_can_view(c.project_id)'),
    ('wq_weld_lines', 'if not asst_server() and (auth.uid() is null or', 'if auth.uid() is null or')) v(name, a, b)
  loop
    select p.oid into f from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.name;
    if f is null then continue; end if;
    src := replace(pg_get_functiondef(f), r.a, r.b);
    if r.name = 'wq_weld_lines' then src := replace(src, 'coalesce(ex_can_view(p_project), false)) then', 'coalesce(ex_can_view(p_project), false) then'); end if;
    execute src;
  end loop;
end $$;
drop function if exists asst_me(); drop function if exists asst_viewing(); drop function if exists asst_member_remove(uuid);
drop function if exists asst_member_save(uuid, text[], text[], int, date, text); drop function if exists asst_members_look(); drop function if exists asst_nights_look();
drop function if exists asst_night_next(int, uuid[]);
drop table if exists asst_sheets; drop table if exists asst_nights; drop table if exists asst_members; drop table if exists asst_member_log;
drop function if exists asst_open(); drop function if exists asst_server();
notify pgrst, 'reload schema';
