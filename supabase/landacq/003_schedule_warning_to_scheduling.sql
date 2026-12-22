-- Land acquisition → schedule early warning now lands in the scheduling module («برنامه‌ریزی و کنترل زمان پروژه»).
-- Before: la_transfer(…, 'schedule') wrote into plc_early_warnings, the old lifecycle module's table. Since
-- usermgmt/013 that module is hidden whenever it holds no project data, so the warning reached no screen.
-- Now: the warning is a delay event in sch_delay_events (cause land_handover, party employer, status draft,
-- source_type land_acquisition, source_ref = parcel id). It shows in the schedule's «تحلیل تاخیرات» register and,
-- until a planner measures its impact, as the dashboard alert «اثر … رویداد تاخیر هنوز اندازه‌گیری نشده است».
-- sch_delay_events.project_id is the master project id (same as la_parcels.master_project_id).
-- Open warnings already sent to plc_early_warnings are carried over under the SAME id, so la_parcels.schedule_warning_id
-- stays valid. Closed old ones stay where they are; la_linked_status still reads their status from there.
-- Idempotent; no begin/commit of its own. Rollback: supabase/execution/rollback/landacq_003_rollback.sql

-- 1) carry over open warnings that were sent before this change (same id, only once)
insert into sch_delay_events (id, project_id, title, cause, party, event_start, status, source_type, source_ref, note, created_at)
select w.id, p.master_project_id, w.title, 'land_handover', 'employer', w.detected_at::date, 'draft', 'land_acquisition', p.id::text,
       trim(both E'\n' from w.detail || case when w.required_action <> '' then E'\n\nاقدام لازم: ' || w.required_action else '' end),
       w.created_at
  from la_parcels p
  join plc_early_warnings w on w.id = p.schedule_warning_id
 where w.status = 'open'
   and not exists (select 1 from sch_delay_events e where e.id = w.id);

-- 2) new warnings go to the schedule's delay register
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
    -- a delay event in the schedule's register: planners link the affected activities and measure the impact there
    insert into sch_delay_events (project_id, title, cause, party, event_start, status, source_type, source_ref, note, created_by)
    values (p.master_project_id, v_label, 'land_handover', 'employer', current_date, 'draft', 'land_acquisition', p.id::text,
            v_desc
            || E'\n\nاهمیت: ' || case v_sev when 'critical' then 'بحرانی' when 'high' then 'زیاد' when 'medium' then 'متوسط' else 'کم' end
            || case when p.plan_start is not null then E'\nشروع برنامه‌ای کار روی این قطعه: ' || p.plan_start::text else '' end
            || E'\nاقدام لازم: ' || coalesce(nullif(p_params ->> 'required_action', ''), 'تعیین تکلیف تحصیل قطعه پیش از رسیدن فعالیت اجرایی'),
            auth.uid())
    returning id into v_new;
    update la_parcels set schedule_warning_id = v_new where id = p.id;
  else
    raise exception 'invalid_target';
  end if;
  insert into la_events (master_project_id, parcel_id, actor_id, kind, detail)
  values (p.master_project_id, p.id, auth.uid(), 'transfer', jsonb_build_object('target', p_target, 'id', v_new));
  return jsonb_build_object('target', p_target, 'id', v_new);
end $function$;

-- 3) the parcel shows the delay event's status (older closed warnings: their lifecycle status)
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
  select p.id, 'schedule', p.schedule_warning_id, upper(substr(p.schedule_warning_id::text, 1, 8)),
         coalesce((select case e.status when 'draft' then 'ثبت‌شده در تحلیل تاخیرات' when 'assessed' then 'ارزیابی‌شده' when 'approved' then 'تأییدشده' when 'rejected' then 'ردشده' else e.status end
                     from sch_delay_events e where e.id = p.schedule_warning_id),
                  (select w.status from plc_early_warnings w where w.id = p.schedule_warning_id))
    from la_parcels p where p.master_project_id = p_master_project_id and p.schedule_warning_id is not null and la_can_view(p_master_project_id);
$function$;
