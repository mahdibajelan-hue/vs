-- User management, phase 4: changing a person's position in one place.
--   um_set_position(user, project, position, apply)   one position per person per project (the team row); with
--                       apply, the module roles that position gives are written as source = 'team' (a role set by
--                       hand is never overwritten) and the person gets the access role of the position's side
--   um_remove_position(user, project)                  removes the team row and the roles it gave
--   um_link_person(person_key, user)                   a team / supervision row without an account gets the account
--   um_side_roles + um_sync_side_roles()               one access role per side (پیمانکار / مشاور / کارفرما) whose
--                       module rights come from um_sides.actions; sync rebuilds the rights and, when asked, gives
--                       every person the role of the sides they hold a position on
-- Admin only. Idempotent. Rollback: supabase/execution/rollback/usermgmt_001_rollback.sql (003 part).

alter table public.um_sides add column if not exists modules text[] not null default array['issues', 'risk', 'landacq', 'execution', 'material'];
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'um_sides' and policyname = 'um_sides_admin') then
    create policy um_sides_admin on public.um_sides for update to authenticated using (public.is_admin_user()) with check (public.is_admin_user());
  end if;
end $$;

create table if not exists public.um_side_roles (
  side text primary key references public.um_sides (key) on delete cascade,
  role_id uuid not null references public.rasta_roles (id) on delete cascade
);
alter table public.um_side_roles enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'um_side_roles' and policyname = 'um_side_roles_read') then
    create policy um_side_roles_read on public.um_side_roles for select to authenticated using (true);
  end if;
end $$;

-- the access role of each side (created once; its rights are rebuilt by um_sync_side_roles)
do $$
declare s record; rid uuid;
begin
  for s in select key, title, duty from public.um_sides loop
    if not exists (select 1 from public.um_side_roles where side = s.key) then
      select id into rid from public.rasta_roles where name = 'جایگاه ' || s.title limit 1;
      if rid is null then
        insert into public.rasta_roles (name, description, is_system)
          values ('جایگاه ' || s.title, 'قالب خودکار جایگاه ' || s.title || ' (' || s.duty || ')؛ از «نقش‌ها و قالب‌ها» تنظیم می‌شود', true)
          returning id into rid;
      end if;
      insert into public.um_side_roles (side, role_id) values (s.key, rid);
    end if;
  end loop;
end $$;

