-- missions 015: the mission bot remembers the app's address, so its 07:30 / 20:00 reminders can carry a link that opens
-- the mission's visit plan. The app reports its own address whenever it asks the bot for its status.
-- Idempotent; no begin/commit of its own.
create table if not exists ms_bot_settings (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);
alter table ms_bot_settings enable row level security;
-- no policies: only the bot (service role) reads and writes it
