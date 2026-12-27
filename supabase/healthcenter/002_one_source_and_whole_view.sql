-- Health centre: the same punch A figure as commissioning readiness, and a daily snapshot only from a person who sees
-- everything the index reads.
-- 1) punch A counted only «open»; PSSR counts every one that is not verified (one marked as fixed still waits for its check).
-- 2) the index is computed in the browser with the rights of whoever opened the page. The snapshot is shared (the radar and
--    the project list read it), so a person without, say, the finance module replaced the day's index with a poorer one.
--    Their page still shows what they may see; the shared snapshot is left alone.
-- Rollback: rollback/002_rollback.sql
create or replace function public.ph_extra_counts(p uuid)
returns table(punch_a integer, ht_failed integer, has_pssr boolean, has_ht boolean)
language sql stable security definer set search_path to 'public'
as $$
  select
    (select count(*)::int from pssr_punches x join pssr_systems s on s.id = x.system_id where s.master_project_id = p and x.category = 'A' and x.status <> 'verified'),
    (select count(*)::int from ht_sections where master_project_id = p and failed) + (select count(*)::int from ht_packs where master_project_id = p and failed),
    exists (select 1 from pssr_systems where master_project_id = p),
    exists (select 1 from ht_sections where master_project_id = p) or exists (select 1 from ht_packs where master_project_id = p)
  where rasta_user_can_access_master_project(p)
$$;

create or replace function public.ph_sees_all(p uuid) returns boolean
language sql stable security definer set search_path to 'public'
as $$
  select auth.uid() is not null and rasta_user_can_access_master_project(p) and ex_can_view(p)
     and (is_admin_user() or (app_module_open('execution') and app_module_open('material') and app_module_open('weldqc')
          and app_module_open('issues') and app_module_open('risk') and app_module_open('finance')
          and my_module_any('{finance,statements,executive}'::text[]) and my_module_any('{material,execution,statements}'::text[])))
$$;
revoke all on function public.ph_sees_all(uuid) from public, anon;
grant execute on function public.ph_sees_all(uuid) to authenticated;

create or replace function public.ph_snapshot_guard() returns trigger
language plpgsql set search_path to 'public'
as $$
begin
  if auth.uid() is not null and not coalesce(ph_sees_all(new.master_project_id), false) then return null; end if;
  return new;
end $$;
drop trigger if exists ph_snapshot_guard on public.ph_snapshots;
create trigger ph_snapshot_guard before insert or update on public.ph_snapshots for each row execute function public.ph_snapshot_guard();
notify pgrst, 'reload schema';
