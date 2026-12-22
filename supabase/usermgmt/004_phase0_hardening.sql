-- User management, phase 0 (docs/usermgmt/TECH_AUDIT.md findings 2, 3, 4). Idempotent; no begin/commit.
-- Rollback: supabase/execution/rollback/usermgmt_004_rollback.sql
--
--   1. Security-definer functions are no longer callable by a signed-out caller, except the ones a signed-out page
--      needs (the public verification page, a candidate's token pages, password reset) and the ones RLS policies call.
--   2. Phone numbers, status notes and verification times of other people are no longer readable: profiles keeps
--      table-wide read only for the harmless columns; one's own full row and the admin's list come from functions.
--   3. Module roles that differ from what the person's position gives: listed with what the position gives, and put
--      back in line with one call (the hand-set role is replaced by the position's).

-- ── 1. signed-out callers
do $$
declare f record; keep text[] := array[
  -- public pages: verification of a document, candidate links (by token), password reset
  'esg_verify', 'esg_check_file', 'sec_reset_channels',
  'comp_mcq_candidate_answer_v2', 'comp_mcq_candidate_get', 'comp_mcq_candidate_log', 'comp_mcq_candidate_start', 'comp_mcq_candidate_submit',
  'comp_public_competency_scores_get', 'comp_public_results_get',
  'comp_self_service_add_document', 'comp_self_service_get', 'comp_self_service_link_state', 'comp_self_service_list_attachments',
  'comp_self_service_remove_document', 'comp_self_service_set_photo', 'comp_self_service_submit',
  'personality_candidate_finalize', 'personality_candidate_get', 'personality_candidate_get_responses', 'personality_candidate_start',
  'personality_candidate_submit_response', 'personality_question_public'];
begin
  for f in
    select p.oid, p.proname, pg_get_function_identity_arguments(p.oid) args
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef and p.prokind = 'f' and has_function_privilege('anon', p.oid, 'execute')
       and not (p.proname = any (keep))
       -- a function an RLS policy calls stays callable (a signed-out request then gets no rows instead of an error),
       -- except the one that takes any user's id
       and (p.proname = 'rasta_has_permission' or not exists (select 1 from pg_policies pl where coalesce(pl.qual, '') ~ ('\m' || p.proname || '\(') or coalesce(pl.with_check, '') ~ ('\m' || p.proname || '\(')))
  loop
    execute format('grant execute on function public.%I(%s) to authenticated, service_role', f.proname, f.args);
    execute format('revoke execute on function public.%I(%s) from public, anon', f.proname, f.args);
  end loop;
end $$;

-- ── 2. profiles: the harmless columns for everyone signed in; the rest through the functions below
revoke select on public.profiles from anon, authenticated;
grant select (id, full_name, email, created_at, avatar_url, position_title, is_admin, profile_completed, organization, user_type,
              account_status, status_changed_at, deleted_at) on public.profiles to authenticated;

-- one's own full row (the app's session, the profile form)
create or replace function public.my_profile() returns setof public.profiles
language sql stable security definer set search_path = public as $$
  select * from profiles where id = auth.uid()
$$;
revoke all on function public.my_profile() from public, anon;
grant execute on function public.my_profile() to authenticated;

-- every full row, for the user-management pages of the system admin
create or replace function public.uc_profiles_full() returns setof public.profiles
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  return query select * from profiles order by created_at desc;
end $$;
revoke all on function public.uc_profiles_full() from public, anon;
grant execute on function public.uc_profiles_full() to authenticated;

-- ── 3. module roles that do not match the position
create or replace function public.um_role_drift()
returns table (user_id uuid, person text, project_id uuid, project text, module text, role text, expected text, source text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  return query
  with im_master as (
    select ip.id as src, coalesce(m.master_project_id, ip.master_ref_id) as master
      from im_projects ip left join rasta_project_mappings m on m.source_module = 'issues' and m.source_project_id = ip.id and m.status = 'confirmed'
  ), rm_master as (
    select rp.id as src, coalesce(m.master_project_id, rp.master_ref_id) as master
      from rm_projects rp left join rasta_project_mappings m on m.source_module = 'risk' and m.source_project_id = rp.id and m.status = 'confirmed'
  ), module_roles as (
    select 'issues'::text as module, im.master, x.user_id, x.role, x.source from im_project_members x join im_master im on im.src = x.project_id
    union all select 'risk', rm.master, x.user_id, x.role, x.source from rm_project_members x join rm_master rm on rm.src = x.project_id
    union all select 'landacq', x.master_project_id, x.user_id, x.role, x.source from la_roles x
    union all select 'execution', x.project_id, x.user_id, x.role, x.source from ex_project_roles x where x.active
    union all select 'materials', x.project_id, x.user_id, x.role, x.source from mtl_project_roles x where x.active
  )
  select distinct r.user_id, coalesce(nullif(p.full_name, ''), p.email), r.master, mp.official_name, r.module, r.role, pm.module_role, r.source::text
    from module_roles r
    join master_project_team t on t.user_id = r.user_id and t.project_id = r.master
    join um_position_module_roles pm on pm.position_key = t.position_key and pm.module = r.module
    join profiles p on p.id = r.user_id
    left join master_projects mp on mp.id = r.master
   where pm.module_role <> r.role
   order by 2, 4, 5;
end $$;
revoke all on function public.um_role_drift() from public, anon;
grant execute on function public.um_role_drift() to authenticated;

-- put one person's role in one module of one project back to what his position gives (the hand-set role goes)
create or replace function public.um_fix_role_drift(p_user uuid, p_project uuid, p_module text)
returns text language plpgsql security definer set search_path = public as $$
declare v_role text; v_old text;
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  select pm.module_role into v_role from master_project_team t join um_position_module_roles pm on pm.position_key = t.position_key and pm.module = p_module
   where t.user_id = p_user and t.project_id = p_project limit 1;
  if v_role is null then raise exception 'سمت این فرد در این پروژه برای این ماژول نقشی تعیین نمی‌کند'; end if;
  if p_module = 'issues' then
    select string_agg(role, ',') into v_old from im_project_members where user_id = p_user and project_id in (select um_module_projects(p_project, 'issues'));
    delete from im_project_members where user_id = p_user and project_id in (select um_module_projects(p_project, 'issues')) and source is distinct from 'team';
  elsif p_module = 'risk' then
    select string_agg(role, ',') into v_old from rm_project_members where user_id = p_user and project_id in (select um_module_projects(p_project, 'risk'));
    delete from rm_project_members where user_id = p_user and project_id in (select um_module_projects(p_project, 'risk')) and source is distinct from 'team';
  elsif p_module = 'landacq' then
    select string_agg(role, ',') into v_old from la_roles where user_id = p_user and master_project_id = p_project;
    delete from la_roles where user_id = p_user and master_project_id = p_project and source is distinct from 'team';
  elsif p_module = 'execution' then
    select string_agg(role, ',') into v_old from ex_project_roles where user_id = p_user and project_id = p_project and active;
    delete from ex_project_roles where user_id = p_user and project_id = p_project and source is distinct from 'team' and role <> v_role;
  elsif p_module = 'materials' then
    select string_agg(role, ',') into v_old from mtl_project_roles where user_id = p_user and project_id = p_project and active;
    delete from mtl_project_roles where user_id = p_user and project_id = p_project and source is distinct from 'team' and role <> v_role;
  else raise exception 'unknown_module';
  end if;
  perform um_apply_module_role(p_user, p_project, p_module, v_role);
  insert into um_audit (actor, target_user, project_id, action, detail)
    values (auth.uid(), p_user, p_project, 'role_aligned', jsonb_build_object('module', p_module, 'from', v_old, 'to', v_role));
  return v_role;
end $$;
revoke all on function public.um_fix_role_drift(uuid, uuid, text) from public, anon;
grant execute on function public.um_fix_role_drift(uuid, uuid, text) to authenticated;
