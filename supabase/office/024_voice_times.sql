-- «دستیار جلسه»: how long each step took — telling the voices apart on the device, writing the words down, the analysis and each answer of the
-- model — so a slow meeting can be explained with numbers. Only durations and counts: no words, no names, no sound. Goes with its minutes.
create table if not exists ofc_vc_times (
  id bigint generated always as identity primary key, minutes_id uuid not null references ofc_minutes(id) on delete cascade,
  step text not null check (step in ('split', 'write', 'ask', 'analyse')), at timestamptz not null default now(), ms int not null check (ms >= 0),
  /* split: seconds of sound · write, analyse: turns */ n int not null default 0, note jsonb not null default '{}' check (pg_column_size(note) < 1000));
create index if not exists ofc_vc_times_m on ofc_vc_times (minutes_id, at);
alter table ofc_vc_times enable row level security;
revoke all on ofc_vc_times from public, anon, authenticated;
grant all on ofc_vc_times to service_role;
grant select on ofc_vc_times to authenticated;
grant insert (minutes_id, step, ms, n, note) on ofc_vc_times to authenticated;
drop policy if exists ofc_vc_times_sel on ofc_vc_times;
create policy ofc_vc_times_sel on ofc_vc_times for select to authenticated using (minutes_id in (select ofc_vc_mine(false)));
drop policy if exists ofc_vc_times_ins on ofc_vc_times;
create policy ofc_vc_times_ins on ofc_vc_times for insert to authenticated with check (step = 'split' and minutes_id in (select ofc_vc_mine(true)));
notify pgrst, 'reload schema';
