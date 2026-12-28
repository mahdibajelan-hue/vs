-- Supervision 018 — who sees everybody's attendance, and who only his own.
-- Until now any account with a permission of this module that was not one of the project's supervisors saw the whole module:
-- a legal expert given «view» so that he could record his own hours saw everyone's. From now on
--   * «view» / «export» alone, without a position that the access table opens the module for, shows only the person's own attendance;
--   * the system admin can decide per person and project: only his own, or everybody's (sv_access), and can add a person who is not
--     in the supervision team (legal, HSE, …) to the attendance list, so that he records his own hours.
-- Admins, the head of supervision, the project's manager and executive and those who approve stay as they were, unless the admin chose «own».
-- Idempotent; no begin/commit. Undo: supabase/supervision/rollback/018_who_sees_all.sql
create table if not exists sv_access (
  master_project_id uuid not null references master_projects(id) on delete cascade, user_id uuid not null references profiles(id) on delete cascade,
  scope text not null check (scope in ('own', 'all')), set_by uuid default auth.uid(), set_at timestamptz not null default now(), primary key (master_project_id, user_id));
alter table sv_access enable row level security;
revoke all on sv_access from anon, authenticated;

create or replace function sv_can_manage(p_project uuid) returns boolean language plpgsql stable security definer set search_path to 'public' as $f$
declare me uuid := auth.uid(); k text := 'svc.m' || replace(p_project::text, '-', '') || replace(coalesce(auth.uid()::text, 'x'), '-', ''); v text := current_setting(k, true); r boolean; c text;
begin
  if v <> '' then return v = 't'; end if;
  if me is null then r := false;
  elsif is_admin_user() then r := true;
  else
    select scope into c from sv_access where master_project_id = p_project and user_id = me;
    r := coalesce(c, '') <> 'own' and rasta_user_can_access_master_project(p_project) and (
         exists (select 1 from sv_people where master_project_id = p_project and user_id = me and is_head and active)
      or exists (select 1 from master_project_team where project_id = p_project and user_id = me and position_key in ('project_manager', 'executive', 'supervision_head'))
      or rasta_has_permission(me, 'supervision', 'approve')
      or rasta_has_permission(me, 'supervision', 'configure')
      or (coalesce(c, '') = 'all' and rasta_has_permission(me, 'supervision', 'view'))
      or (not exists (select 1 from sv_people where master_project_id = p_project and user_id = me and active)
          and (rasta_has_permission(me, 'supervision', 'edit') or rasta_has_permission(me, 'supervision', 'create')
               or rasta_has_permission(me, 'supervision', 'submit') or rasta_has_permission(me, 'supervision', 'review')
               or (rasta_has_permission(me, 'supervision', 'view') and um_position_level(me, 'supervision') <> 'none'))));
  end if;
  perform set_config(k, case when r then 't' else 'f' end, true);
  return r;
end $f$;

/* for the admin: everyone whom the module is open to, what they see now and why */
create or replace function sv_access_list(p_project uuid) returns table (user_id uuid, full_name text, title text, sees_all boolean, reason text, choice text, is_person boolean)
language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query
  with u as (
    select p.id, coalesce(nullif(p.full_name, ''), '—') fname, coalesce(p.position_title, '') ptitle, a.scope c,
      exists (select 1 from sv_people s where s.master_project_id = p_project and s.user_id = p.id and s.active) person,
      exists (select 1 from sv_people s where s.master_project_id = p_project and s.user_id = p.id and s.active and s.is_head) head,
      exists (select 1 from master_project_team t where t.project_id = p_project and t.user_id = p.id and t.position_key in ('project_manager', 'executive', 'supervision_head')) lead,
      rasta_has_permission(p.id, 'supervision', 'approve') or rasta_has_permission(p.id, 'supervision', 'configure') appr,
      rasta_has_permission(p.id, 'supervision', 'edit') or rasta_has_permission(p.id, 'supervision', 'create') or rasta_has_permission(p.id, 'supervision', 'submit') or rasta_has_permission(p.id, 'supervision', 'review') works,
      rasta_has_permission(p.id, 'supervision', 'view') sees
    from profiles p left join sv_access a on a.master_project_id = p_project and a.user_id = p.id
    where not coalesce(p.is_admin, false) and coalesce(p.account_status, 'active') = 'active'
  ), w as (
    select u.*, case when u.c = 'own' then null when u.head then 'سرپرست نظارت' when u.lead then 'مدیر یا مجری پروژه' when u.appr then 'مجوز تأیید یا تنظیم ماژول' when u.c = 'all' and u.sees then 'به انتخاب مدیر سامانه'
      when not u.person and u.works then 'مجوز ثبت یا بررسی ماژول' when not u.person and u.sees and um_position_level(u.id, 'supervision') <> 'none' then 'سمت او در پروژه' end why
    from u where u.person or u.lead or u.appr or u.works or u.sees or u.c is not null
  )
  select w.id, w.fname, w.ptitle, w.why is not null, coalesce(w.why, ''), w.c, w.person from w order by (w.why is null), w.fname;
end $f$;

/* the admin's choice: 'own', 'all' or null (the rule decides); p_person: he also records his own hours in this project */
create or replace function sv_access_set(p_project uuid, p_user uuid, p_scope text, p_person boolean default false) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_scope is null then delete from sv_access where master_project_id = p_project and user_id = p_user;
  else insert into sv_access (master_project_id, user_id, scope) values (p_project, p_user, p_scope)
    on conflict (master_project_id, user_id) do update set scope = excluded.scope, set_by = auth.uid(), set_at = now(); end if;
  if p_person and not exists (select 1 from sv_people where master_project_id = p_project and user_id = p_user and active) then
    update sv_people set active = true where id = (select id from sv_people where master_project_id = p_project and user_id = p_user order by created_at desc limit 1);
    if not found then
      insert into sv_people (master_project_id, full_name, role_title, user_id) select p_project, coalesce(nullif(full_name, ''), 'بدون نام'), coalesce(position_title, ''), id from profiles where id = p_user;
    end if;
  end if;
end $f$;
do $g$ declare f text; begin
  foreach f in array array['sv_can_manage(uuid)', 'sv_access_list(uuid)', 'sv_access_set(uuid, uuid, text, boolean)'] loop
    execute 'revoke all on function ' || f || ' from public, anon'; execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $g$;
notify pgrst, 'reload schema';
