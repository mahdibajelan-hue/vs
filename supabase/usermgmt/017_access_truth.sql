-- 017: what each person can really do, asked from the rules the modules themselves decide with.
-- Until now the page «سمت و دسترسی» was worked out from the general table of permissions, while most modules decide with functions and roles
-- of their own; the two differed. um_truth_rows puts itself in the person's place (the same session identity that RLS sees) and asks the very
-- functions that the policies of each module call, project by project. It only reads; nobody's access changes with this file.
--   um_access_truth(user)      for the person's file and the map: per module and project — real level, the level the table gives, and whether they agree
--   um_access_probe()          run by the timer only: reads one main table of each module with the person's own rights and records where the page
--                              and the database disagree (um_access_checks); the page shows the result and its time
-- Levels: own (only his own records) · view · entry · approve (review included) · manage.
-- Idempotent; no begin/commit. Undo: supabase/usermgmt/rollback/017_access_truth.sql

create or replace function um_truth_rows(p_user uuid) returns table (module text, project_id uuid, v boolean, e boolean, a boolean, g boolean, own boolean)
language plpgsql volatile security definer set search_path to 'public' as $f$
declare c1 text := current_setting('request.jwt.claims', true); c2 text := current_setting('request.jwt.claim.sub', true);
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  return query
  with o as materialized (select m.key, app_module_open(m.key) gate from rasta_modules m where m.is_active and m.key <> 'admin'),
  h as materialized (select q.module_key || '.' || q.action k from rasta_permissions q where rasta_has_permission(p_user, q.module_key, q.action)),
  p as materialized (select y.*, ex_can_configure(y.id) exc from (select mp.id, rasta_user_can_access_master_project(mp.id) acc, ex_can_view(mp.id) exv from master_projects mp offset 0) y where y.acc or y.exv or exists (select 1 from sv_people s where s.master_project_id = y.id and s.user_id = p_user)), -- a project out of reach opens nothing
  any_ as materialized (select my_module_any(array['material', 'execution', 'statements']) mat, my_module_any(array['finance', 'statements', 'executive']) fin, my_module_any(array['testing', 'weldqc']) tst,
    my_module_any(array['stationpiping', 'execution']) sta, app_module_open('execution') or app_module_open('basicdesign') doc, my_module_any(array['pssr']) pss, my_module_any(array['pipelinedigitaltwin']) pdt, exists (select 1 from h where k in ('stationpiping.create', 'stationpiping.edit', 'stationpiping.configure', 'stationpiping.review', 'stationpiping.approve',
      'execution.create', 'execution.edit', 'execution.configure', 'execution.review', 'execution.approve')) staw),
  mp_ as materialized (select x from my_projects() x), -- the rule of rpl_access, asked once
  r as materialized (
    select x.* from p cross join any_ n cross join lateral (values
      ('execution', p.id, p.exv, ex_allows(p.id, 'record'), ex_allows(p.id, 'review'), p.exc, false),
      ('scheduling', p.id, p.exv, sch_can_edit(p.id), sch_can_approve(p.id), p.exc, false),
      ('weldqc', p.id, p.exv, wq_can(p.id, 'submit') or wq_can(p.id, 'edit'), wq_can(p.id, 'approve') or wq_can(p.id, 'review'), wq_can(p.id, 'configure'), false),
      ('engineering', p.id, p.exv and n.doc, ex_allows(p.id, 'edit_activities') or ex_dd_can_write(p.id), ex_dd_can_approve(p.id), p.exc, false),
      ('basicdesign', p.id, p.exv and n.doc, ex_bd_can_write(p.id), ex_bd_can_approve(p.id), p.exc, false),
      ('material', p.id, (p.acc and n.mat) or mtl_allows(p.id, 'edit_items'), mtl_allows(p.id, 'edit_items') or mtl_allows(p.id, 'post_txn'), mtl_allows(p.id, 'approve_txn') or mtl_allows(p.id, 'review_stage') or mtl_allows(p.id, 'approve_stage'), mtl_can_configure() and mtl_is_member(p.id), false),
      ('finance', p.id, p.acc and n.fin, fin_can_write(p.id), pst_can_approve(p.id), p.acc and fin_can_configure(), false),
      ('statements', p.id, pst_can_view(p.id), pst_can_write(p.id), pst_can_approve(p.id), p.acc and fin_can_configure(), false),
      ('landacq', p.id, la_can_view(p.id), la_can_edit(p.id), la_can_manage_payments(p.id), la_can_delete(p.id), false),
      ('change', p.id, cm_can_view(p.id), chg_can_write_project(p.id), cardinality(cm_roles_in(p.id)) > 0, cm_can_manage_rules(), false),
      ('supervision', p.id, sv_can_read(p.id), sv_can_write(p.id), sv_can_manage(p.id) and exists (select 1 from h where k = 'supervision.approve'), sv_can_manage(p.id) and exists (select 1 from h where k = 'supervision.configure'),
        exists (select 1 from sv_people s where s.master_project_id = p.id and s.user_id = p_user)),
      ('stakeholders', p.id, sh_can_access(p.id), sh_can_access(p.id), false, false, false),
      ('delivery', p.id, ds_can(p.id, 'view'), ds_can(p.id, 'edit') or ds_can(p.id, 'create'), ds_can(p.id, 'approve') or ds_can(p.id, 'review'), ds_can(p.id, 'configure'), false),
      ('routeplanner', p.id, p.id in (select x from mp_) and exists (select 1 from h where k in ('routeplanner.view', 'routeplanner.configure')), p.id in (select x from mp_) and exists (select 1 from h where k in ('routeplanner.edit', 'routeplanner.create', 'routeplanner.configure')), p.id in (select x from mp_) and exists (select 1 from h where k in ('routeplanner.approve', 'routeplanner.review', 'routeplanner.configure')), p.id in (select x from mp_) and exists (select 1 from h where k = 'routeplanner.configure'), false),
      -- these write wherever they can read: their policies know no «view only»
      ('stagegate', p.id, p.acc, p.acc, p.acc and exists (select 1 from h where k in ('stagegate.approve', 'stagegate.configure')), p.acc and exists (select 1 from h where k = 'stagegate.configure'), false),
      ('pssr', p.id, p.acc and n.pss, p.acc and n.pss, false, p.acc and exists (select 1 from h where k = 'pssr.configure'), false),
      ('testing', p.id, p.acc and n.tst, p.acc and n.tst, false, false, false),
      ('stationpiping', p.id, p.acc and n.sta, p.acc and n.staw, false, false, false),
      ('pipelinedigitaltwin', p.id, p.acc and n.pdt, p.acc and n.pdt, false, false, false)
    ) x(module, project_id, v, e, a, g, own)
    union all
    select 'issues', p.id, bool_or(im_is_project_member(s.s) or rasta_scope_ok_for_source('issues', s.s)), bool_or(im_is_project_member(s.s)), bool_or(im_project_role(s.s) in ('admin', 'approver')), bool_or(im_can_manage(s.s)), false
      from p cross join lateral um_module_projects(p.id, 'issues') s(s) group by p.id
    union all
    select 'risk', p.id, bool_or(rm_is_project_member(s.s) or rasta_scope_ok_for_source('risk', s.s)), bool_or(rm_can_edit(s.s)), bool_or(rm_project_role(s.s) in ('project_manager', 'risk_manager', 'management')), bool_or(rm_can_manage(s.s)), false
      from p cross join lateral um_module_projects(p.id, 'risk') s(s) group by p.id
    union all
    select 'pipepulse', m.master_project_id, bool_or(is_project_member(m.source_project_id) or rasta_scope_ok_for_source('pipepulse', m.source_project_id)), bool_or(can_edit_project(m.source_project_id)), false, bool_or(project_role(m.source_project_id) = 'owner'), false
      from rasta_project_mappings m where m.source_module = 'pipepulse' and m.status = 'confirmed' group by m.master_project_id
    -- not by project
    union all select 'missions', null, ms_is_manager() or ms_is_admin_affairs() or ms_is_support(), ms_is_manager() or ms_is_admin_affairs() or ms_is_support(), ms_is_manager() or ms_is_admin_affairs(), ms_is_executive(), true
    union all select 'office', null, coalesce(ofc_role_of(p_user), '') in ('executive', 'manager'), coalesce(ofc_role_of(p_user), '') in ('executive', 'manager'), coalesce(ofc_role_of(p_user), '') in ('executive', 'manager'), coalesce(ofc_role_of(p_user), '') in ('executive', 'manager'), true
    union all select 'estimator', null, false, false, false, false, true
    union all select 'competency', null, true, true, comp_is_assessment_designer(), comp_is_module_admin(), false
    union all select 'reporting', null, true, false, rp_can_review(), rp_can_configure(), false
    union all select 'executive', null, true, pf_can_score(), pf_can_govern(), exists (select 1 from h where k = 'executive.configure'), false
  )
  select r.module, r.project_id, coalesce(r.v, false), coalesce(r.v and r.e, false), coalesce(r.v and r.a, false), coalesce(r.v and r.g, false), coalesce(r.own, false)
    from r join o on o.key = r.module where o.gate and (r.v or r.own);
  perform set_config('request.jwt.claims', coalesce(c1, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(c2, ''), true);
end $f$;

create or replace function um_real_level(v boolean, e boolean, a boolean, g boolean, own boolean) returns text language sql immutable set search_path to 'public' as
  $f$ select case when g then 'manage' when a then 'approve' when e then 'entry' when v then 'view' when own then 'own' else 'none' end $f$;
/* the seven levels of the table in the same words */
create or replace function um_plain_level(p_level text) returns text language sql immutable set search_path to 'public' as
  $f$ select case p_level when 'submit' then 'entry' when 'review' then 'approve' when 'none' then 'none' else p_level end $f$;

create or replace function um_access_truth(p_user uuid) returns jsonb language plpgsql volatile security definer set search_path to 'public' as $f$
declare r jsonb; v_admin boolean; v_active boolean;
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  select coalesce(is_admin, false), coalesce(account_status, 'active') = 'active' into v_admin, v_active from profiles where id = p_user;
  if v_admin and v_active then return jsonb_build_object('admin', true, 'modules', '[]'::jsonb, 'at', now()); end if;
  with t as (select x.module, x.project_id, um_real_level(x.v, x.e, x.a, x.g, x.own) lv from um_truth_rows(p_user) x where v_active),
  held as ( -- a position and the projects it reaches; null = the whole
    select t.position_key k, t.project_id pid from master_project_team t where t.user_id = p_user and (t.end_date is null or t.end_date >= current_date) and (t.start_date is null or t.start_date <= current_date)
    union all select o.position_key, m.id from um_org_positions o join master_projects m on o.scope = 'all' or m.program_id = o.program_id where o.user_id = p_user and (o.end_date is null or o.end_date >= current_date) and (o.start_date is null or o.start_date <= current_date)),
  -- a level set by hand, or a role of the system: one answer for every project the person reaches
  hand as (select m.key, (select um_plain_level(l.level) from unnest(array['manage', 'approve', 'review', 'submit', 'entry', 'view']) with ordinality l(level, n)
        where (select bool_and(rasta_has_permission(p_user, m.key, q.action)) from rasta_permissions q where q.module_key = m.key and q.action = any (um_level_actions(l.level))) order by l.n limit 1) lv
      from rasta_modules m where m.is_active and m.key <> 'admin' and um_module_open_for(p_user, m.key) and (
        exists (select 1 from rasta_user_permission_overrides o join rasta_permissions q on q.id = o.permission_id where o.user_id = p_user and q.module_key = m.key and (o.expires_at is null or o.expires_at > now()))
        or exists (select 1 from rasta_user_roles ur join rasta_role_permissions rp on rp.role_id = ur.role_id join rasta_permissions q on q.id = rp.permission_id where ur.user_id = p_user and q.module_key = m.key and not exists (select 1 from um_side_roles s where s.role_id = ur.role_id)))),
  shut as (select a.module_key from rasta_user_module_access a where a.user_id = p_user and not a.has_access and a.updated_by is not null and (a.expires_at is null or a.expires_at > now())),
  want as (
    select a.module_key as module, h.pid as project_id, (array_agg(um_plain_level(a.level) order by um_level_rank(a.level) desc))[1] lv
      from held h join um_position_access a on a.position_key = h.k where a.level <> 'none' group by 1, 2),
  global_ as (select unnest(array['missions', 'office', 'estimator', 'competency', 'reporting', 'executive']) module),
  c as (
    select coalesce(t.module, w.module) module, coalesce(t.project_id, w.project_id) project_id, coalesce(t.lv, 'none') real_, w.lv want_
      from t full join (select * from want where module not in (select module from global_)) w on w.module = t.module and w.project_id = t.project_id
     where coalesce(t.module, w.module) not in (select module from global_)
    union all
    select g.module, null, coalesce(t.lv, 'none'), (select (array_agg(w.lv order by um_level_rank(w.lv) desc))[1] from want w where w.module = g.module) from global_ g left join t on t.module = g.module),
  f as (
    select c.module, c.project_id, c.real_, case when c.module in (select module_key from shut) then 'none' else coalesce((select h.lv from hand h where h.key = c.module), c.want_, 'none') end want_ from c join rasta_modules m on m.key = c.module and m.is_active),
  k as (
    select f.*, f.real_ = f.want_ or f.module = 'office' or (f.real_ = 'own' and f.want_ in ('view', 'entry') and f.module in ('missions', 'supervision', 'estimator'))
        -- these know only «read» and «write»: who may write there does everything the table means by a higher level
        or (f.real_ = 'entry' and f.want_ in ('approve', 'manage') and f.module in ('pssr', 'testing', 'stationpiping', 'stakeholders', 'pipelinedigitaltwin')) ok,
      coalesce(nullif(mp.short_name, ''), nullif(mp.official_name, ''), nullif(mp.project_code, '')) name
      from f left join master_projects mp on mp.id = f.project_id where f.real_ <> 'none' or f.want_ <> 'none')
  select jsonb_build_object('admin', false, 'at', now(), 'modules', coalesce(jsonb_agg(x.j order by x.module), '[]'::jsonb)) into r from (
    select k.module, jsonb_build_object('key', k.module, 'ok', bool_and(k.ok),
      'real', (array_agg(k.real_ order by array_position(array['manage', 'approve', 'entry', 'view', 'own', 'none'], k.real_)))[1],
      'table', (array_agg(k.want_ order by array_position(array['manage', 'approve', 'entry', 'view', 'own', 'none'], k.want_)))[1],
      'items', jsonb_agg(jsonb_build_object('project', k.project_id, 'name', k.name, 'real', k.real_, 'table', k.want_, 'ok', k.ok) order by k.ok, k.name)) j from k group by k.module) x;
  return r;
end $f$;
/* many people in one call: the first person warms the plans, the rest take a third of the time. It stops after two and a half seconds, well inside the
   time limit of a request; the page asks again for those left */
create or replace function um_access_truth_many(p_users uuid[]) returns jsonb language plpgsql volatile security definer set search_path to 'public' as $f$
declare u uuid; r jsonb := '{}'; t0 timestamptz := clock_timestamp();
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  foreach u in array coalesce(p_users, '{}') loop
    r := r || jsonb_build_object(u::text, um_access_truth(u));
    exit when clock_timestamp() - t0 > interval '2.5 seconds';
  end loop;
  return r;
end $f$;
revoke all on function um_access_truth_many(uuid[]) from public, anon, authenticated;
grant execute on function um_access_truth_many(uuid[]) to authenticated;
revoke all on function um_truth_rows(uuid), um_access_truth(uuid), um_real_level(boolean, boolean, boolean, boolean, boolean), um_plain_level(text) from public, anon, authenticated;
grant execute on function um_access_truth(uuid) to authenticated;

/* the nightly comparison of the page with the database itself */
create table if not exists um_access_checks (user_id uuid not null references profiles(id) on delete cascade, module text not null, kind text not null check (kind in ('unseen', 'refused')), at timestamptz not null default now(), primary key (user_id, module));
create table if not exists um_access_runs (id bigint generated always as identity primary key, at timestamptz not null default now(), users int not null, compared int not null, diffs int not null, seconds numeric not null);
alter table um_access_checks enable row level security; alter table um_access_runs enable row level security;
revoke all on um_access_checks, um_access_runs from anon, authenticated;
do $r$ begin
  if not exists (select 1 from pg_policies where tablename = 'um_access_checks') then create policy um_access_checks_admin on um_access_checks for select to authenticated using ((select is_admin_user())); end if;
  if not exists (select 1 from pg_policies where tablename = 'um_access_runs') then create policy um_access_runs_admin on um_access_runs for select to authenticated using ((select is_admin_user())); end if;
end $r$;
grant select on um_access_checks, um_access_runs to authenticated;

/* not «security definer»: only the server's own timer may put on another person's rights. It reads and compares; it changes nobody's data.
   unseen: rows come out although the page says there is no access · refused: the page says there is access and there are rows, but none come out */
create or replace function um_access_probe(p_seconds int default 600) returns text language plpgsql security invoker set search_path to 'public' as $f$
declare u record; k record; t0 timestamptz := clock_timestamp(); n int := 0; c int := 0; d int := 0; tr jsonb; have uuid[]; seen uuid[]; said uuid[];
begin
  for u in select p.id from profiles p where not coalesce(p.is_admin, false) and coalesce(p.account_status, 'active') = 'active' order by (select max(x.at) from um_access_checks x where x.user_id = p.id) nulls first, p.id loop
    exit when clock_timestamp() - t0 > make_interval(secs => p_seconds);
    select coalesce(jsonb_agg(to_jsonb(x)), '[]') into tr from um_truth_rows(u.id) x;
    delete from um_access_checks where user_id = u.id;
    for k in select * from (values ('execution', 'ex_reports', 'project_id'), ('material', 'mtl_materials', 'master_project_id'), ('finance', 'fin_contracts', 'master_project_id'), ('landacq', 'la_parcels', 'master_project_id'), ('scheduling', 'sch_versions', 'project_id'),
        ('weldqc', 'wq_films', 'project_id'), ('statements', 'pst_statements', 'master_project_id'), ('pssr', 'pssr_systems', 'master_project_id'), ('testing', 'ht_sections', 'master_project_id'), ('stationpiping', 'sp_welds', 'master_project_id'), ('change', 'chg_change_requests', 'master_project_id'),
        ('stakeholders', 'sh_stakeholders', 'master_project_id'), ('engineering', 'ex_eng_docs', 'project_id'), ('pipelinedigitaltwin', 'pdt_assets', 'master_project_id'), ('supervision', 'sv_people', 'master_project_id'), ('routeplanner', 'rpl_projects', 'master_project_id'), ('delivery', 'ds_studies', 'project_id'),
        ('stagegate', 'sg_projects', 'master_project_id'), ('issues', 'im_issues', 'issues'), ('risk', 'rm_risks', 'risk')) v(m, t, c) loop
      declare q text := case when k.c in ('issues', 'risk') then format('select array_agg(distinct mp.id) from master_projects mp where exists (select 1 from %I r where r.project_id in (select um_module_projects(mp.id, %L)))', k.t, k.c)
        else format('select array_agg(distinct r.%I) from %I r where exists (select 1 from master_projects mp where mp.id = r.%I)', k.c, k.t, k.c) || case when k.m = 'stagegate' then ' and not coalesce(r.is_guide, false)' else '' end end;
        q2 text := case when k.c in ('issues', 'risk') then format('select array_agg(distinct r.project_id) from %I r', k.t) else format('select array_agg(distinct r.%I) from %I r', k.c, k.t) end;
      begin
        execute q into have;
        perform set_config('request.jwt.claims', json_build_object('sub', u.id, 'role', 'authenticated')::text, true); perform set_config('request.jwt.claim.sub', u.id::text, true);
        execute 'set local role authenticated';
        execute q2 into seen;
        execute 'reset role';
        if k.c in ('issues', 'risk') then select array_agg(distinct mp.id) into seen from master_projects mp where exists (select 1 from um_module_projects(mp.id, k.c) s(s) where s.s = any (seen)); end if;
        select array_agg((x ->> 'project_id')::uuid) into said from jsonb_array_elements(tr) x where x ->> 'module' = k.m;
        c := c + 1;
        if exists (select 1 from unnest(seen) s(id) where s.id = any (have) and not (s.id = any (coalesce(said, '{}')))) then insert into um_access_checks (user_id, module, kind) values (u.id, k.m, 'unseen'); d := d + 1;
        elsif exists (select 1 from unnest(said) s(id) where s.id = any (have) and not (s.id = any (coalesce(seen, '{}')))) then insert into um_access_checks (user_id, module, kind) values (u.id, k.m, 'refused'); d := d + 1; end if;
      end;
    end loop;
    n := n + 1;
  end loop;
  perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
  insert into um_access_runs (users, compared, diffs, seconds) values (n, c, d, round(extract(epoch from clock_timestamp() - t0)::numeric, 1));
  delete from um_access_runs where at < now() - interval '90 days';
  return format('%s users, %s compared, %s different', n, c, d);
end $f$;
revoke all on function um_access_probe(int) from public, anon, authenticated;
do $c$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'um-access-probe';
    perform cron.schedule('um-access-probe', '25 22 * * *', 'select public.um_access_probe(600)');
  end if;
end $c$;
-- the first comparison now, so that the page has an answer at once; a failure here must not stop the update
do $o$ begin perform um_access_probe(90); exception when others then raise notice 'um_access_probe: %', sqlerrm; end $o$;
notify pgrst, 'reload schema';
