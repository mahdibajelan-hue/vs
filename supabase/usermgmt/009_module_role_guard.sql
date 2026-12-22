-- User management: one place for roles that come from positions (merging the module role pages into the person file).
--
-- Each module still has its own roles page (risk settings, execution settings, materials settings, land acquisition
-- roles card). Since 006/007 those tables also hold rows that follow the person's position (source = 'team').
-- Without a guard, an edit on a module page changed a 'team' row that the next position change silently overwrote.
--
--   um_apply_module_role marks its own writes (um.applying = on) so only the position sync passes untouched.
--   um_module_role_guard on the five tables:
--     - a person changing the role (or the active flag) of a 'team' row turns it into a hand-given role
--       (source = 'manual'), so it is kept and shows up as an exception in the person file;
--     - a person deleting a 'team' row is refused with 'team_role_from_position': the role goes away when the position
--       in the project team changes. Cascades (deleting a project) and server scripts without a user still pass.
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/usermgmt_009_rollback.sql

create or replace function public.um_apply_module_role(p_user uuid, p_project uuid, p_module text, p_role text)
returns text language plpgsql security definer set search_path = public as $$
declare src uuid; n int := 0; prev text := current_setting('um.applying', true);
begin
  perform set_config('um.applying', 'on', true);
  if p_module in ('issues', 'risk') then
    for src in select public.um_module_projects(p_project, p_module) loop
      n := n + 1;
      if p_module = 'issues' then
        if p_role is null then delete from im_project_members where project_id = src and user_id = p_user and source = 'team';
        else insert into im_project_members (project_id, user_id, role, source) values (src, p_user, p_role, 'team')
          on conflict (project_id, user_id) do update set role = excluded.role where im_project_members.source = 'team'; end if;
      else
        if p_role is null then delete from rm_project_members where project_id = src and user_id = p_user and source = 'team';
        else insert into rm_project_members (project_id, user_id, role, source) values (src, p_user, p_role, 'team')
          on conflict (project_id, user_id) do update set role = excluded.role where rm_project_members.source = 'team'; end if;
      end if;
    end loop;
    perform set_config('um.applying', coalesce(prev, ''), true);
    return case when n = 0 and p_role is not null then 'no_module_project' else 'ok' end;
  elsif p_module = 'landacq' then
    if p_role is null then delete from la_roles where master_project_id = p_project and user_id = p_user and source = 'team';
    else insert into la_roles (master_project_id, user_id, role, source) values (p_project, p_user, p_role, 'team')
      on conflict (master_project_id, user_id) do update set role = excluded.role where la_roles.source = 'team'; end if;
  elsif p_module = 'execution' then
    delete from ex_project_roles where project_id = p_project and user_id = p_user and source = 'team' and role is distinct from p_role;
    if p_role is not null then insert into ex_project_roles (project_id, user_id, role, source, active, created_by) values (p_project, p_user, p_role, 'team', true, auth.uid())
      on conflict (project_id, user_id, role) do nothing; end if;
  elsif p_module = 'materials' then
    delete from mtl_project_roles where project_id = p_project and user_id = p_user and source = 'team' and role is distinct from p_role;
    if p_role is not null then insert into mtl_project_roles (project_id, user_id, role, source, active, created_by) values (p_project, p_user, p_role, 'team', true, auth.uid())
      on conflict (project_id, user_id, role) do nothing; end if;
  end if;
  perform set_config('um.applying', coalesce(prev, ''), true);
  return 'ok';
end $$;
revoke all on function public.um_apply_module_role(uuid, uuid, text, text) from public, anon, authenticated;

create or replace function public.um_module_role_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare o jsonb := to_jsonb(old); n jsonb;
begin
  if coalesce(current_setting('um.applying', true), '') = 'on' or o ->> 'source' is distinct from 'team' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 or auth.uid() is null then return old; end if;
    raise exception 'team_role_from_position' using errcode = '42501',
      hint = 'این نقش از سمت فرد در تیم پروژه می‌آید؛ برای برداشتن آن، سمت را در پروندهٔ فرد تغییر دهید.';
  end if;
  n := to_jsonb(new);
  if (n -> 'role') is distinct from (o -> 'role') or (n -> 'active') is distinct from (o -> 'active') then
    new.source := 'manual';
  end if;
  return new;
end $$;
revoke all on function public.um_module_role_guard() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['im_project_members', 'rm_project_members', 'la_roles', 'ex_project_roles', 'mtl_project_roles'] loop
    execute format('drop trigger if exists um_module_role_guard on public.%I', t);
    execute format('create trigger um_module_role_guard before update or delete on public.%I for each row execute function public.um_module_role_guard()', t);
  end loop;
end $$;
