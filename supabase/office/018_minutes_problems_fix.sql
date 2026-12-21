-- The checks before «ارسال برای رئیس جلسه» listed as one clear message: a plain text appended to the list was read by
-- PostgreSQL as an array literal, so the first problem surfaced as «malformed array literal: …» and the rest were lost.
-- Idempotent; no begin/commit. Rollback: none needed (the function only reports).
create or replace function ofc_mn_problems(p_minutes uuid) returns text[] language plpgsql stable security definer set search_path = public as $f$
declare m ofc_minutes; out text[] := '{}'; r record;
begin
  select * into m from ofc_minutes where id = p_minutes;
  if m.chair_id is null then out := out || 'رئیس جلسه باید از کاربران سامانه انتخاب شود (برای تأیید الکترونیکی)'::text; end if;
  if m.secretary_id is null and coalesce(btrim(m.secretary_name), '') = '' then out := out || 'دبیر جلسه تعیین نشده است'::text; end if;
  if m.scope = 'project' and not exists (select 1 from ofc_minutes_projects where minutes_id = m.id) then
    out := out || 'دست‌کم یک پروژه انتخاب کنید یا جلسه را «عمومی / ستادی» ثبت کنید'::text;
  end if;
  if not exists (select 1 from ofc_minutes_resolutions where minutes_id = m.id and status <> 'cancelled') then out := out || 'صورت‌جلسه هیچ مصوبه‌ای ندارد'::text; end if;
  for r in select code, owner_id, due_date from ofc_minutes_resolutions where minutes_id = m.id and needs_followup and status <> 'cancelled' loop
    if r.owner_id is null then out := out || ('مصوبهٔ ' || r.code || ': مسئول اصلی (کاربر سامانه) لازم است'); end if;
    if r.due_date is null then out := out || ('مصوبهٔ ' || r.code || ': مهلت انجام لازم است'); end if;
  end loop;
  return out;
end $f$;
