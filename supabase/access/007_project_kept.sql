-- 007 — a project with records is archived, not deleted. Some 170 tables follow a project by cascade (contracts, goods,
-- land, staff …) and the execution tables hold only its id, so one confirmed click could empty years of work.
--   md_project_records(project)  what the project holds, for the page (administrator)
--   trigger                      refuses the deletion while anything is there
-- What a project gets by itself (team, access, settings, links to the other modules) does not count as a record.
-- Maintenance on the server itself (auth.uid() is null) is not stopped. Rollback: rollback/007_rollback.sql

create or replace function md_project_records_all(p_project uuid, p_first boolean) returns table (tbl text, n bigint) language plpgsql stable security definer set search_path to 'public' as $f$
declare x record; c bigint;
begin
  for x in
    select a.attrelid::regclass::text t, a.attname col from pg_attribute a join pg_class k on k.oid = a.attrelid
    where k.relnamespace = 'public'::regnamespace and k.relkind = 'r' and a.attnum > 0 and not a.attisdropped and a.atttypid = 'uuid'::regtype
      and a.attname in ('master_project_id', 'project_id')
      and k.relname !~ '(_settings|_roles|_audit|_audit_log|_bank|_checklists|_sign_steps|_sign_slots|_signers|_thresholds|_lookups|_norms|_drift)$'
      and k.relname !~ '^(master_project_|radar_|um_|ai_|rasta_project_|rasta_user_)'
      and k.relname not in ('sg_projects', 'project_phases', 'plc_project_lifecycle', 'plc_project_strategy', 'pf_project_scores', 'ph_snapshots', 'project_members', 'im_project_members', 'rm_project_members', 'ex_required_forms', 'cor_counters', 'pst_contract_cfg')
    order by 1
  loop
    if p_first then
      execute format('select count(*) from (select 1 from public.%s where %I = $1 limit 1) z', x.t, x.col) into c using p_project;
    else
      execute format('select count(*) from public.%s where %I = $1', x.t, x.col) into c using p_project;
    end if;
    if c > 0 then tbl := x.t; n := c; return next; if p_first then return; end if; end if;
  end loop;
  select count(*) into c from im_issues i join im_projects q on q.id = i.project_id where q.master_ref_id = p_project;
  if c > 0 then tbl := 'im_issues'; n := c; return next; end if;
  select count(*) into c from rm_risks i join rm_projects q on q.id = i.project_id where q.master_ref_id = p_project;
  if c > 0 then tbl := 'rm_risks'; n := c; return next; end if;
end $f$;

create or replace function md_project_records(p_project uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return (select jsonb_build_object('tables', count(*), 'rows', coalesce(sum(n), 0), 'list', coalesce(jsonb_agg(jsonb_build_object('t', tbl, 'n', n) order by n desc), '[]')) from md_project_records_all(p_project, false));
end $f$;

create or replace function md_project_keep() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null then return old; end if;
  if exists (select 1 from md_project_records_all(old.id, true)) then raise exception 'project_has_records'; end if;
  return old;
end $f$;
create or replace trigger trg_md_project_keep before delete on master_projects for each row execute function md_project_keep();
revoke all on function md_project_records_all(uuid, boolean), md_project_keep() from public, anon, authenticated;
revoke all on function md_project_records(uuid) from public, anon;
grant execute on function md_project_records(uuid) to authenticated;
