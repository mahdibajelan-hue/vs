-- Health centre: open CAPA cases past their date count in the quality score. Late is what the quality module calls late:
-- the meeting of a case still in analysis, the first open action of an agreed one, the check of one being verified.
-- Rollback: rollback/003_rollback.sql
drop function if exists public.ph_extra_counts(uuid);
create function public.ph_extra_counts(p uuid)
returns table(punch_a integer, ht_failed integer, has_pssr boolean, has_ht boolean, capa_late integer, has_qc boolean)
language sql stable security definer set search_path to 'public'
as $$
  select
    (select count(*)::int from pssr_punches x join pssr_systems s on s.id = x.system_id where s.master_project_id = p and x.category = 'A' and x.status <> 'verified'),
    (select count(*)::int from ht_sections where master_project_id = p and failed) + (select count(*)::int from ht_packs where master_project_id = p and failed),
    exists (select 1 from pssr_systems where master_project_id = p),
    exists (select 1 from ht_sections where master_project_id = p) or exists (select 1 from ht_packs where master_project_id = p),
    (select count(*)::int from wq_capa c where c.project_id = p and (now() at time zone 'Asia/Tehran')::date > case
        when c.status in ('open', 'rca') then c.meeting_due
        when c.status = 'agreed' then (select min(a.due_date) from wq_capa_actions a where a.case_id = c.id and a.status = 'open' and a.removed_at is null)
        when c.status = 'verifying' then c.verify_due end),
    exists (select 1 from wq_capa where project_id = p) or exists (select 1 from wq_joints where project_id = p)
  where rasta_user_can_access_master_project(p)
$$;
grant execute on function public.ph_extra_counts(uuid) to authenticated;
notify pgrst, 'reload schema';
