-- Missions 008 — the money of a mission claim (کلیم هزینه‌های مأموریت اداری).
--
-- Rates are entered once a (Jalali) year in «تنظیمات»: the meal rates are the same everywhere; lodging (hotel,
-- guesthouse, caravan, dormitory, company facility) and one intra-city transfer (home ↔ airport / station, terminal ↔
-- workplace) differ per city. The claim keeps the amounts it was approved with (ms_allowances.amounts / total), so a
-- later change of the rates never rewrites an approved claim, and the per-person report reads them directly.
-- Idempotent; no begin/commit of its own. Rollback: supabase/execution/rollback/missions_008_rollback.sql

create table if not exists ms_rate_years (
  year int primary key check (year between 1390 and 1500),
  breakfast numeric(14) not null default 0 check (breakfast >= 0),
  lunch numeric(14) not null default 0 check (lunch >= 0),
  dinner numeric(14) not null default 0 check (dinner >= 0),
  note text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create table if not exists ms_city_rates (
  year int not null references ms_rate_years(year) on delete cascade,
  city text not null check (btrim(city) <> ''),
  hotel numeric(14) not null default 0 check (hotel >= 0),
  guesthouse numeric(14) not null default 0 check (guesthouse >= 0),
  caravan numeric(14) not null default 0 check (caravan >= 0),
  dormitory numeric(14) not null default 0 check (dormitory >= 0),
  company_facility numeric(14) not null default 0 check (company_facility >= 0),
  transfer numeric(14) not null default 0 check (transfer >= 0),
  primary key (year, city)
);
alter table ms_rate_years enable row level security;
alter table ms_city_rates enable row level security;
drop policy if exists ms_rate_years_sel on ms_rate_years;
create policy ms_rate_years_sel on ms_rate_years for select to authenticated using (true);
drop policy if exists ms_rate_years_write on ms_rate_years;
create policy ms_rate_years_write on ms_rate_years for all to authenticated using (is_admin_user() or ms_is_admin_affairs()) with check (is_admin_user() or ms_is_admin_affairs());
drop policy if exists ms_city_rates_sel on ms_city_rates;
create policy ms_city_rates_sel on ms_city_rates for select to authenticated using (true);
drop policy if exists ms_city_rates_write on ms_city_rates;
create policy ms_city_rates_write on ms_city_rates for all to authenticated using (is_admin_user() or ms_is_admin_affairs()) with check (is_admin_user() or ms_is_admin_affairs());
grant select, insert, update, delete on ms_rate_years, ms_city_rates to authenticated;

alter table ms_allowances add column if not exists amounts jsonb not null default '{}'::jsonb;
alter table ms_allowances add column if not exists total numeric(16);

-- the claim's name in the kartabl: «کلیم هزینه‌های مأموریت اداری»
do $$
declare d text;
begin
  select pg_get_functiondef('my_mission_notifications()'::regprocedure) into d;
  if position('کلیم مأموریت اداری منتظر' in d) > 0 then
    execute replace(d, 'کلیم مأموریت اداری منتظر', 'کلیم هزینه‌های مأموریت اداری منتظر');
  end if;
end $$;
