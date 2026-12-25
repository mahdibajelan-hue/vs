-- Undo of 014_ai_access.sql: every part is open to everybody again (within the limits of 012), and what was used part by part is forgotten.
drop function if exists ai_access_people(uuid[], boolean);
drop function if exists ai_access_part(text, boolean);
drop function if exists ai_access_look();
drop function if exists ai_may(text, uuid);
drop function if exists ai_spend(uuid, text, bigint, bigint, text);
create or replace function ai_spend(p_user uuid, p_model text, p_in bigint, p_out bigint) returns void language sql security definer set search_path to 'public' as $f$
  insert into ai_people as a (day, user_id, rial) select ai_today(), coalesce(p_user, '00000000-0000-0000-0000-000000000000'), (greatest(coalesce(p_in, 0), 0) * p.in_rial + greatest(coalesce(p_out, 0), 0) * p.out_rial) / 1000 from ai_prices p where p.model = ai_model_key(p_model)
  on conflict (day, user_id) do update set rial = a.rial + excluded.rial $f$;
revoke all on function ai_spend(uuid, text, bigint, bigint) from public, anon, authenticated;
grant execute on function ai_spend(uuid, text, bigint, bigint) to service_role;
drop table if exists ai_spent, ai_listed;
alter table ai_choice drop column if exists only_listed;
notify pgrst, 'reload schema';
