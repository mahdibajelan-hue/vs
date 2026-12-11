-- Rollback of supabase/landacq/001_access_lock.sql (land acquisition access fixes).
do $$
declare t text;
begin
  foreach t in array array['la_parcels', 'la_owners', 'la_docs', 'la_plots', 'la_stages', 'la_crossings'] loop
    execute format('drop trigger if exists trg_la_guard on %I', t);
  end loop;
end $$;
drop function if exists la_guard_parcel_data();
drop function if exists la_guard_crossing();
drop policy if exists la_payments_delete on la_payments;
drop policy if exists la_payments_update on la_payments;
drop policy if exists merged_delete on la_payments;
create policy merged_delete on la_payments for delete using (la_can_edit(master_project_id));
drop policy if exists merged_update on la_payments;
create policy merged_update on la_payments for update using (la_can_edit(master_project_id)) with check (la_can_edit(master_project_id));
create or replace function fin_void_land_payment(p_id uuid, p_reason text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare v_proj uuid;
begin
  select master_project_id into v_proj from la_payments where id = p_id and status = 'posted' for update;
  if v_proj is null then raise exception 'not_found_or_already_voided'; end if;
  if not la_can_edit(v_proj) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if btrim(coalesce(p_reason,'')) = '' then raise exception 'reason_required'; end if;
  update la_payments set status = 'voided', void_reason = btrim(p_reason), voided_at = now() where id = p_id;
  insert into fin_sync_log (source, source_id, master_project_id, outcome, detail) values ('landacq.payment', p_id, v_proj, 'voided', btrim(p_reason));
end $f$;
drop function if exists la_apply_role_suggestions(uuid);
drop function if exists la_role_suggestions(uuid);
drop function if exists la_can_manage_payments(uuid);
-- my_land_notifications: previous body (schema.sql §75)
create or replace function my_land_notifications() returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v jsonb := '[]'::jsonb; r record;
begin
  if auth.uid() is null then return v; end if;
  for r in select p.id, p.code, p.next_deadline, p.next_deadline_label, (p.next_deadline - current_date) as d
    from la_parcels p where p.next_deadline is not null and p.next_deadline <= current_date + 14 order by p.next_deadline limit 30 loop
    v := v || jsonb_build_object('id', 'la-' || r.id, 'source', 'landacq', 'module', 'landacq', 'severity', case when r.d < 0 then 'warn' else 'action' end,
      'title', 'قطعه ' || r.code,
      'body', r.next_deadline_label || case when r.d < 0 then ' (' || (-r.d) || ' روز از مهلت قانونی گذشته)' when r.d = 0 then ' (امروز آخرین مهلت است)' else ' (' || r.d || ' روز تا مهلت قانونی)' end,
      'at', now());
  end loop;
  for r in select c.id, c.code, c.name, c.next_deadline, c.next_deadline_label, (c.next_deadline - current_date) as d
    from la_crossings c where c.next_deadline is not null and c.next_deadline <= current_date + 14 order by c.next_deadline limit 30 loop
    v := v || jsonb_build_object('id', 'lc-' || r.id, 'source', 'landacq', 'module', 'landacq', 'severity', case when r.d < 0 then 'warn' else 'action' end,
      'title', 'عبور ' || coalesce(nullif(r.name, ''), r.code),
      'body', r.next_deadline_label || case when r.d < 0 then ' (' || (-r.d) || ' روز گذشته)' when r.d = 0 then ' (امروز)' else ' (' || r.d || ' روز مانده)' end,
      'at', now());
  end loop;
  for r in select p.id, p.code, p.approval_status, p.approval_note, ro.role from la_parcels p join la_roles ro on ro.master_project_id = p.master_project_id and ro.user_id = auth.uid()
    where (ro.role = 'consultant' and p.approval_status = 'submitted')
       or (ro.role = 'employer_legal' and p.approval_status = 'consultant_approved')
       or (ro.role in ('project_manager', 'executive') and p.approval_status = 'legal_attested')
       or (ro.role = 'contractor' and p.approval_status = 'draft' and p.approval_note <> '') limit 40 loop
    v := v || jsonb_build_object('id', 'laa-' || r.id, 'source', 'landacq', 'module', 'landacq', 'severity', 'action',
      'title', 'قطعه ' || r.code,
      'body', case r.role when 'consultant' then 'اطلاعات قطعه منتظر بررسی و تأیید مشاور است' when 'employer_legal' then 'قطعه منتظر صحه‌گذاری حقوقی کارفرماست' when 'contractor' then 'قطعه برگشت خورده: ' || r.approval_note else 'قطعه منتظر تأیید نهایی مدیر پروژه است' end,
      'at', now());
  end loop;
  for r in select p.id, p.code, p.price_exception->>'reason' as reason, (p.price_exception->>'price')::numeric as price, ro.role from la_parcels p join la_roles ro on ro.master_project_id = p.master_project_id and ro.user_id = auth.uid()
    where p.price_exception->>'status' = 'requested' and ro.role in ('employer_legal', 'project_manager', 'executive') limit 40 loop
    v := v || jsonb_build_object('id', 'lap-' || r.id, 'source', 'landacq', 'module', 'landacq', 'severity', 'action',
      'title', 'قطعه ' || r.code || ' — قیمت غیرمتعارف',
      'body', 'درخواست استثنا برای ثبت قیمت ' || to_char(r.price, 'FM999G999G999G999') || ' ریال بر متر مربع' || case when r.role = 'project_manager' then ' منتظر تصمیم مدیر پروژه است' else ' ثبت شد؛ برای اطلاع و بررسی' end || ': ' || left(coalesce(r.reason, ''), 120),
      'at', now());
  end loop;
  return v;
end $$;
drop function if exists la_deadline_audience(uuid);
drop function if exists la_my_caps(uuid);
drop function if exists la_can_delete(uuid);
create or replace function la_can_edit(p_master_project_id uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select la_can_view(p_master_project_id)
     and (is_admin_user() or la_my_role(p_master_project_id) = 'executive' or rasta_has_permission(auth.uid(), 'landacq', 'edit') or rasta_has_permission(auth.uid(), 'landacq', 'create'));
$f$;
