-- 014: every change of a meeting's time, and every cancellation, reaches the office staff on Bale: the project executive,
-- the office managers (everyone ofc_role_of names) and the meeting's chair and secretary when they linked their Bale to
-- the office bot. The invitees and the requester keep their own notices (ofc_meeting_outbox). One message per person and
-- change (dedupe by meeting, new time and chat). Idempotent; no begin/commit. Rollback: supabase/execution/rollback/office_014_rollback.sql
create or replace function ofc_meeting_staff_outbox() returns trigger language plpgsql security definer set search_path = public as $f$
declare moved boolean; cancelled boolean; who text;
begin
  if old.status not in ('pending', 'confirmed') then return new; end if;
  moved := new.status in ('pending', 'confirmed') and (new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at);
  cancelled := new.status = 'cancelled';
  if not (moved or cancelled) then return new; end if;
  select coalesce(nullif(p.full_name, ''), p.email) into who from profiles p where p.id = auth.uid();
  insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
  select 'stf-' || new.id || '-' || case when cancelled then 'cancel' else extract(epoch from new.starts_at)::bigint::text || '-' || extract(epoch from new.ends_at)::bigint::text end || '-' || l.chat_id,
         l.chat_id, case when cancelled then 'staff_meeting_cancelled' else 'staff_meeting_moved' end,
         jsonb_build_object('code', new.code, 'title', case when new.confidential then 'وقت محرمانه' else new.title end,
                            'old_starts_at', old.starts_at, 'old_ends_at', old.ends_at, 'starts_at', new.starts_at, 'ends_at', new.ends_at,
                            'location', new.location, 'status', new.status, 'reason', nullif(btrim(coalesce(new.change_reason, '')), ''), 'by', who)
    from ofc_bale_links l
   where ofc_role_of(l.user_id) is not null or l.user_id in (new.chair_id, new.secretary_id)
  on conflict (dedupe_key) do nothing;
  return new;
end $f$;
drop trigger if exists ofc_meetings_staff_outbox on ofc_meetings;
create trigger ofc_meetings_staff_outbox after update on ofc_meetings for each row execute function ofc_meeting_staff_outbox();
