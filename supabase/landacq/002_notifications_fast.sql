-- Land acquisition: the header bell's land part decides the deadline audience once per project (it was once per parcel row).
-- Same result as 001; idempotent, no begin/commit of its own.

create or replace function my_land_notifications() returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v jsonb := '[]'::jsonb; r record; aud uuid[];
begin
  if auth.uid() is null then return v; end if;
  -- who acts on deadlines is decided once per project, not once per parcel row (that made the bell ~10x slower)
  select coalesce(array_agg(mp), '{}') into aud from (select distinct master_project_id mp from la_parcels union select distinct master_project_id from la_crossings) x where la_deadline_audience(mp);
  for r in select p.id, p.code, p.next_deadline, p.next_deadline_label, (p.next_deadline - current_date) as d
    from la_parcels p where p.next_deadline is not null and p.next_deadline <= current_date + 14 and p.master_project_id = any(aud)
    order by p.next_deadline limit 30 loop
    v := v || jsonb_build_object('id', 'la-' || r.id, 'source', 'landacq', 'module', 'landacq', 'severity', case when r.d < 0 then 'warn' else 'action' end,
      'title', 'قطعه ' || r.code,
      'body', r.next_deadline_label || case when r.d < 0 then ' (' || (-r.d) || ' روز از مهلت قانونی گذشته)' when r.d = 0 then ' (امروز آخرین مهلت است)' else ' (' || r.d || ' روز تا مهلت قانونی)' end,
      'at', now());
  end loop;
  for r in select c.id, c.code, c.name, c.next_deadline, c.next_deadline_label, (c.next_deadline - current_date) as d
    from la_crossings c where c.next_deadline is not null and c.next_deadline <= current_date + 14 and c.master_project_id = any(aud)
    order by c.next_deadline limit 30 loop
    v := v || jsonb_build_object('id', 'lc-' || r.id, 'source', 'landacq', 'module', 'landacq', 'severity', case when r.d < 0 then 'warn' else 'action' end,
      'title', 'عبور ' || coalesce(nullif(r.name, ''), r.code),
      'body', r.next_deadline_label || case when r.d < 0 then ' (' || (-r.d) || ' روز گذشته)' when r.d = 0 then ' (امروز)' else ' (' || r.d || ' روز مانده)' end,
      'at', now());
  end loop;
  -- approval tasks: the executive also sees what waits for a step nobody holds in this project
  for r in select p.id, p.code, p.approval_status, p.approval_note, ro.role from la_parcels p join la_roles ro on ro.master_project_id = p.master_project_id and ro.user_id = auth.uid()
    where (ro.role = 'consultant' and p.approval_status = 'submitted')
       or (ro.role = 'employer_legal' and p.approval_status = 'consultant_approved')
       or (ro.role = 'project_manager' and p.approval_status = 'legal_attested')
       or (ro.role = 'contractor' and p.approval_status = 'draft' and p.approval_note <> '')
       or (ro.role = 'executive' and p.approval_status in ('submitted', 'consultant_approved', 'legal_attested') and not exists (
            select 1 from la_roles o where o.master_project_id = p.master_project_id
              and o.role = case p.approval_status when 'submitted' then 'consultant' when 'consultant_approved' then 'employer_legal' else 'project_manager' end))
    limit 40 loop
    v := v || jsonb_build_object('id', 'laa-' || r.id, 'source', 'landacq', 'module', 'landacq', 'severity', 'action',
      'title', 'قطعه ' || r.code,
      'body', case
        when r.role = 'consultant' then 'اطلاعات قطعه منتظر بررسی و تأیید مشاور است'
        when r.role = 'employer_legal' then 'قطعه منتظر صحه‌گذاری حقوقی کارفرماست'
        when r.role = 'contractor' then 'قطعه برگشت خورده: ' || r.approval_note
        when r.role = 'executive' then 'قطعه منتظر تأیید است و این مرحله در پروژه مسئول ندارد'
        else 'قطعه منتظر تأیید نهایی مدیر پروژه است' end,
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
