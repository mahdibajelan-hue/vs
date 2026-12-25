-- Undo of 013_ai_prices.sql.
drop function if exists ai_price_remove(text);
insert into ai_prices (model, label, in_rial, out_rial) values (ai_model_key('Gemini 2.0 Flash'), 'Gemini 2.0 Flash', 341, 1365), (ai_model_key('Gemini 2.5 Flash'), 'Gemini 2.5 Flash', 960, 8000) on conflict (model) do nothing;
notify pgrst, 'reload schema';
