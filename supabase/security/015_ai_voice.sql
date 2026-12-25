-- Speech to text for a long talk. A talk is sent in pieces, one for each pause, so a piece may not count as a whole request of the day:
--   ai_take_voice   before each piece (functions/*/ai.ts, service role): the money of everybody, and twenty pieces for each request a person has a day
--                   (20 requests: 400 pieces, well over an hour of speech). A person whose number is 0 has no voice either.
-- What a piece costs is counted by ai_spend under «voice». Needs 012, 014. Idempotent; no begin/commit. Undo: rollback/015_ai_voice.sql.
create or replace function ai_take_voice(p_user uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select case when (select coalesce(sum(rial), 0) from ai_people where day > ai_today() - 30) >= l.total_rial then 'limit_total'
    when p_user is not null and coalesce((select calls from ai_spent where day = ai_today() and user_id = p_user and part = 'voice'), 0) >= 20 * coalesce((select person_day from ai_person_limits where user_id = p_user), l.person_day) then 'limit_person' end
  from ai_limits l where l.id = 1 $f$;
revoke all on function ai_take_voice(uuid) from public, anon, authenticated;
grant execute on function ai_take_voice(uuid) to service_role;
notify pgrst, 'reload schema';
