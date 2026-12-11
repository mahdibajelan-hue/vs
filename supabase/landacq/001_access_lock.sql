-- Land acquisition (تملک و آزادسازی اراضی) — access fixes from the three-user review (1405/09).
-- 1. The approval lock lives in the database, not only on the screen: once a parcel is sent for review, its data
--    (parcel fields, owners, documents, UTM plots) changes only after «برگشت برای اصلاح» / «بازگشایی»,
--    except by the project executive (مجری طرح) or a system admin. Kept open on a locked parcel: the derived deadline,
--    approval fields (la_review), transfers to issues/risks, the plan start, the workflow steps (work goes on after approval),
--    legal dates for the employer's legal officer and the price-exception decision for the project manager.
-- 2. Reviewers (consultant, employer legal, project manager) never write parcel data, whatever their permissions.
-- 3. Deleting a parcel or a crossing needs the separate landacq «delete» permission (or executive / admin).
-- 4. Payments are never deleted (only demo rows); a payment is voided with a written reason by the project manager,
--    the executive or an admin. Editing a recorded payment is limited to the same people.
-- 5. Roles can be suggested from the project team (positions) and applied in one step.
-- 6. Deadline notifications go to the people who act on them (contractor, legal, project manager, executive),
--    or to editors when the project has no roles yet.
-- Idempotent; no begin/commit of its own.

