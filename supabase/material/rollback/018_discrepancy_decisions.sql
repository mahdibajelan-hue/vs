-- Undo of 018: decisions keep their status and text; what kind of decision it was is lost. Requested or approved changes stay in mtl_changes.
drop trigger if exists trg_mtl_change_refused on mtl_changes;
drop function if exists mtl_change_refused_trg();
drop function if exists mtl_settle_discrepancy(uuid, text, text, uuid, date, text, numeric, text);
create or replace function mtl_decide_discrepancy(p_id uuid, p_status text, p_resolution text default '', p_responsible uuid default null, p_due date default null, p_impact text default null) returns void language plpgsql security definer set search_path to 'public' as $f$
declare x mtl_discrepancies;
begin
  select * into x from mtl_discrepancies where id = p_id;
  if x.id is null then raise exception 'not_found'; end if;
  if p_status in ('resolved','accepted','rejected','escalated') then
    if not mtl_allows(x.master_project_id, 'decide_discrepancy') then raise exception 'not_allowed' using errcode = '42501'; end if;
    if p_status in ('resolved','accepted','rejected') and coalesce(btrim(p_resolution), '') = '' then raise exception 'resolution_required'; end if;
  elsif not (mtl_allows(x.master_project_id, 'edit_items') or mtl_allows(x.master_project_id, 'decide_discrepancy')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  update mtl_discrepancies set status = p_status, resolution = coalesce(nullif(p_resolution, ''), resolution), responsible = coalesce(p_responsible, responsible), due_date = coalesce(p_due, due_date), impact = coalesce(p_impact, impact),
    decided_diff = case when p_status in ('resolved','accepted','rejected') then diff_qty else null end,
    decided_by = case when p_status in ('resolved','accepted','rejected','escalated') then auth.uid() else decided_by end, decided_at = case when p_status in ('resolved','accepted','rejected','escalated') then now() else decided_at end where id = p_id;
end $f$;
alter table mtl_discrepancies drop column if exists change_id, drop column if exists decision;
