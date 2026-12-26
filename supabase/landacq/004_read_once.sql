-- Land acquisition: who may see a row is decided once per question, not once per row.
--
-- The reading rules called la_can_edit / la_can_view (and la_parcel_project) for every single row: ~1 ms each for an administrator and
-- more for everybody else, so a project of 130 parcels with its ~1,700 steps ran into the server's 8-second limit («canceling
-- statement due to statement timeout»). The rules let through exactly the same rows as before: la_can_edit already implies
-- la_can_view, so «edit or view» was always just «view».
-- Idempotent, no begin/commit of its own. Undone by rollback/004_read_once_rollback.sql.

create or replace function la_visible_projects() returns setof uuid language sql stable security definer set search_path = public as $$
  select m.id from master_projects m where auth.uid() is not null and la_can_view(m.id)
$$;
create or replace function la_visible_parcels() returns setof uuid language sql stable security definer set search_path = public as $$
  select p.id from la_parcels p where p.master_project_id in (select la_visible_projects())
$$;
comment on function la_visible_projects() is 'The projects whose land data the signed-in person may read (la_can_view), worked out once per query by the reading rules.';
comment on function la_visible_parcels() is 'The parcels of la_visible_projects(), for the tables that hang on a parcel.';
-- a function of its own rights is open to those who may call la_can_view, and to nobody else
do $$ begin
  revoke all on function la_visible_projects(), la_visible_parcels() from public;
  grant execute on function la_visible_projects(), la_visible_parcels() to authenticated, service_role;
  if has_function_privilege('anon', 'la_can_view(uuid)', 'execute') then grant execute on function la_visible_projects(), la_visible_parcels() to anon;
  else revoke all on function la_visible_projects(), la_visible_parcels() from anon; end if;
end $$;

drop policy if exists merged_select on la_activities; create policy merged_select on la_activities for select using (master_project_id in (select la_visible_projects()));
drop policy if exists merged_select on la_crossings; create policy merged_select on la_crossings for select using (master_project_id in (select la_visible_projects()));
drop policy if exists merged_select on la_parcels; create policy merged_select on la_parcels for select using (master_project_id in (select la_visible_projects()));
drop policy if exists merged_select on la_payments; create policy merged_select on la_payments for select using (master_project_id in (select la_visible_projects()));
drop policy if exists merged_select on la_routes; create policy merged_select on la_routes for select using (master_project_id in (select la_visible_projects()));
drop policy if exists la_approvals_select on la_approvals; create policy la_approvals_select on la_approvals for select using (master_project_id in (select la_visible_projects()));
drop policy if exists la_events_select on la_events; create policy la_events_select on la_events for select using (master_project_id in (select la_visible_projects()));
drop policy if exists merged_select on la_docs; create policy merged_select on la_docs for select using (parcel_id in (select la_visible_parcels()));
drop policy if exists merged_select on la_owners; create policy merged_select on la_owners for select using (parcel_id in (select la_visible_parcels()));
drop policy if exists merged_select on la_plots; create policy merged_select on la_plots for select using (parcel_id in (select la_visible_parcels()));
drop policy if exists merged_select on la_stages; create policy merged_select on la_stages for select using (parcel_id in (select la_visible_parcels()));
drop policy if exists merged_select on la_roles; create policy merged_select on la_roles for select using ((select is_admin_user()) or (select rasta_has_permission(auth.uid(), 'landacq', 'configure')) or master_project_id in (select la_visible_projects()));
