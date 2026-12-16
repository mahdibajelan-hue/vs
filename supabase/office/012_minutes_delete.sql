-- Minutes: the project executive and the system admin delete a set of minutes (with a reason).
-- The row is kept and marked deleted (deleted_at): it leaves every list, the bell and the meeting it came from (a new set
-- can then be made for that meeting), and the deletion stays in the history. The actions it created in the issues module
-- are not touched: they may already be under way, and are closed there.
-- Idempotent; no begin/commit of its own. Rollback: drop function ofc_mn_delete(uuid, text).

create or replace function ofc_mn_delete(p_minutes uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $f$
declare m ofc_minutes;
begin
  if not ofc_mn_is_boss() then raise exception 'حذف صورت‌جلسه با مجری طرح یا مدیر سامانه است'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'دلیل حذف را بنویسید'; end if;
  select * into m from ofc_minutes where id = p_minutes for update;
  if not found or m.deleted_at is not null then raise exception 'صورت‌جلسه پیدا نشد'; end if;
  perform set_config('ofc.mn_rpc', 'on', true);
  update ofc_minutes set deleted_at = now(), cancel_reason = btrim(p_reason) where id = m.id;
  perform set_config('ofc.mn_rpc', 'off', true);
  insert into ofc_log (tbl, record_id, action, changed, by_user)
  values ('ofc_minutes', m.id, 'delete', jsonb_build_object('code', m.code, 'title', m.title, 'status', m.status, 'reason', btrim(p_reason)), auth.uid());
end $f$;
revoke execute on function ofc_mn_delete(uuid, text) from public, anon;
grant execute on function ofc_mn_delete(uuid, text) to authenticated;
