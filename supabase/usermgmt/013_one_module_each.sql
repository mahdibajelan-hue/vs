-- One name per module in every list (people file, access matrix, search).
--
--   «مدیریت مسائل» (issues) and «مدیریت موانع و اقدامات» (taskissue) open the same program on the same data (im_*).
--   They become one: the key 'issues' keeps the data and the rights and takes the name «مدیریت موانع و اقدامات»;
--   'taskissue' leaves the catalogue. Rights and deliberate closures given on 'taskissue' move to 'issues' first, so
--   nobody gains or loses access. (The app opens 'taskissue' from the project radar; it follows 'issues' access.)
--
--   «چرخه عمر و برج کنترل پروژه» (lifecycle) and «چرخه عمر Stage-Gate» (stagegate): the project radar already opens only
--   Stage-Gate, the lifecycle of record. The separate lifecycle entry leaves the lists while it holds no project data;
--   on a server where it does, it stays until that data is moved. Stage-Gate is named «چرخه عمر پروژه (Stage-Gate)».
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/usermgmt_013_rollback.sql

-- issues + taskissue -------------------------------------------------------------------------------------------------
insert into public.rasta_role_permissions (role_id, permission_id)
select rp.role_id, pi.id
  from public.rasta_role_permissions rp
  join public.rasta_permissions pt on pt.id = rp.permission_id and pt.module_key = 'taskissue'
  join public.rasta_permissions pi on pi.module_key = 'issues' and pi.action = pt.action
on conflict do nothing;

insert into public.rasta_user_permission_overrides (user_id, permission_id, effect, note, created_by, created_at, expires_at)
select o.user_id, pi.id, o.effect, o.note, o.created_by, o.created_at, o.expires_at
  from public.rasta_user_permission_overrides o
  join public.rasta_permissions pt on pt.id = o.permission_id and pt.module_key = 'taskissue'
  join public.rasta_permissions pi on pi.module_key = 'issues' and pi.action = pt.action
on conflict do nothing;

-- a deliberate closure of either key closes the one module
insert into public.rasta_user_module_access (user_id, module_key, has_access, updated_by, updated_at, expires_at, reason)
select a.user_id, 'issues', false, a.updated_by, a.updated_at, a.expires_at, a.reason
  from public.rasta_user_module_access a
 where a.module_key = 'taskissue' and not a.has_access and a.updated_by is not null
on conflict (user_id, module_key) do update
  set has_access = false, updated_by = excluded.updated_by, updated_at = excluded.updated_at,
      expires_at = excluded.expires_at, reason = excluded.reason
  where public.rasta_user_module_access.updated_by is null;

update public.rasta_modules set label_fa = 'مدیریت موانع و اقدامات' where key = 'issues';
update public.rasta_modules set is_active = false where key = 'taskissue';

-- lifecycle + stagegate ----------------------------------------------------------------------------------------------
update public.rasta_modules set label_fa = 'چرخه عمر پروژه (Stage-Gate)' where key = 'stagegate';
do $$
begin
  if not exists (select 1 from public.plc_project_lifecycle) and not exists (select 1 from public.plc_project_stages)
     and not exists (select 1 from public.plc_activities) and not exists (select 1 from public.plc_milestones)
     and not exists (select 1 from public.plc_early_warnings) then
    update public.rasta_modules set is_active = false where key = 'lifecycle';
  else
    raise notice 'lifecycle holds project data: it stays in the lists until that data is moved to Stage-Gate';
  end if;
end $$;
