-- 071: the supervision's signatures can be given after the review approved the rows.
-- Before: once the reviewer approved every row on the review page the report was «approved», and ex_report_sign refused
-- every supervision-side signature («not_sent_yet»), so the head of supervision could never sign the final box and the
-- paper stayed «draft — not valid». A supervision signature now follows a report that was sent: submitted, partly
-- approved or approved. (A rejected report stays closed; the contractor's side is unchanged.)
CREATE OR REPLACE FUNCTION public.ex_report_sign(p_report uuid, p_slot text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r ex_reports%rowtype; sl ex_sign_slots%rowtype; img text; nm text; v_status text; sent boolean := false; a ex_report_amendments;
begin
  select * into r from ex_reports where id = p_report;
  if r.id is null then raise exception 'not_found'; end if;
  select * into sl from ex_sign_slots where project_id = r.project_id and form_key = r.form_key and slot_key = p_slot and active;
  if sl.id is null then raise exception 'no_slot'; end if;
  if auth.uid() is null or (sl.user_id is distinct from auth.uid() and not is_admin_user()) then raise exception 'not_assignee' using errcode = '42501'; end if;
  if r.status = 'rejected' then raise exception 'bad_state'; end if;
  if sl.party <> 'contractor' and r.status not in ('submitted', 'partially_approved', 'approved') then raise exception 'not_sent_yet'; end if;
  if exists (select 1 from ex_report_signatures where report_id = p_report and slot_key = p_slot) then raise exception 'already_signed'; end if;
  if exists (select 1 from ex_sign_slots s where s.project_id = r.project_id and s.form_key = r.form_key and s.active and s.required and s.sort < sl.sort
             and not exists (select 1 from ex_report_signatures g where g.report_id = p_report and g.slot_key = s.slot_key)) then raise exception 'previous_missing'; end if;
  select image into img from user_signatures where user_id = auth.uid();
  if img is null then raise exception 'signature_required'; end if;
  select coalesce(full_name, '') into nm from profiles where id = auth.uid();
  insert into ex_report_signatures (report_id, project_id, slot_key, label, user_id, user_name, image) values (p_report, r.project_id, p_slot, sl.label, auth.uid(), coalesce(nm, ''), img);
  if sl.party = 'contractor' and r.status in ('draft','returned','incomplete') and ex_contractor_signed(p_report) then
    perform ex_report_submit_core(p_report); sent := true;
  end if;
  if sl.party <> 'contractor' and p_slot = ex_final_slot(r.project_id, r.form_key) then
    perform set_config('ex.rpc', '1', true);
    update ex_report_lines set status = 'approved', approved_qty = qty, reviewed_by = auth.uid(), reviewed_at = now() where report_id = p_report and status = 'pending';
    v_status := ex_report_status_of(p_report);
    if not exists (select 1 from ex_report_lines where report_id = p_report) then v_status := 'approved'; end if;
    update ex_reports set status = v_status, reviewed_by = coalesce(case when r.status = 'approved' then r.reviewed_by end, auth.uid()), reviewed_at = coalesce(case when r.status = 'approved' then r.reviewed_at end, now()) where id = p_report;
    select * into a from ex_report_amendments where report_id = p_report and status = 'open';
    if a.id is not null then
      update ex_report_amendments set status = 'done', closed_by = auth.uid(), closed_at = now() where id = a.id;
      perform ex_hist(p_report, 'amend_done', 'اصلاحیهٔ ' || a.no || ' با امضای ' || sl.label || ' ثبت و تأیید شد');
    else
      perform ex_hist(p_report, 'review:' || v_status, 'تأیید نهایی با امضای ' || sl.label);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'sent', sent);
end $function$;
