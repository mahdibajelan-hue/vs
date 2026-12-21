-- Office 019: the system admin (and the executive) delete minutes, also final ones, one or many at once.
-- The row stays and is marked deleted (deleted_at) as in 012; its document in the trust center is revoked with the
-- same reason, so a scanned QR code shows «باطل‌شده», never «معتبر». Idempotent; no begin/commit.

create or replace function ofc_mn_delete(p_minutes uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $f$
declare m ofc_minutes; d uuid;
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
  -- its document in the trust center (when the trust center is installed): revoked, with the reason
  if to_regclass('public.esg_documents') is not null then
    execute 'select id from esg_documents where source_table = ''ofc_minutes'' and source_id = $1 and status <> ''revoked''' into d using m.id;
    if d is not null then perform esg_revoke(d, 'حذف صورت‌جلسه: ' || btrim(p_reason)); end if;
  end if;
end $f$;
revoke execute on function ofc_mn_delete(uuid, text) from public, anon;
grant execute on function ofc_mn_delete(uuid, text) to authenticated;

-- several at once (test minutes): all or nothing; returns how many were deleted
create or replace function ofc_mn_delete_many(p_ids uuid[], p_reason text) returns int
language plpgsql security definer set search_path = public as $f$
declare i uuid; n int := 0;
begin
  if not ofc_mn_is_boss() then raise exception 'حذف صورت‌جلسه با مجری طرح یا مدیر سامانه است'; end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then return 0; end if;
  if array_length(p_ids, 1) > 200 then raise exception 'حداکثر ۲۰۰ صورت‌جلسه در هر بار'; end if;
  foreach i in array p_ids loop
    if exists (select 1 from ofc_minutes where id = i and deleted_at is null) then perform ofc_mn_delete(i, p_reason); n := n + 1; end if;
  end loop;
  return n;
end $f$;
revoke execute on function ofc_mn_delete_many(uuid[], text) from public, anon;
grant execute on function ofc_mn_delete_many(uuid[], text) to authenticated;
