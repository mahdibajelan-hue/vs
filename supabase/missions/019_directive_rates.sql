-- Missions: the company's yearly cost directive as the basis of the claim (first one: 1405, «قابل اجرا از ۱۴۰۵/۱/۱»).
-- A year with scheme = 2 is computed by the directive's tables:
--   • meals: breakfast / lunch / dinner (Kish and Qeshm: + island_meal_pct %)
--   • overnight stay in a hotel: by city group (one / two) and with / without invoice (Kish and Qeshm: group one
--     plus island_lodging_pct % of it); a night in company lodging pays the per-night difference of its kind
--     (guesthouse / caravan / tent)
--   • the fare of a vehicle to and from the airport / railway / bus terminal, per city (and per suburb with the city
--     of its terminal), with the second airport (Imam Khomeini) and a second station; cities not in the table:
--     rule الف (other provincial centres), rule ب (other cities: airport / station-terminal), rule ج (per km from a
--     town outside the city)
-- Years before (scheme = 1) keep their per-city rates and are computed as before.
-- «خوابگاه» becomes «چادر» (the directive's third kind of company lodging).
-- Idempotent; no begin/commit of its own.

alter table ms_rate_years add column if not exists scheme smallint not null default 1;
alter table ms_rate_years add column if not exists lodging_g1_plain numeric(14) not null default 0;
alter table ms_rate_years add column if not exists lodging_g1_invoice numeric(14) not null default 0;
alter table ms_rate_years add column if not exists lodging_g2_plain numeric(14) not null default 0;
alter table ms_rate_years add column if not exists lodging_g2_invoice numeric(14) not null default 0;
alter table ms_rate_years add column if not exists diff_guesthouse numeric(14) not null default 0;
alter table ms_rate_years add column if not exists diff_caravan numeric(14) not null default 0;
alter table ms_rate_years add column if not exists diff_tent numeric(14) not null default 0;
alter table ms_rate_years add column if not exists other_center numeric(14) not null default 0;
alter table ms_rate_years add column if not exists other_air numeric(14) not null default 0;
alter table ms_rate_years add column if not exists other_ground numeric(14) not null default 0;
alter table ms_rate_years add column if not exists per_km numeric(14) not null default 0;
alter table ms_rate_years add column if not exists island_meal_pct numeric(6, 2) not null default 50;
alter table ms_rate_years add column if not exists island_lodging_pct numeric(6, 2) not null default 100;
-- the directive's scanned pages, kept with the year (paths in the «ms-rate-docs» bucket)
alter table ms_rate_years add column if not exists docs text[] not null default '{}';

alter table ms_city_rates add column if not exists via text not null default '';
alter table ms_city_rates add column if not exists group1 boolean not null default false;
alter table ms_city_rates add column if not exists island boolean not null default false;
alter table ms_city_rates add column if not exists air numeric(14) not null default 0;
alter table ms_city_rates add column if not exists air2 numeric(14) not null default 0;
alter table ms_city_rates add column if not exists rail numeric(14) not null default 0;
alter table ms_city_rates add column if not exists rail2 numeric(14) not null default 0;
alter table ms_city_rates add column if not exists bus numeric(14) not null default 0;
alter table ms_city_rates add column if not exists note text not null default '';

-- the traveller's part of the claim: hotel invoice, where they live (a town outside the terminal's city) and its distance
alter table ms_allowances add column if not exists lodging_invoice boolean not null default false;
alter table ms_allowances add column if not exists invoice_path text;
alter table ms_allowances add column if not exists home_town text not null default '';
alter table ms_allowances add column if not exists home_km numeric(6, 1) not null default 0;

-- «خوابگاه» → «چادر»
alter table ms_allowances drop constraint if exists ms_allowances_lodging_type_check;
update ms_allowances set lodging_type = 'tent' where lodging_type = 'dormitory';
alter table ms_allowances add constraint ms_allowances_lodging_type_check check (lodging_type in ('hotel', 'company_facility', 'tent', 'caravan', 'guesthouse'));

-- hotel invoices: a private bucket, «<mission id>/<file>»; who can see the mission can add and read them
insert into storage.buckets (id, name, public, file_size_limit) values ('ms-claim-docs', 'ms-claim-docs', false, 10485760) on conflict (id) do nothing;
drop policy if exists ms_claim_docs_read on storage.objects;
create policy ms_claim_docs_read on storage.objects for select to authenticated using (bucket_id = 'ms-claim-docs' and ms_can_view(ms_path_mission(name)));
drop policy if exists ms_claim_docs_write on storage.objects;
create policy ms_claim_docs_write on storage.objects for insert to authenticated with check (bucket_id = 'ms-claim-docs' and ms_can_view(ms_path_mission(name)));

-- the directive's pages: everyone signed in reads them, the system admin and Administrative Affairs add them
insert into storage.buckets (id, name, public, file_size_limit) values ('ms-rate-docs', 'ms-rate-docs', false, 15728640) on conflict (id) do nothing;
drop policy if exists ms_rate_docs_read on storage.objects;
create policy ms_rate_docs_read on storage.objects for select to authenticated using (bucket_id = 'ms-rate-docs');
drop policy if exists ms_rate_docs_write on storage.objects;
create policy ms_rate_docs_write on storage.objects for insert to authenticated with check (bucket_id = 'ms-rate-docs' and (is_admin_user() or ms_is_admin_affairs()));
drop policy if exists ms_rate_docs_delete on storage.objects;
create policy ms_rate_docs_delete on storage.objects for delete to authenticated using (bucket_id = 'ms-rate-docs' and (is_admin_user() or ms_is_admin_affairs()));

