-- Statements 008: approving a payment statement is a financial signature — level 3 identity, financial authority for
-- the project and a device-key check (supabase/esign/002, esg_require_financial). Submitting, returning and rejecting
-- are unchanged. Idempotent; no begin/commit. Rollback: re-run statements/007.
create or replace function public.pst_set_status(p_stmt uuid, p_status text, p_reason text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare s pst_statements%rowtype; bad text;
begin
  select * into s from pst_statements where id = p_stmt for update;
  if s.id is null then raise exception 'not_found'; end if;
  if p_status = 'submitted' and s.status = 'draft' then
    if not coalesce(pst_can_write(s.master_project_id), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
    select string_agg(l.code, '، ' order by l.code) into bad
    from (select code from pst_lines where statement_id = p_stmt and gen = s.gen and srv_ok is false limit 5) l;
    if bad is not null then raise exception 'source_mismatch:%', bad; end if;
    update pst_statements set status = 'submitted', submitted_by = auth.uid(), submitted_at = now() where id = p_stmt;
  elsif p_status = 'approved' and s.status in ('submitted', 'posted') then
    if not coalesce(pst_can_approve(s.master_project_id), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
    if s.status = 'submitted' and to_regprocedure('public.esg_require_financial(uuid)') is not null then
      perform esg_require_financial(s.master_project_id);
    end if;
    perform pst_certify_in_finance(p_stmt);
  elsif p_status = 'rejected' and s.status = 'submitted' then
    if not coalesce(pst_can_approve(s.master_project_id), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
    if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;
    update pst_statements set status = 'rejected', reject_reason = p_reason where id = p_stmt;
  elsif p_status = 'draft' and s.status in ('submitted','rejected') then
    if not coalesce(pst_can_write(s.master_project_id), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
    update pst_statements set status = 'draft', submitted_by = null, submitted_at = null where id = p_stmt;
  else raise exception 'bad_transition';
  end if;
end $f$;
revoke all on function public.pst_set_status(uuid, text, text) from public, anon;
grant execute on function public.pst_set_status(uuid, text, text) to authenticated;
