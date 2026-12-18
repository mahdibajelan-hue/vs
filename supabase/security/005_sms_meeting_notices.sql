-- SMS notices of the office: a short «جلسه هماهنگ شد؛ جزئیات در بله» to each invitee with a mobile number once the
-- meeting is confirmed, and a reminder N minutes before it (sec_settings.sms_reminder_minutes). Only when the admin
-- turned the SMS panel and that use on. The sms function sends what is due (called every minute by the office tick).
--   sms_outbox       what is to be sent; one row per invitee, kind and meeting time (a moved meeting queues anew,
--                    a cancelled or moved one's unsent rows are skipped at send time)
--   ofc_sms_queue()  fills the outbox for confirmed meetings still ahead (idempotent; dedupe_key)
-- Idempotent; no begin/commit.

create table if not exists sms_outbox (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('meeting_confirmed', 'meeting_reminder')),
  phone text not null,
  meeting_id uuid references ofc_meetings (id) on delete cascade,
  payload jsonb not null default '{}',
  due_at timestamptz not null default now(),
  dedupe_key text not null unique,
  sent_at timestamptz,
  skipped text,
  created_at timestamptz not null default now()
);
create index if not exists sms_outbox_due on sms_outbox (due_at) where sent_at is null and skipped is null;
alter table sms_outbox enable row level security; -- the sms function (service role) only

create or replace function ofc_sms_queue() returns int
language plpgsql security definer set search_path = public as $$
declare s sec_settings; n int := 0; k int;
begin
  select * into s from sec_settings where id = 1;
  if not s.sms_enabled then return 0; end if;
  if coalesce((s.sms_uses ->> 'meeting_confirmed')::boolean, false) then
    insert into sms_outbox (kind, phone, meeting_id, payload, due_at, dedupe_key)
    select 'meeting_confirmed', i.phone, m.id,
           jsonb_build_object('name', i.name, 'title', case when m.confidential then '' else m.title end, 'starts_at', m.starts_at, 'location', m.location),
           now(), 'smc-' || i.id || '-' || extract(epoch from m.starts_at)::bigint
      from ofc_meetings m join ofc_invites i on i.meeting_id = m.id
     where m.status = 'confirmed' and m.starts_at > now() + interval '15 minutes' and coalesce(i.phone, '') <> ''
    on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end if;
  if coalesce((s.sms_uses ->> 'meeting_reminder')::boolean, false) then
    insert into sms_outbox (kind, phone, meeting_id, payload, due_at, dedupe_key)
    select 'meeting_reminder', i.phone, m.id,
           jsonb_build_object('name', i.name, 'title', case when m.confidential then '' else m.title end, 'starts_at', m.starts_at, 'location', m.location),
           m.starts_at - make_interval(mins => s.sms_reminder_minutes), 'smr-' || i.id || '-' || extract(epoch from m.starts_at)::bigint
      from ofc_meetings m join ofc_invites i on i.meeting_id = m.id
     where m.status = 'confirmed' and m.starts_at > now() and coalesce(i.phone, '') <> ''
       and m.starts_at - make_interval(mins => s.sms_reminder_minutes) > now() - interval '10 minutes'
    on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end if;
  return n;
end $$;
revoke all on function ofc_sms_queue() from public, anon, authenticated;
