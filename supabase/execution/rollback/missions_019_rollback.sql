-- rollback of supabase/missions/019_directive_rates.sql: «چادر» back to «خوابگاه», the directive columns and buckets removed
-- (the 1405 year row and its cities stay; their old per-city columns are untouched)
alter table ms_allowances drop constraint if exists ms_allowances_lodging_type_check;
update ms_allowances set lodging_type = 'dormitory' where lodging_type = 'tent';
alter table ms_allowances add constraint ms_allowances_lodging_type_check check (lodging_type in ('hotel', 'company_facility', 'dormitory', 'caravan', 'guesthouse'));
alter table ms_allowances drop column if exists lodging_invoice, drop column if exists invoice_path, drop column if exists home_town, drop column if exists home_km;
alter table ms_city_rates drop column if exists via, drop column if exists group1, drop column if exists island, drop column if exists air, drop column if exists air2,
  drop column if exists rail, drop column if exists rail2, drop column if exists bus, drop column if exists note;
alter table ms_rate_years drop column if exists scheme, drop column if exists lodging_g1_plain, drop column if exists lodging_g1_invoice, drop column if exists lodging_g2_plain,
  drop column if exists lodging_g2_invoice, drop column if exists diff_guesthouse, drop column if exists diff_caravan, drop column if exists diff_tent,
  drop column if exists other_center, drop column if exists other_air, drop column if exists other_ground, drop column if exists per_km,
  drop column if exists island_meal_pct, drop column if exists island_lodging_pct, drop column if exists docs;
drop policy if exists ms_claim_docs_read on storage.objects;
drop policy if exists ms_claim_docs_write on storage.objects;
drop policy if exists ms_rate_docs_read on storage.objects;
drop policy if exists ms_rate_docs_write on storage.objects;
drop policy if exists ms_rate_docs_delete on storage.objects;
