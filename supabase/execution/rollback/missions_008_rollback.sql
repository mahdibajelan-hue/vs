-- Rollback of supabase/missions/008_cost_rates_claim_amounts.sql (the stored claim amounts are dropped).
alter table ms_allowances drop column if exists total;
alter table ms_allowances drop column if exists amounts;
drop table if exists ms_city_rates;
drop table if exists ms_rate_years;
