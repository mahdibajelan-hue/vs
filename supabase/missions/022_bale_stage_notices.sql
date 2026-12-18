-- Missions 022: every stage change of a mission goes to Bale through the missions bot («ماموریت‌یار»): to the requester,
-- to Administrative Affairs and to the project executive (the mission's approver and everyone with the executive role).
-- The bot's timer reads ms_events and marks each event here once, so a notice is never sent twice.
-- Idempotent; no begin/commit of its own. Rollback: supabase/execution/rollback/missions_022_rollback.sql
create table if not exists ms_bale_event_sent (
  event_id uuid primary key references ms_events(id) on delete cascade,
  sent_at timestamptz not null default now()
);
alter table ms_bale_event_sent enable row level security;
-- only the bot (service role) reads and writes it; no policy for signed-in users
revoke all on ms_bale_event_sent from anon, authenticated;
create index if not exists ms_events_created_idx on ms_events (created_at desc);
