-- Minutes paper: the saved sample signatures (user_signatures) of the people who approved a set of minutes, for anyone
-- who may see those minutes. Only approvals are shown: the chair once he approved (the minutes are past his step),
-- every other participant whose own approval is recorded. Externals sign the printed copy by hand.
-- Also: an office meeting knows its minutes (one set per meeting), so the meeting can open them.
-- Idempotent; no begin/commit of its own. Rollback: supabase/execution/rollback/office_010_rollback.sql

create or replace function ofc_mn_signatures(p_minutes uuid) returns table (user_id uuid, image text)
language sql stable security definer set search_path = public as $f$
  select p.user_id, s.image
    from ofc_minutes m
    join ofc_minutes_people p on p.minutes_id = m.id and p.user_id is not null
    join user_signatures s on s.user_id = p.user_id
   where m.id = p_minutes and ofc_mn_can_see(m.id) and m.deleted_at is null
     and (p.sign_state = 'approved' or (p.user_id = m.chair_id and m.status in ('signing', 'final')))
$f$;
revoke execute on function ofc_mn_signatures(uuid) from public, anon;
grant execute on function ofc_mn_signatures(uuid) to authenticated;

-- the minutes made from an office meeting (the meeting's page opens them instead of starting a second set)
create unique index if not exists ofc_minutes_office_meeting_uq on ofc_minutes (office_meeting_id)
  where office_meeting_id is not null and deleted_at is null and status <> 'cancelled';
