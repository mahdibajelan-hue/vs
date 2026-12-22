-- User management, phase 1 (docs/usermgmt/TECH_AUDIT.md findings 1 and 5). Idempotent; no begin/commit.
-- Rollback: supabase/execution/rollback/usermgmt_005_rollback.sql
--
--   1. A module the system admin closes for a person is closed in the database too, not only hidden in the app.
--      Only a deliberate closure counts: rasta_user_module_access rows written by an admin are stamped (updated_by);
--      the rows every new account gets automatically ("closed until opened") keep updated_by empty and are not
--      enforced, because people reach modules through their positions without those switches being opened.
--      The gate is one RESTRICTIVE policy per module table, added on top of each module's own rules.
--   2. app_can(module, action, project): one question for «may I?» — the deliberate closure first, the admin, then
--      the module's own rule (its function), else the permission matrix. The app and new code ask this one.

-- ── 1a. deliberate closures are stamped
create or replace function public.rasta_module_access_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- rows written by another trigger (a new account's defaults) are not decisions of anyone
  if pg_trigger_depth() > 1 or auth.uid() is null then return new; end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_rasta_module_access_stamp on public.rasta_user_module_access;
create trigger trg_rasta_module_access_stamp before insert or update on public.rasta_user_module_access
  for each row execute function public.rasta_module_access_stamp();

-- is this module open to me? (closed only by a deliberate decision of the admin)
create or replace function public.app_module_open(p_module text) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is null or is_admin_user() or not exists (
    select 1 from rasta_user_module_access a
     where a.user_id = auth.uid() and a.module_key = p_module and a.has_access = false and a.updated_by is not null)
$$;
grant execute on function public.app_module_open(text) to authenticated, service_role;
revoke execute on function public.app_module_open(text) from public, anon;

-- ── 1b. the gate on every table of a module (shared tables everyone uses are left out on purpose)
do $$
declare r record; m text; pol text := 'app_module_gate';
  map jsonb := '{"ex":"execution","mtl":"material","comp":"competency","ms":"missions","im":"issues","plc":"lifecycle","sg":"stagegate",
                 "fin":"finance","sch":"scheduling","rm":"risk","sv":"supervision","wq":"weldqc","personality":"personality",
                 "rpl":"routeplanner","la":"landacq","pssr":"pssr","sp":"stationpiping","ht":"testing","ct":"testing","rp":"reporting",
                 "pdt":"pipelinedigitaltwin","pst":"statements","est":"estimator","sh":"stakeholders","chg":"change","cm":"change","tm":"taskissue"}';
  skip text[] := array[
    -- Bale / Neda linking and notifications used by everyone
    'ms_bale_codes', 'ms_bale_event_sent', 'ms_bale_inbox', 'ms_bale_links', 'ms_bale_sent', 'ms_bot_settings',
    'im_bale_codes', 'im_bale_links_legacy', 'im_notif_prefs', 'im_notif_state', 'im_notif_outbox', 'im_notif_rules',
    -- a person's own check-in, meals and device (supervision's self service)
    'sv_self_punches', 'sv_devices', 'sv_passkey_challenges', 'sv_punch_tokens', 'sv_clock_events', 'sv_people', 'sv_menu', 'sv_meal_ratings', 'sv_guest_meals',
    -- module catalogs that other modules read
    'comp_module_admins', 'personality_module_admins', 'ms_carrier_logos'];
begin
  for r in
    select c.relname, split_part(c.relname, '_', 1) pfx from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  loop
    m := map ->> r.pfx;
    if m is null or r.relname = any (skip) then continue; end if;
    execute format('drop policy if exists %I on public.%I', pol, r.relname);
    execute format('create policy %I on public.%I as restrictive for all to authenticated using ((select public.app_module_open(%L))) with check ((select public.app_module_open(%L)))',
                   pol, r.relname, m, m);
  end loop;
end $$;

-- ── 2. one question: may I do this in this module (on this project)?
-- p_action: view | create | edit | delete | approve | configure (as in the permission matrix); p_project: the master project
create or replace function public.app_can(p_module text, p_action text, p_project uuid default null) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v boolean;
begin
  if auth.uid() is null then return false; end if;
  if not app_module_open(p_module) then return false; end if;
  if is_admin_user() then return true; end if;
  if p_project is not null then
    v := case p_module
      when 'execution' then case p_action when 'view' then ex_can_view(p_project) when 'configure' then ex_can_configure(p_project) else ex_allows(p_project, p_action) end
      when 'material' then case p_action when 'view' then mtl_is_member(p_project) or mtl_allows(p_project, 'view') else mtl_allows(p_project, p_action) end
      when 'landacq' then case p_action when 'view' then la_can_view(p_project) when 'delete' then la_can_delete(p_project) else la_can_edit(p_project) end
      when 'supervision' then case p_action when 'view' then sv_can_read(p_project) when 'configure' then sv_can_manage(p_project) else sv_can_write(p_project) end
      when 'statements' then case p_action when 'view' then pst_can_view(p_project) when 'approve' then pst_can_approve(p_project) else pst_can_write(p_project) end
      when 'routeplanner' then rpl_can(p_project, p_action)
      when 'finance' then case p_action when 'view' then rasta_has_permission(auth.uid(), 'finance', 'view') else fin_can_write(p_project) end
      when 'issues' then exists (select 1 from um_module_projects(p_project, 'issues') s
                                  where case p_action when 'view' then im_is_project_member(s) else im_can_manage(s) end)
      when 'risk' then exists (select 1 from um_module_projects(p_project, 'risk') s
                                where case p_action when 'view' then rm_can_view(s) when 'configure' then rm_can_manage(s) else rm_can_edit(s) end)
      else null end;
    if v is not null then return v; end if;
  end if;
  return rasta_has_permission(auth.uid(), p_module, p_action);
end $$;
grant execute on function public.app_can(text, text, uuid) to authenticated, service_role;
revoke execute on function public.app_can(text, text, uuid) from public, anon;