-- rebuild the rights of the three side roles; with p_assign, also give / take the role from people by their positions
create or replace function public.um_sync_side_roles(p_assign boolean default false, p_user uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare added int := 0; removed int := 0;
begin
  if not public.is_admin_user() then raise exception 'admin_only'; end if;
  delete from rasta_role_permissions rp using um_side_roles sr where rp.role_id = sr.role_id;
  insert into rasta_role_permissions (role_id, permission_id)
    select sr.role_id, p.id from um_side_roles sr join um_sides s on s.key = sr.side
      join rasta_permissions p on p.module_key = any (s.modules) and p.action = any (s.actions)
    on conflict do nothing;
  if p_assign then
    with want as (
      select distinct t.user_id, sr.role_id from master_project_team t join um_side_roles sr on sr.side = t.side
        where t.user_id is not null and (p_user is null or t.user_id = p_user)
    ), ins as (
      insert into rasta_user_roles (user_id, role_id, created_by) select w.user_id, w.role_id, auth.uid() from want w
        on conflict do nothing returning 1
    ) select count(*) into added from ins;
    with del as (
      delete from rasta_user_roles ur using um_side_roles sr
        where ur.role_id = sr.role_id and (p_user is null or ur.user_id = p_user)
          and not exists (select 1 from master_project_team t where t.user_id = ur.user_id and t.side = sr.side)
        returning 1
    ) select count(*) into removed from del;
    insert into um_audit (actor, target_user, action, detail)
      values (auth.uid(), p_user, 'side_roles_sync', jsonb_build_object('added', added, 'removed', removed));
  end if;
  return jsonb_build_object('added', added, 'removed', removed);
end $$;

-- the source projects of a master project in the modules that have their own project table
create or replace function public.um_module_projects(p_project uuid, p_module text)
returns setof uuid language sql stable security definer set search_path = public as $$
  select ip.id from im_projects ip where p_module = 'issues' and (ip.master_ref_id = p_project
    or exists (select 1 from rasta_project_mappings m where m.source_module = 'issues' and m.source_project_id = ip.id and m.master_project_id = p_project and m.status = 'confirmed'))
  union
  select rp.id from rm_projects rp where p_module = 'risk' and (rp.master_ref_id = p_project
    or exists (select 1 from rasta_project_mappings m where m.source_module = 'risk' and m.source_project_id = rp.id and m.master_project_id = p_project and m.status = 'confirmed'))
$$;

-- write (or clear, when p_role is null) the team-given role of one module; a hand-set role is left alone
create or replace function public.um_apply_module_role(p_user uuid, p_project uuid, p_module text, p_role text)
returns text language plpgsql security definer set search_path = public as $$
declare src uuid; n int := 0;
begin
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
  return 'ok';
end $$;
revoke all on function public.um_apply_module_role(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.um_module_projects(uuid, text) from public, anon, authenticated;

create or replace function public.um_set_position(p_user uuid, p_project uuid, p_position text, p_apply boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_pos um_positions;
  v_prof profiles;
  v_row uuid;
  v_old text;
  m text;
  res jsonb := '{}'::jsonb;
begin
  if not public.is_admin_user() then raise exception 'admin_only'; end if;
  select * into v_pos from um_positions where key = p_position and active;
  if not found then raise exception 'unknown_position'; end if;
  select * into v_prof from profiles where id = p_user;
  if not found then raise exception 'unknown_user'; end if;
  if not exists (select 1 from master_projects where id = p_project) then raise exception 'unknown_project'; end if;

  -- one position per person per project: the oldest team row is kept, any duplicate is removed
  select id, position_key into v_row, v_old from master_project_team where project_id = p_project and user_id = p_user order by created_at limit 1;
  if v_row is null then
    insert into master_project_team (project_id, user_id, person_name, position_key, position_title, side, phone, email)
      values (p_project, p_user, v_prof.full_name, v_pos.key, v_pos.title, v_pos.side, v_prof.phone, v_prof.email) returning id into v_row;
  else
    update master_project_team set position_key = v_pos.key, position_title = v_pos.title, side = v_pos.side where id = v_row;
    delete from master_project_team where project_id = p_project and user_id = p_user and id <> v_row;
  end if;

  if p_apply then
    foreach m in array array['issues', 'risk', 'landacq', 'execution', 'materials'] loop
      res := res || jsonb_build_object(m, public.um_apply_module_role(p_user, p_project, m,
        (select module_role from um_position_module_roles where position_key = v_pos.key and module = m)));
    end loop;
    perform public.um_sync_side_roles(true, p_user);
  end if;

  insert into um_audit (actor, target_user, project_id, action, detail)
    values (auth.uid(), p_user, p_project, 'position_set', jsonb_build_object('from', v_old, 'to', v_pos.key, 'applied', p_apply, 'modules', res));
  return jsonb_build_object('ok', true, 'team_row', v_row, 'modules', res);
end $$;

create or replace function public.um_remove_position(p_user uuid, p_project uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_old text; m text;
begin
  if not public.is_admin_user() then raise exception 'admin_only'; end if;
  select position_key into v_old from master_project_team where project_id = p_project and user_id = p_user limit 1;
  delete from master_project_team where project_id = p_project and user_id = p_user;
  foreach m in array array['issues', 'risk', 'landacq', 'execution', 'materials'] loop
    perform public.um_apply_module_role(p_user, p_project, m, null);
  end loop;
  perform public.um_sync_side_roles(true, p_user);
  insert into um_audit (actor, target_user, project_id, action, detail)
    values (auth.uid(), p_user, p_project, 'position_removed', jsonb_build_object('from', v_old));
  return jsonb_build_object('ok', true);
end $$;

-- a person known only from the project team or the supervision staff gets the account just made for them
create or replace function public.um_link_person(p_person_key text, p_user uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_kind text := split_part(p_person_key, ':', 1); v_id uuid := nullif(split_part(p_person_key, ':', 2), '')::uuid; v_project uuid; v_pos text;
begin
  if not public.is_admin_user() then raise exception 'admin_only'; end if;
  if not exists (select 1 from profiles where id = p_user) then raise exception 'unknown_user'; end if;
  if v_kind = 'team' then
    update master_project_team set user_id = p_user where id = v_id and user_id is null returning project_id, position_key into v_project, v_pos;
  elsif v_kind = 'sv' then
    update sv_people set user_id = p_user where id = v_id and user_id is null returning master_project_id into v_project;
  else raise exception 'unknown_person';
  end if;
  if v_project is null then raise exception 'already_linked'; end if;
  insert into um_audit (actor, target_user, project_id, action, detail)
    values (auth.uid(), p_user, v_project, 'person_linked', jsonb_build_object('person', p_person_key));
  return jsonb_build_object('ok', true, 'project_id', v_project, 'position', v_pos);
end $$;

revoke all on function public.um_sync_side_roles(boolean, uuid) from public, anon;
revoke all on function public.um_set_position(uuid, uuid, text, boolean) from public, anon;
revoke all on function public.um_remove_position(uuid, uuid) from public, anon;
revoke all on function public.um_link_person(text, uuid) from public, anon;
grant execute on function public.um_sync_side_roles(boolean, uuid) to authenticated;
grant execute on function public.um_set_position(uuid, uuid, text, boolean) to authenticated;
grant execute on function public.um_remove_position(uuid, uuid) to authenticated;
grant execute on function public.um_link_person(text, uuid) to authenticated;

-- the side roles get their rights now; giving them to people is a separate, deliberate step in «نقش‌ها و قالب‌ها»
do $$
begin
  delete from public.rasta_role_permissions rp using public.um_side_roles sr where rp.role_id = sr.role_id;
  insert into public.rasta_role_permissions (role_id, permission_id)
    select sr.role_id, p.id from public.um_side_roles sr join public.um_sides s on s.key = sr.side
      join public.rasta_permissions p on p.module_key = any (s.modules) and p.action = any (s.actions)
    on conflict do nothing;
end $$;
