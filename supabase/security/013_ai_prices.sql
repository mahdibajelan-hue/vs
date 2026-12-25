-- The price list of the AI models: the two that Arvan no longer offers go, the connected one comes in, and the admin can take a model off the list.
-- Gemini 2.5 Flash-Lite is entered at the rate Arvan had for 2.0 Flash, which has the same price at Google: an estimate until the admin writes the panel's own figure.
-- Needs 012. Idempotent; no begin/commit. Undo: rollback/013_ai_prices.sql
delete from ai_prices where model in (ai_model_key('Gemini 2.0 Flash'), ai_model_key('Gemini 2.5 Flash'));
insert into ai_prices (model, label, in_rial, out_rial) values (ai_model_key('Gemini 2.5 Flash-Lite'), 'Gemini 2.5 Flash-Lite', 341, 1365) on conflict (model) do nothing;
create or replace function ai_price_remove(p_model text) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  delete from ai_prices where model = p_model;
end $f$;
revoke all on function ai_price_remove(text) from public, anon, authenticated;
grant execute on function ai_price_remove(text) to authenticated;
notify pgrst, 'reload schema';
