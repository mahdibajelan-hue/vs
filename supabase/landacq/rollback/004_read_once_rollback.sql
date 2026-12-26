-- Puts the row-by-row reading rules of land acquisition back.
drop policy if exists merged_select on la_activities; create policy merged_select on la_activities for select using (la_can_edit(master_project_id) or la_can_view(master_project_id));
drop policy if exists merged_select on la_crossings; create policy merged_select on la_crossings for select using (la_can_edit(master_project_id) or la_can_view(master_project_id));
drop policy if exists merged_select on la_parcels; create policy merged_select on la_parcels for select using (la_can_edit(master_project_id) or la_can_view(master_project_id));
drop policy if exists merged_select on la_payments; create policy merged_select on la_payments for select using (la_can_edit(master_project_id) or la_can_view(master_project_id));
drop policy if exists merged_select on la_routes; create policy merged_select on la_routes for select using (la_can_edit(master_project_id) or la_can_view(master_project_id));
drop policy if exists la_approvals_select on la_approvals; create policy la_approvals_select on la_approvals for select using (la_can_view(master_project_id));
drop policy if exists la_events_select on la_events; create policy la_events_select on la_events for select using (la_can_view(master_project_id));
drop policy if exists merged_select on la_docs; create policy merged_select on la_docs for select using (la_can_edit(la_parcel_project(parcel_id)) or la_can_view(la_parcel_project(parcel_id)));
drop policy if exists merged_select on la_owners; create policy merged_select on la_owners for select using (la_can_edit(la_parcel_project(parcel_id)) or la_can_view(la_parcel_project(parcel_id)));
drop policy if exists merged_select on la_plots; create policy merged_select on la_plots for select using (la_can_edit(la_parcel_project(parcel_id)) or la_can_view(la_parcel_project(parcel_id)));
drop policy if exists merged_select on la_stages; create policy merged_select on la_stages for select using (la_can_edit(la_parcel_project(parcel_id)) or la_can_view(la_parcel_project(parcel_id)));
drop policy if exists merged_select on la_roles; create policy merged_select on la_roles for select using (is_admin_user() or rasta_has_permission((select auth.uid()), 'landacq', 'configure') or la_can_view(master_project_id));
drop function if exists la_visible_parcels();
drop function if exists la_visible_projects();
