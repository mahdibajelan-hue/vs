-- Undo of 012_ai_limits.sql: no limit is kept, and the counts for each person go.
drop function if exists ai_take(uuid), ai_spend(uuid, text, bigint, bigint), ai_limits_look(), ai_limits_save(int, bigint), ai_person_limit_save(uuid, int), ai_price_save(text, numeric, numeric), ai_model_key(text), ai_today();
drop table if exists ai_people, ai_person_limits, ai_prices, ai_limits;
notify pgrst, 'reload schema';