-- the contractor role (data entry) may write land data like the executive; reviewers' limits are set by the guard trigger below
create or replace function la_can_edit(p_master_project_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select la_can_view(p_master_project_id)
     and (is_admin_user() or coalesce(la_my_role(p_master_project_id), '') in ('executive', 'contractor')
          or rasta_has_permission(auth.uid(), 'landacq', 'edit') or rasta_has_permission(auth.uid(), 'landacq', 'create'));
$$;

create or replace function la_can_delete(p_master_project_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select la_can_view(p_master_project_id)
     and (is_admin_user() or coalesce(la_my_role(p_master_project_id), '') = 'executive' or rasta_has_permission(auth.uid(), 'landacq', 'delete'));
$$;

-- who may void or correct a recorded payment
create or replace function la_can_manage_payments(p_master_project_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select la_can_view(p_master_project_id)
     and (is_admin_user() or coalesce(la_my_role(p_master_project_id), '') in ('executive', 'project_manager') or rasta_has_permission(auth.uid(), 'landacq', 'approve'));
$$;

-- ---- 1-3. guard trigger on parcel data -------------------------------------------------------------------------
create or replace function la_guard_parcel_data()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_row jsonb := to_jsonb(coalesce(new, old));
  v_parcel uuid; v_proj uuid; v_status text; v_demo boolean; v_role text; v_free text[]; v_changed boolean;
begin
  if auth.uid() is null or is_admin_user() then return coalesce(new, old); end if;
  if tg_table_name = 'la_parcels' then
    v_parcel := (v_row ->> 'id')::uuid; v_proj := (v_row ->> 'master_project_id')::uuid;
    v_status := coalesce(old.approval_status, new.approval_status); v_demo := coalesce((v_row ->> 'is_demo')::boolean, false);
  else
    v_parcel := (v_row ->> 'parcel_id')::uuid;
    select master_project_id, approval_status, is_demo into v_proj, v_status, v_demo from la_parcels where id = v_parcel;
    if v_proj is null then return coalesce(new, old); end if; -- parcel already gone (cascade of an allowed delete)
  end if;
  v_role := coalesce(la_my_role(v_proj), '');
  if v_role = 'executive' then return coalesce(new, old); end if;

  if tg_op = 'UPDATE' then
    v_free := case tg_table_name
      when 'la_parcels' then array['updated_at', 'next_deadline', 'next_deadline_label', 'approval_status', 'approval_note', 'issue_id', 'risk_id', 'schedule_warning_id', 'plan_start', 'est_duration_days']
        || case when v_role = 'employer_legal' then array['legal'] else array[]::text[] end
        || case when v_role = 'project_manager' then array['price_exception', 'est_cost'] else array[]::text[] end
      else array['updated_at'] end;
    v_changed := (to_jsonb(new) - v_free) is distinct from (to_jsonb(old) - v_free);
    if not v_changed then return new; end if;
    -- a price exception may be requested by the data owner, but only decided by the project manager / executive
    if tg_table_name = 'la_parcels' and v_role <> 'project_manager'
       and coalesce(new.price_exception ->> 'status', '') in ('approved', 'rejected')
       and coalesce(new.price_exception ->> 'status', '') is distinct from coalesce(old.price_exception ->> 'status', '') then
      raise exception 'price_decision_not_allowed' using errcode = '42501', hint = 'تصمیم دربارهٔ قیمت استثنایی با مدیر پروژه یا مجری طرح است.';
    end if;
  end if;

  if tg_op = 'DELETE' and tg_table_name = 'la_parcels' and not v_demo and not la_can_delete(v_proj) then
    raise exception 'delete_not_allowed' using errcode = '42501', hint = 'حذف قطعه به مجوز «حذف» در ماژول تملک نیاز دارد.';
  end if;
  if v_demo and tg_op = 'DELETE' then return old; end if; -- clearing the demo data
  if v_role in ('consultant', 'employer_legal', 'project_manager') then
    raise exception 'reviewer_read_only' using errcode = '42501', hint = 'نقش شما بررسی و تأیید است؛ ورود و اصلاح اطلاعات قطعه با پیمانکار است.';
  end if;
  -- workflow steps keep moving after approval (expert visit, payment, undertaking …); only reviewers are kept out of them
  if tg_table_name = 'la_stages' then return coalesce(new, old); end if;
  if coalesce(v_status, 'draft') <> 'draft' then
    raise exception 'parcel_locked' using errcode = '42501', hint = 'قطعه برای بررسی ارسال یا تأیید شده و قفل است؛ برای اصلاح باید «برگشت برای اصلاح» یا «بازگشایی» شود.';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function la_guard_parcel_data() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['la_parcels', 'la_owners', 'la_docs', 'la_plots', 'la_stages'] loop
    execute format('drop trigger if exists trg_la_guard on %I', t);
    execute format('create trigger trg_la_guard before insert or update or delete on %I for each row execute function la_guard_parcel_data()', t);
  end loop;
end $$;

-- crossings: reviewers read only, delete needs the delete permission
create or replace function la_guard_crossing()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_proj uuid := coalesce(new.master_project_id, old.master_project_id); v_role text;
begin
  if auth.uid() is null or is_admin_user() then return coalesce(new, old); end if;
  v_role := coalesce(la_my_role(v_proj), '');
  if v_role = 'executive' then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and (to_jsonb(new) - array['updated_at', 'next_deadline', 'next_deadline_label', 'issue_id', 'risk_id']) is not distinct from (to_jsonb(old) - array['updated_at', 'next_deadline', 'next_deadline_label', 'issue_id', 'risk_id']) then
    return new;
  end if;
  if tg_op = 'DELETE' and not old.is_demo and not la_can_delete(v_proj) then
    raise exception 'delete_not_allowed' using errcode = '42501', hint = 'حذف عبور به مجوز «حذف» در ماژول تملک نیاز دارد.';
  end if;
  if v_role in ('consultant', 'employer_legal', 'project_manager') then
    raise exception 'reviewer_read_only' using errcode = '42501', hint = 'نقش شما بررسی و تأیید است؛ ورود و اصلاح اطلاعات عبورها با پیمانکار است.';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function la_guard_crossing() from public, anon, authenticated;
drop trigger if exists trg_la_guard on la_crossings;
create trigger trg_la_guard before insert or update or delete on la_crossings for each row execute function la_guard_crossing();

-- ---- 4. payments ---------------------------------------------------------------------------------------------
drop policy if exists merged_delete on la_payments;
drop policy if exists la_payments_delete on la_payments;
create policy la_payments_delete on la_payments for delete using (is_demo and la_can_edit(master_project_id));
drop policy if exists merged_update on la_payments;
drop policy if exists la_payments_update on la_payments;
create policy la_payments_update on la_payments for update using (la_can_manage_payments(master_project_id)) with check (la_can_manage_payments(master_project_id));

create or replace function fin_void_land_payment(p_id uuid, p_reason text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare v_proj uuid;
begin
  select master_project_id into v_proj from la_payments where id = p_id and status = 'posted' for update;
  if v_proj is null then raise exception 'not_found_or_already_voided'; end if;
  if not la_can_manage_payments(v_proj) then raise exception 'not_allowed' using errcode = '42501', hint = 'ابطال پرداخت با مدیر پروژه، مجری طرح یا دارندهٔ مجوز تأیید است.'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'reason_required'; end if;
  update la_payments set status = 'voided', void_reason = btrim(p_reason), voided_at = now() where id = p_id;
  insert into fin_sync_log (source, source_id, master_project_id, outcome, detail) values ('landacq.payment', p_id, v_proj, 'voided', btrim(p_reason));
end $f$;
revoke execute on function fin_void_land_payment(uuid, text) from public, anon;
grant execute on function fin_void_land_payment(uuid, text) to authenticated;

-- ---- 5. roles from the project team --------------------------------------------------------------------------
-- position → land role: executive → مجری طرح; project manager → مدیر پروژه (a contractor's / consultant's PM by title);
-- contractor representative → پیمانکار; supervision head → مشاور; employer representative → حقوقی کارفرما.
create or replace function la_role_suggestions(p_master_project_id uuid)
returns table (user_id uuid, full_name text, position_title text, suggested text, assigned text)
language sql stable security definer set search_path = public as $$
  with t as (
    select distinct on (mt.user_id) mt.user_id, coalesce(nullif(pr.full_name, ''), mt.person_name) as full_name,
      coalesce(nullif(mt.position_title, ''), mt.position_key) as position_title,
      case
        when mt.position_key = 'executive' then 'executive'
        when mt.position_key = 'project_manager' and mt.position_title like '%پیمانکار%' then 'contractor'
        when mt.position_key = 'project_manager' and mt.position_title like '%مشاور%' then 'consultant'
        when mt.position_key = 'project_manager' then 'project_manager'
        when mt.position_key = 'contractor_rep' then 'contractor'
        when mt.position_key = 'supervision_head' then 'consultant'
        when mt.position_key = 'employer_rep' and (mt.position_title = '' or mt.position_title like '%نماینده%' or mt.position_title like '%حقوقی%') then 'employer_legal'
        else null end as suggested
    from master_project_team mt left join profiles pr on pr.id = mt.user_id
    where mt.project_id = p_master_project_id and mt.user_id is not null
    order by mt.user_id, mt.sort nulls last
  )
  select t.user_id, t.full_name, t.position_title, t.suggested, r.role
  from t left join la_roles r on r.master_project_id = p_master_project_id and r.user_id = t.user_id
  where la_can_view(p_master_project_id) and t.suggested is not null
  order by array_position(array['executive', 'project_manager', 'employer_legal', 'consultant', 'contractor'], t.suggested), t.full_name;
$$;

-- applies the suggestions to people who have no land role yet (never overwrites a role someone set by hand)
create or replace function la_apply_role_suggestions(p_master_project_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not (is_admin_user() or rasta_has_permission(auth.uid(), 'landacq', 'configure') or coalesce(la_my_role(p_master_project_id), '') = 'executive') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into la_roles (master_project_id, user_id, role)
  select p_master_project_id, s.user_id, s.suggested from la_role_suggestions(p_master_project_id) s where s.assigned is null
  on conflict (master_project_id, user_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function la_role_suggestions(uuid), la_apply_role_suggestions(uuid), la_can_delete(uuid), la_can_manage_payments(uuid) from public, anon;
grant execute on function la_role_suggestions(uuid), la_apply_role_suggestions(uuid), la_can_delete(uuid), la_can_manage_payments(uuid) to authenticated;

-- ---- 6. notifications to the right people --------------------------------------------------------------------
-- la_deadline_audience: the caller acts on this project's deadlines (has an acting role, or the project has no roles and the caller edits)
create or replace function la_deadline_audience(p_master_project_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from la_roles where master_project_id = p_master_project_id)
      then coalesce(la_my_role(p_master_project_id), '') in ('contractor', 'employer_legal', 'project_manager', 'executive')
    else la_can_edit(p_master_project_id) end;
$$;
revoke execute on function la_deadline_audience(uuid) from public, anon;
grant execute on function la_deadline_audience(uuid) to authenticated;

create or replace function my_land_notifications() returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v jsonb := '[]'::jsonb; r record;
begin
  if auth.uid() is null then return v; end if;
  for r in select p.id, p.code, p.next_deadline, p.next_deadline_label, (p.next_deadline - current_date) as d
    from la_parcels p where p.next_deadline is not null and p.next_deadline <= current_date + 14 and la_deadline_audience(p.master_project_id)
    order by p.next_deadline limit 30 loop
    v := v || jsonb_build_object('id', 'la-' || r.id, 'source', 'landacq', 'module', 'landacq', 'severity', case when r.d < 0 then 'warn' else 'action' end,
      'title', 'قطعه ' || r.code,
      'body', r.next_deadline_label || case when r.d < 0 then ' (' || (-r.d) || ' روز از مهلت قانونی گذشته)' when r.d = 0 then ' (امروز آخرین مهلت است)' else ' (' || r.d || ' روز تا مهلت قانونی)' end,
      'at', now());
  end loop;
  for r in select c.id, c.code, c.name, c.next_deadline, c.next_deadline_label, (c.next_deadline - current_date) as d
    from la_crossings c where c.next_deadline is not null and c.next_deadline <= current_date + 14 and la_deadline_audience(c.master_project_id)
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

-- ---- 7. what the caller may do in a project (one call for the screen; the database enforces the same rules) ---
create or replace function la_my_caps(p_master_project_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'edit', coalesce(la_can_edit(p_master_project_id), false),
    'delete', coalesce(la_can_delete(p_master_project_id), false),
    'payments', coalesce(la_can_manage_payments(p_master_project_id), false),
    'configure', coalesce(is_admin_user() or rasta_has_permission(auth.uid(), 'landacq', 'configure') or la_my_role(p_master_project_id) = 'executive', false),
    'roles', (select count(*) from la_roles where master_project_id = p_master_project_id),
    'missing', coalesce((select jsonb_agg(r) from unnest(array['contractor', 'consultant', 'employer_legal', 'project_manager']) r
                 where not exists (select 1 from la_roles x where x.master_project_id = p_master_project_id and x.role = r)), '[]'::jsonb));
$$;
revoke execute on function la_my_caps(uuid) from public, anon;
grant execute on function la_my_caps(uuid) to authenticated;
