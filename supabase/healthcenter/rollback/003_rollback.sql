drop function if exists public.ph_extra_counts(uuid);
create function public.ph_extra_counts(p uuid)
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
grant execute on function public.ph_extra_counts(uuid) to authenticated;
notify pgrst, 'reload schema';