-- ── the 1405 directive (جدول مبالغ قابل پرداخت به کارکنان بابت کرایه وسائط نقلیه، قابل اجرا از ۱۴۰۵/۱/۱ — ۱۴۰۵/ت/م_۳۰۹/۱/۰۴-۱)
-- An existing 1405 is moved to the directive; the city groups an admin has already marked are kept.
insert into ms_rate_years (year, breakfast, lunch, dinner, note) values (1405, 1042400, 2075600, 2075600, 'دستورالعمل ۱۴۰۵ (۱۴۰۵/ت/م_۳۰۹/۱/۰۴-۱)')
on conflict (year) do nothing;
update ms_rate_years set scheme = 2, breakfast = 1042400, lunch = 2075600, dinner = 2075600,
       lodging_g1_plain = 11539500, lodging_g1_invoice = 23045200, lodging_g2_plain = 7963900, lodging_g2_invoice = 15894100,
       diff_guesthouse = 3994400, diff_caravan = 5970700, diff_tent = 7963900,
       other_center = 838842, other_air = 838842, other_ground = 563244, per_km = 83824,
       island_meal_pct = 50, island_lodging_pct = 100,
       note = case when note = '' then 'دستورالعمل ۱۴۰۵ (۱۴۰۵/ت/م_۳۰۹/۱/۰۴-۱)' else note end, updated_at = now()
 where year = 1405 and scheme = 1;

insert into ms_city_rates as c (year, city, via, island, air, air2, rail, rail2, bus, note) values
  (1405, 'اردبیل', '', false, 1567500, 0, 0, 0, 840800, ''),
  (1405, 'اراک', '', false, 840800, 0, 840800, 0, 840800, ''),
  (1405, 'ارومیه', '', false, 1885500, 0, 0, 0, 798500, ''),
  (1405, 'شهرک مهاجران', 'اراک', false, 2320300, 0, 0, 0, 2320300, ''),
  (1405, 'اهواز', '', false, 2400600, 0, 1737400, 0, 2024000, ''),
  (1405, 'اصفهان', '', false, 4800400, 0, 3361000, 0, 3361000, ''),
  (1405, 'شاهین شهر', 'اصفهان', false, 3820800, 0, 3094200, 0, 1540700, ''),
  (1405, 'خمینی شهر', 'اصفهان', false, 3820000, 0, 2320300, 0, 2320300, ''),
  (1405, 'نجف آباد', 'اصفهان', false, 5250700, 0, 3004200, 0, 3004200, ''),
  (1405, 'رفسنجان', '', false, 4293100, 0, 0, 0, 3066400, ''),
  (1405, 'زنجان', '', false, 1567500, 0, 840800, 0, 840800, ''),
  (1405, 'شهرک شهید منتظری', 'اصفهان', false, 3820800, 0, 4494700, 0, 3004200, ''),
  (1405, 'بندرعباس', '', false, 1963100, 0, 1567500, 0, 840800, ''),
  (1405, 'شهرک مروارید', 'بندرعباس', false, 5250700, 0, 4494700, 0, 5250700, ''),
  (1405, 'تبریز', '', false, 2217600, 0, 1178600, 0, 1178600, 'راه‌آهن خاوران ۱٬۵۰۰٬۰۰۰ ریال'),
  (1405, 'تهران', '', false, 5752100, 11235000, 5752100, 0, 5752100, 'فرودگاه دوم: فرودگاه بین‌المللی امام خمینی'),
  (1405, 'شهر ری', 'تهران', false, 5250700, 3820800, 4494700, 0, 4494700, 'فرودگاه دوم: فرودگاه بین‌المللی امام خمینی'),
  (1405, 'خرم آباد', '', false, 1567500, 0, 0, 0, 840800, ''),
  (1405, 'چابهار', '', false, 4494700, 0, 0, 0, 0, ''),
  (1405, 'قشم', '', true, 4494700, 0, 0, 0, 0, ''),
  (1405, 'رشت', '', false, 1198100, 0, 0, 0, 798500, ''),
  (1405, 'کرمان', '', false, 1962400, 0, 1380400, 0, 1217700, ''),
  (1405, 'کرمانشاه', '', false, 1507000, 0, 0, 0, 1504200, ''),
  (1405, 'ساری', '', false, 2320300, 0, 840800, 0, 840800, ''),
  (1405, 'سنندج', '', false, 1217700, 0, 0, 0, 840800, ''),
  (1405, 'شیراز', '', false, 2219300, 0, 2472600, 0, 1178600, ''),
  (1405, 'قزوین', '', false, 0, 0, 840800, 0, 840800, ''),
  (1405, 'قم', '', false, 0, 0, 798500, 0, 1178600, ''),
  (1405, 'کرج', 'تهران', false, 7415000, 9306200, 2638400, 8200800, 2472600, 'فرودگاه دوم: امام خمینی · ایستگاه دوم: راه‌آهن تهران'),
  (1405, 'آبادان', '', false, 1486800, 0, 2601800, 0, 1486800, ''),
  (1405, 'کیش', '', true, 1667800, 0, 0, 0, 0, ''),
  (1405, 'مشهد', '', false, 2219700, 0, 1504200, 0, 1178600, ''),
  (1405, 'گرگان', '', false, 1567500, 0, 840800, 0, 840800, ''),
  (1405, 'همدان', '', false, 1227700, 0, 0, 0, 840800, ''),
  (1405, 'یاسوج', '', false, 1567500, 0, 0, 0, 840800, ''),
  (1405, 'یزد', '', false, 1963100, 0, 1217700, 0, 1217700, '')
on conflict (year, city) do update set via = excluded.via, island = excluded.island or c.island, air = excluded.air, air2 = excluded.air2,
  rail = excluded.rail, rail2 = excluded.rail2, bus = excluded.bus, note = excluded.note;
