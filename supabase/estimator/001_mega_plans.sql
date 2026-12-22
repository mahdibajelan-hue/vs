-- estimator/001: «طرح‌های جامع» — composite (mega) project estimates. A plan is a chain of facilities priced by the NIOC
-- guide chapters; the facilities, the plan's assumptions and its feasibility inputs are kept as JSON (the engine is in
-- src/modules/estimator/mega). Each person sees their own plans; the system admin sees all. Idempotent.
create table if not exists est_mega_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 200),
  description text,
  inputs jsonb not null default '{}'::jsonb,
  components jsonb not null default '[]'::jsonb,
  fin jsonb not null default '{}'::jsonb,
  /** the last calculated total (USD), for the list */
  total_usd numeric,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table est_mega_plans enable row level security;
drop policy if exists est_mega_plans_select on est_mega_plans;
create policy est_mega_plans_select on est_mega_plans for select to authenticated using (created_by = auth.uid() or is_admin_user());
drop policy if exists est_mega_plans_insert on est_mega_plans;
create policy est_mega_plans_insert on est_mega_plans for insert to authenticated with check (created_by = auth.uid());
drop policy if exists est_mega_plans_update on est_mega_plans;
create policy est_mega_plans_update on est_mega_plans for update to authenticated using (created_by = auth.uid() or is_admin_user()) with check (created_by = auth.uid() or is_admin_user());
drop policy if exists est_mega_plans_delete on est_mega_plans;
create policy est_mega_plans_delete on est_mega_plans for delete to authenticated using (created_by = auth.uid() or is_admin_user());
revoke all on est_mega_plans from anon;
grant select, insert, update, delete on est_mega_plans to authenticated;
drop trigger if exists trg_set_updated_at on est_mega_plans;
create trigger trg_set_updated_at before update on est_mega_plans for each row execute function set_updated_at();
create index if not exists idx_est_mega_plans_owner on est_mega_plans (created_by, updated_at desc);
