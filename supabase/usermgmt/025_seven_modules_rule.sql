-- 025: the rest of the modules that work by project can follow the table of positions (018), each by a switch of its own, off until the admin turns it on:
-- land acquisition, life cycle and gates, stakeholders, digital twin, start-up readiness, tests, station piping. In most of them whoever opened the
-- module also wrote in it, in every project he could see; with the switch on «view» only sees, and a level counts in the project it is given for.
--   any level above «view» works in the module (a review or an approval is itself entered on the same rows), and besides
--   testing   a section is accepted by review or approval, a pack by approval · pssr  a closed punch is verified by review or approval
--   stagegate the decision at a gate stays with approval · landacq  e enters, r reviews in the turn of his inner role, f money and the last word, g deletes
-- The old question of a function is kept beside it (…_own). An administrator is asked the old way. The named signers of a start-up still sign by name.
-- The five modules without projects (missions, reports, competency, estimator, pipepulse) have no switch: there a person works on what is his own.
-- Idempotent; no begin/commit. Undo: supabase/usermgmt/rollback/025_seven_modules_rule.sql (turning the switches off is enough)

do $d$ declare s text; f regprocedure; n text; d text; begin
  if to_regprocedure('public.my_sg_projects()') is null then
    execute 'create function my_sg_projects() returns setof text language sql stable security definer set search_path to ''public'' as $q$ select s.name from sg_projects s where is_admin_user() or s.is_guide or s.master_project_id in (select my_projects()) $q$';
    revoke all on function my_sg_projects() from public, anon; grant execute on function my_sg_projects() to authenticated;
  end if;
  foreach s in array array['ht_may_write(uuid)', 'sh_can_access(uuid)', 'my_sg_projects()', 'pssr_may(uuid)', 'la_my_role(uuid)', 'la_can_view(uuid)', 'la_can_edit(uuid)', 'la_can_manage_payments(uuid)', 'la_can_delete(uuid)'] loop
    f := to_regprocedure('public.' || s); n := split_part(s, '(', 1); if f is null then raise exception '% is missing', s; end if;
    if to_regprocedure('public.' || replace(s, '(', '_own(')) is not null then continue; end if;
    d := regexp_replace(pg_get_functiondef(f), '\m' || n || '\(', n || '_own(', 'g');
    if n ~ '^la_can_' then d := replace(replace(d, 'la_my_role(', 'la_my_role_own('), 'la_can_view(', 'la_can_view_own('); end if;
    execute d; execute format('revoke all on function %s from public, anon, authenticated', replace(s, '(', '_own('));
  end loop;
end $d$;

create or replace function um_rule_modules() returns text[] language sql immutable set search_path to 'public' as $f$ select array['risk', 'issues', 'execution', 'scheduling', 'engineering', 'basicdesign', 'statements', 'change', 'material',
  'landacq', 'stagegate', 'stakeholders', 'pipelinedigitaltwin', 'pssr', 'testing', 'stationpiping'] $f$;
/* the projects in which he does more than look; asked once per query by the policies below */
create or replace function um_work_projects(p_module text) returns setof uuid language sql stable security definer set search_path to 'public' as
  $f$ select m.id from master_projects m where um_may(m.id, p_module, 'e') or um_may(m.id, p_module, 'r') $f$;
create or replace function um_works(p_project uuid, p_module text) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select um_may(p_project, p_module, 'e') or um_may(p_project, p_module, 'r') $f$;

