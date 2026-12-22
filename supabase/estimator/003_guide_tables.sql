-- estimator/003: editable guide tables. The NIOC estimating guide's tables live in the app (mega/guide.ts) as seed
-- values; an admin can change any number of them here when a new edition comes out or a value needs correcting.
-- One row per table group (e.g. 'CH1', 'CH4_GAS'): data is a map of path -> number (or null), applied over the seed.
-- Everyone signed in reads; only admins write. Idempotent.
create table if not exists est_guide_tables (
  key text primary key,
  data jsonb not null default '{}'::jsonb,
  note text,
  updated_by uuid references auth.users(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table est_guide_tables enable row level security;
drop policy if exists est_guide_tables_select on est_guide_tables;
create policy est_guide_tables_select on est_guide_tables for select to authenticated using (true);
drop policy if exists est_guide_tables_write on est_guide_tables;
create policy est_guide_tables_write on est_guide_tables for all to authenticated using (is_admin_user()) with check (is_admin_user());
revoke all on est_guide_tables from anon;
grant select, insert, update, delete on est_guide_tables to authenticated;
