-- Rollback of supabase/landacq/003_schedule_warning_to_scheduling.sql: la_transfer and la_linked_status write to / read from
-- plc_early_warnings again. Every land warning that lives only in sch_delay_events gets a plc_early_warnings row under the
-- SAME id first, so la_parcels.schedule_warning_id keeps pointing at a real record. The sch_delay_events rows are kept
-- (planners may have measured or approved them); delete them by hand only if nobody worked on them:
--   delete from sch_delay_events where source_type = 'land_acquisition' and status = 'draft';
-- Idempotent; no begin/commit of its own.

insert into plc_early_warnings (id, project_id, trigger_key, severity, title, detail, required_action, status, detected_at, created_at)
select e.id, e.project_id, 'land_acquisition', 'high', e.title, e.note, 'تعیین تکلیف تحصیل قطعه پیش از رسیدن فعالیت اجرایی',
       case when e.status in ('approved', 'rejected') then 'resolved' else 'open' end, e.created_at, e.created_at
  from sch_delay_events e
  join la_parcels p on p.schedule_warning_id = e.id
 where e.source_type = 'land_acquisition'
   and not exists (select 1 from plc_early_warnings w where w.id = e.id);

create or replace function public.la_transfer(p_parcel_id uuid, p_target text, p_params jsonb default '{}'::jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare
  p la_parcels%rowtype;
  v_proj uuid; v_new uuid;
  v_label text; v_desc text; v_sev text; v_prob smallint; v_imp smallint;
begin
  select * into p from la_parcels where id = p_parcel_id for update;
  if not found then raise exception 'parcel_not_found'; end if;
  if not la_can_edit(p.master_project_id) then raise exception 'not_allowed'; end if;
  v_label := 'تحصیل اراضی KM ' || p.km_start || ' تا ' || p.km_end || case when p.title <> '' then ' — ' || p.title else '' end;
  v_desc := coalesce(nullif(p_params ->> 'description', ''), 'قطعه ' || coalesce(nullif(p.code, ''), '') || ' (KM ' || p.km_start || ' تا ' || p.km_end || ') با ماهیت مالکیت «' || p.ownership_class || '».') || E'\n\n— منبع: ماژول تحصیل اراضی';
  v_sev := case coalesce(p_params ->> 'severity', 'high') when 'critical' then 'critical' when 'low' then 'low' when 'medium' then 'medium' else 'high' end;
  if p_target = 'issue' then
    if p.issue_id is not null then raise exception 'already_transferred'; end if;
    select source_project_id into v_proj from rasta_project_mappings where master_project_id = p.master_project_id and source_module = 'issues' and status = 'confirmed' limit 1;
    if v_proj is null then raise exception 'no_issue_mapping'; end if;
    insert into im_issues (project_id, title, description, pursuer_id, priority, deadline_days, status, created_by, source, category)
    values (v_proj, v_label, v_desc, nullif(p_params ->> 'pursuer_id', '')::uuid, v_sev, coalesce(nullif(p_params ->> 'deadline_days', '')::smallint, 14), 'open', auth.uid(), 'land_acquisition', 'land_acquisition')
    returning id into v_new;
    update la_parcels set issue_id = v_new where id = p.id;
  elsif p_target = 'risk' then
    if p.risk_id is not null then raise exception 'already_transferred'; end if;
    select source_project_id into v_proj from rasta_project_mappings where master_project_id = p.master_project_id and source_module = 'risk' and status = 'confirmed' limit 1;
    if v_proj is null then raise exception 'no_risk_mapping'; end if;
    v_prob := least(5, greatest(1, coalesce(nullif(p_params ->> 'probability', '')::smallint, case v_sev when 'critical' then 5 when 'high' then 4 when 'medium' then 3 else 2 end)));
    v_imp := least(5, greatest(1, coalesce(nullif(p_params ->> 'impact', '')::smallint, case v_sev when 'critical' then 5 when 'high' then 4 when 'medium' then 3 else 2 end)));
    insert into rm_risks (project_id, code, title, description, category, risk_type, owner_id, initial_probability, initial_impact, created_by)
    values (v_proj, '', v_label, v_desc, 'land', 'threat', nullif(p_params ->> 'owner_id', '')::uuid, v_prob, v_imp, auth.uid())
    returning id into v_new;
    update la_parcels set risk_id = v_new where id = p.id;
  elsif p_target = 'schedule' then
    if p.schedule_warning_id is not null then raise exception 'already_transferred'; end if;
    insert into plc_early_warnings (project_id, trigger_key, severity, title, detail, required_action, status)
    values (p.master_project_id, 'land_acquisition', v_sev, v_label, v_desc, coalesce(nullif(p_params ->> 'required_action', ''), 'تعیین تکلیف تحصیل قطعه پیش از رسیدن فعالیت اجرایی'), 'open')
    returning id into v_new;
    update la_parcels set schedule_warning_id = v_new where id = p.id;
  else
    raise exception 'invalid_target';
  end if;
  insert into la_events (master_project_id, parcel_id, actor_id, kind, detail)
  values (p.master_project_id, p.id, auth.uid(), 'transfer', jsonb_build_object('target', p_target, 'id', v_new));
  return jsonb_build_object('target', p_target, 'id', v_new);
end $function$;

create or replace function public.la_linked_status(p_master_project_id uuid)
 returns table(parcel_id uuid, target text, linked_id uuid, linked_code text, linked_status text)
 language sql stable security definer set search_path to 'public'
as $function$
  select p.id, 'risk', p.risk_id, (select r.code from rm_risks r where r.id = p.risk_id), (select r.status from rm_risks r where r.id = p.risk_id)
    from la_parcels p where p.master_project_id = p_master_project_id and p.risk_id is not null and la_can_view(p_master_project_id)
  union all
  select p.id, 'issue', p.issue_id, upper(substr(p.issue_id::text, 1, 8)), (select i.status from im_issues i where i.id = p.issue_id)
    from la_parcels p where p.master_project_id = p_master_project_id and p.issue_id is not null and la_can_view(p_master_project_id)
  union all
  select p.id, 'schedule', p.schedule_warning_id, upper(substr(p.schedule_warning_id::text, 1, 8)), (select w.status from plc_early_warnings w where w.id = p.schedule_warning_id)
    from la_parcels p where p.master_project_id = p_master_project_id and p.schedule_warning_id is not null and la_can_view(p_master_project_id);
$function$;