------------------------------------------------------------------------------------------------ the questions
create or replace function ht_may_write(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_by_table('testing') then um_works(p_project, 'testing') else ht_may_write_own(p_project) end $f$;
create or replace function sh_can_access(p uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_by_table('stakeholders') then um_may(p, 'stakeholders', 'v') else sh_can_access_own(p) end $f$;
create or replace function my_sg_projects() returns setof text language sql stable security definer set search_path to 'public' as
  $f$ select x from my_sg_projects_own() x where not um_by_table('stagegate') or x in (select s.name from sg_projects s where s.is_guide or um_may(s.master_project_id, 'stagegate', 'v')) $f$;
/* the plans he may write in; the shared guide only for somebody who works in a project of his own */
create or replace function um_sg_work() returns setof text language sql stable security definer set search_path to 'public' as
  $f$ select s.name from sg_projects s where um_works(s.master_project_id, 'stagegate') or (s.is_guide and exists (select 1 from um_work_projects('stagegate'))) $f$;
create or replace function pssr_may(p_system uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select pssr_may_own(p_system) and (not um_by_table('pssr') or exists (select 1 from pssr_systems s where s.id = p_system and um_may(s.master_project_id, 'pssr', 'v'))) $f$;
/* the inner role still says whose turn it is on a parcel, for somebody the table gives that work; «manage» without a role of its own is the executive's */
create or replace function la_my_role(p_master_project_id uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select case when um_by_table('landacq') then (select case
      when r in ('contractor') and um_may(p_master_project_id, 'landacq', 'e') then r when r in ('consultant', 'employer_legal') and um_may(p_master_project_id, 'landacq', 'r') then r
      when r = 'project_manager' and um_may(p_master_project_id, 'landacq', 'f') then r when (r is null or r = 'executive') and um_may(p_master_project_id, 'landacq', 'g') then 'executive' end from (select la_my_role_own(p_master_project_id) r) z)
    else la_my_role_own(p_master_project_id) end $f$;
create or replace function la_can_view(p_master_project_id uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_by_table('landacq') then um_may(p_master_project_id, 'landacq', 'v') else la_can_view_own(p_master_project_id) end $f$;
create or replace function la_can_edit(p_master_project_id uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_by_table('landacq') then um_may(p_master_project_id, 'landacq', 'e') else la_can_edit_own(p_master_project_id) end $f$;
create or replace function la_can_manage_payments(p_master_project_id uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_by_table('landacq') then um_may(p_master_project_id, 'landacq', 'f') else la_can_manage_payments_own(p_master_project_id) end $f$;
create or replace function la_can_delete(p_master_project_id uuid) returns boolean language sql stable security definer set search_path to 'public' as
  $f$ select case when um_by_table('landacq') then um_may(p_master_project_id, 'landacq', 'g') else la_can_delete_own(p_master_project_id) end $f$;

do $d$ declare d text; f regprocedure; begin
  select oid::regprocedure into f from pg_proc where pronamespace = 'public'::regnamespace and proname = 'ht_stage_set'; d := pg_get_functiondef(f);
  if position('um_by_table' in d) = 0 then
    d := regexp_replace(d, '(perform set_config\(''ht\.rpc'', ''1'', true\);)', E'if not p_failed and p_stage = ''accepted'' and um_by_table(''testing'') and not um_may(pid, ''testing'', case when p_kind = ''pack'' then ''f'' else ''r'' end) then raise exception ''hydro_acceptance_requires_approver'' using errcode = ''42501''; end if;\n  \\1');
    if position('um_by_table' in d) = 0 then raise exception 'ht_stage_set is not the one expected'; end if; execute d;
  end if;
  select oid::regprocedure into f from pg_proc where pronamespace = 'public'::regnamespace and proname = 'sh_concern_raise'; d := pg_get_functiondef(f);
  if position('um_works' in d) = 0 then
    d := regexp_replace(d, 'not sh_can_access\(c\.master_project_id\)', 'not (sh_can_access(c.master_project_id) and (not um_by_table(''stakeholders'') or um_works(c.master_project_id, ''stakeholders'')))');
    if position('um_works' in d) = 0 then raise exception 'sh_concern_raise is not the one expected'; end if; execute d;
  end if;
end $d$;
create or replace function um_punch_verified() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if new.status = 'verified' and old.status is distinct from 'verified' and auth.uid() is not null and um_by_table('pssr')
    and not um_may((select master_project_id from pssr_systems where id = new.system_id), 'pssr', 'r') then raise exception 'not_allowed' using errcode = '42501'; end if;
  return new;
end $f$;
drop trigger if exists um_punch_verified on pssr_punches; create trigger um_punch_verified before update on pssr_punches for each row execute function um_punch_verified();

------------------------------------------------------------------------------------------------ the rows
/* four policies on a table: who sees and who writes, beside what was asked before. While the switch is off they answer «yes», once per query */
create or replace function um_row_rule(p_table text, p_module text, p_see text, p_work text) returns void language plpgsql set search_path to 'public' as $f$
declare off_ text := format('(select not um_by_table(%L)) or ', p_module); c record;
begin
  for c in select * from (values ('um_rule_v', 'select', p_see, null), ('um_rule_i', 'insert', null, p_work), ('um_rule_u', 'update', p_work, p_work), ('um_rule_d', 'delete', p_work, null)) x(n, cmd, u, w) loop
    execute format('drop policy if exists %I on %I', c.n, p_table);
    execute format('create policy %I on %I as restrictive for %s to authenticated', c.n, p_table, c.cmd) || coalesce(' using (' || off_ || c.u || ')', '') || coalesce(' with check (' || off_ || c.w || ')', '');
  end loop;
end $f$;
do $p$ declare t record; m text; p text; begin
  for t in select c.relname r, exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'master_project_id' and not a.attisdropped) own, exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'project_name' and not a.attisdropped) pn,
      exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'system_id' and not a.attisdropped) sy
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relrowsecurity and c.relname ~ '^(ht|ct|sp|sh|pdt|pssr|sg)_' order by 1 loop
    m := case split_part(t.r, '_', 1) when 'ht' then 'testing' when 'ct' then 'testing' when 'sp' then 'stationpiping' when 'sh' then 'stakeholders' when 'pdt' then 'pipelinedigitaltwin' when 'pssr' then 'pssr' else 'stagegate' end;
    if t.r = 'sg_projects' then perform um_row_rule(t.r, m, 'is_guide or master_project_id in (select um_open_projects(array[''stagegate'']))', 'master_project_id in (select um_work_projects(''stagegate''))'); continue; end if;
    if m = 'stagegate' and t.pn then
      -- the reading of these goes through my_sg_projects already
      perform um_row_rule(t.r, m, 'project_name in (select my_sg_projects())', 'project_name in (select um_sg_work())'); continue; end if;
    if t.r = 'sg_lifecycle_schedule_baseline_items' then
      p := '(select b.project_name from sg_lifecycle_schedule_baselines b where b.id = baseline_id) in (select ';
      perform um_row_rule(t.r, m, p || 'my_sg_projects())', p || 'um_sg_work())'); continue; end if;
    -- the lists all plans share: read by everybody, written by somebody who works in a plan (and by the older rule of each)
    if m = 'stagegate' then perform um_row_rule(t.r, m, 'true', 'exists (select 1 from um_work_projects(''stagegate''))'); continue; end if;
    p := case when t.own then 'master_project_id' when m = 'pssr' and t.sy then '(select s.master_project_id from pssr_systems s where s.id = system_id)'
      when t.r = 'pssr_gasin_logs' then '(select s.master_project_id from pssr_gasin_permits g join pssr_systems s on s.id = g.system_id where g.id = permit_id)' when t.r = 'pdt_asset_events' then '(select a.master_project_id from pdt_assets a where a.id = asset_id)' end;
    if p is null then continue; end if; -- lists without a project (the checklist template) keep their own rule
    perform um_row_rule(t.r, m, format('%s in (select um_open_projects(array[%L]))', p, m), format('%s in (select um_work_projects(%L))', p, m));
  end loop;
end $p$;

------------------------------------------------------------------------------------------------ the page: what is true now, and the list
create or replace function um_level_letters(p_module text, p_level text) returns text language sql immutable set search_path to 'public' as $f$
  select case when p_module = 'issues' then case um_plain_level(p_level) when 'view' then 'v' when 'entry' then 've' when 'approve' then 'vewa' when 'manage' then 'vewag' else '' end
    when p_module in ('execution', 'scheduling', 'basicdesign', 'statements', 'material', 'landacq') then case p_level when 'view' then 'v' when 'entry' then 've' when 'submit' then 've' when 'review' then 'vr' when 'approve' then 'vra' when 'manage' then 'verag' else '' end
    when p_module in ('change', 'testing') then case p_level when 'view' then 'v' when 'entry' then 've' when 'submit' then 've' when 'review' then 'ver' when 'approve' then 'vera' when 'manage' then 'verag' else '' end
    when p_module = 'engineering' then case p_level when 'view' then 'v' when 'entry' then 've' when 'submit' then 've' when 'review' then 'vr' when 'approve' then 'vr' when 'manage' then 'verg' else '' end
    when p_module = 'pssr' then case p_level when 'view' then 'v' when 'entry' then 've' when 'submit' then 've' when 'review' then 'ver' when 'approve' then 'ver' when 'manage' then 'verg' else '' end
    when p_module in ('stakeholders', 'pipelinedigitaltwin', 'stationpiping') then case p_level when 'none' then '' when 'view' then 'v' else 've' end
    when p_module = 'stagegate' then case p_level when 'none' then '' when 'view' then 'v' when 'approve' then 'vea' when 'manage' then 'veag' else 've' end
    else case um_plain_level(p_level) when 'view' then 'v' when 'entry' then 've' when 'approve' then 'vea' when 'manage' then 'veag' else '' end end $f$;
create or replace function um_seven_now(p_module text, p uuid) returns text language plpgsql stable security definer set search_path to 'public' as $f$
declare u boolean := um_by_table(p_module); me uuid := auth.uid(); acc boolean;
begin
  if u and p_module <> 'landacq' then
    if not um_may(p, p_module, 'v') then return ''; end if;
    return concat('v', case when um_works(p, p_module) then 'e' end, case when p_module in ('testing', 'pssr') and um_may(p, p_module, 'r') then 'r' end, case when p_module in ('testing', 'stagegate') and um_may(p, p_module, 'f') then 'a' end,
      case when p_module in ('testing', 'stagegate', 'pssr') and um_may(p, p_module, 'g') then 'g' end);
  end if;
  if p_module = 'landacq' then
    if not la_can_view(p) then return ''; end if;
    return concat('v', case when la_can_edit(p) then 'e' end, case when case when u then um_may(p, 'landacq', 'r') else coalesce(la_my_role(p), '') in ('consultant', 'employer_legal', 'executive') end then 'r' end, case when la_can_manage_payments(p) then 'a' end, case when la_can_delete(p) then 'g' end);
  end if;
  acc := case p_module when 'stakeholders' then sh_can_access(p) when 'testing' then rasta_user_can_access_master_project(p) and my_module_any(array['testing', 'weldqc']) when 'stationpiping' then rasta_user_can_access_master_project(p) and my_module_any(array['stationpiping', 'execution'])
    when 'stagegate' then rasta_user_can_access_master_project(p) else rasta_user_can_access_master_project(p) and my_module_any(array[p_module]) end;
  if not coalesce(acc, false) then return ''; end if;
  -- before the rule whoever saw these also wrote in them
  return concat('ve', case when p_module in ('testing', 'pssr') then 'r' end, case when p_module = 'testing' and (rasta_has_permission(me, 'testing', 'approve') or rasta_has_permission(me, 'weldqc', 'approve')) or p_module = 'stagegate' and (rasta_has_permission(me, 'stagegate', 'approve') or rasta_has_permission(me, 'stagegate', 'configure')) then 'a' end,
    case when p_module in ('testing', 'pssr', 'stagegate') and rasta_has_permission(me, p_module, 'configure') then 'g' end);
end $f$;
create or replace function um_now_letters(p_module text, p_source uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select case when p_module = 'risk' then case when rm_sees(p_source) then concat('v', case when rm_can_edit(p_source) then 'e' end, case when rm_can_approve(p_source) then 'a' end, case when rm_can_manage(p_source) then 'g' end) else '' end
    when p_module = 'issues' then case when im_sees(p_source) then concat('v', case when im_can_enter(p_source) then 'e' end, case when im_can_edit_all(p_source) then 'w' end, case when im_can_approve(p_source) then 'a' end, case when im_can_manage(p_source) then 'g' end) else '' end
    when p_module in ('statements', 'change', 'material') then um_three_now(p_module, p_source)
    when p_module in ('landacq', 'stagegate', 'stakeholders', 'pipelinedigitaltwin', 'pssr', 'testing', 'stationpiping') then um_seven_now(p_module, p_source)
    else ex_now(p_module, p_source) end $f$;
do $d$ declare d text; begin
  d := pg_get_functiondef('um_truth_rows(uuid)'::regprocedure);
  if position('um_seven_now' in d) = 0 then
    d := regexp_replace(d, '\(''pipelinedigitaltwin'', p\.id,[^\n]*\n', E'(''-'', p.id, false, false, false, false, false)\n');
    d := regexp_replace(d, '\(''(landacq|stagegate|stakeholders|pssr|testing|stationpiping)'', p\.id,[^\n]*\n', E'\n', 'g');
    d := replace(d, E'    union all\n    select ''issues'', p.id', E'    union all\n    select y.m, p.id, position(''v'' in y.l) > 0, position(''e'' in y.l) > 0, y.l ~ ''[ra]'', position(''g'' in y.l) > 0, false\n      from p cross join lateral (select k.m, um_seven_now(k.m, p.id) l from (values (''landacq''), (''stagegate''), (''stakeholders''), (''pipelinedigitaltwin''), (''pssr''), (''testing''), (''stationpiping'')) k(m) offset 0) y\n    union all\n    select ''issues'', p.id');
    if position('um_seven_now' in d) = 0 or d ~ '\(''(landacq|stagegate|stakeholders|pipelinedigitaltwin|pssr|testing|stationpiping)'', p\.id' then raise exception 'um_truth_rows is not the one expected'; end if;
    execute d;
  end if;
end $d$;
/* what the table gives the signed-in person per project in one module, for the page of the module */
create or replace function um_my_levels(p_module text) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('rule', um_by_table(p_module), 'projects', case when um_by_table(p_module) then coalesce((select jsonb_object_agg(x.project_id, x.l) from (select l.project_id, um_letters(string_agg(um_level_letters(p_module, l.level), '')) l from um_levels(auth.uid(), p_module) l group by 1) x), '{}') else '{}' end) $f$;

revoke all on function um_work_projects(text), um_works(uuid, text), um_sg_work(), um_punch_verified(), um_row_rule(text, text, text, text), um_seven_now(text, uuid), um_level_letters(text, text), um_now_letters(text, uuid), um_my_levels(text) from public, anon, authenticated;
grant execute on function um_work_projects(text), um_works(uuid, text), um_sg_work(), um_my_levels(text) to authenticated;
notify pgrst, 'reload schema';
