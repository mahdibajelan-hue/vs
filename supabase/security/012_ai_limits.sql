-- How much of the outside AI models may be used: requests a day for each person, and money for everybody together in the last 30 days.
-- Set by the system admin in «مدیریت کاربران ← هوش مصنوعی». Kept: how many requests and how much money each person's requests cost — never a text.
--   ai_take   before a request (functions/*/ai.ts, service role): counts it, or says which limit is reached · ai_spend   after the answer: its tokens in money
-- Prices are in rials for 1000 tokens, as Arvan's panel shows them. Idempotent; no begin/commit. Undo: rollback/012_ai_limits.sql
create table if not exists ai_limits (id int primary key default 1 check (id = 1), person_day int not null default 20 check (person_day between 0 and 10000), total_rial bigint not null default 5000000 check (total_rial >= 0));
insert into ai_limits (id) values (1) on conflict do nothing;
create table if not exists ai_prices (model text primary key, label text not null, in_rial numeric not null check (in_rial >= 0), out_rial numeric not null check (out_rial >= 0));
create table if not exists ai_person_limits (user_id uuid primary key references profiles (id) on delete cascade, person_day int not null check (person_day between 0 and 10000));
create table if not exists ai_people (day date not null, user_id uuid not null, calls int not null default 0, rial numeric not null default 0, primary key (day, user_id));   -- the zero id: the system itself (a voice message to the bot)
alter table ai_limits enable row level security; alter table ai_prices enable row level security; alter table ai_person_limits enable row level security; alter table ai_people enable row level security;
revoke all on ai_limits, ai_prices, ai_person_limits, ai_people from public, anon, authenticated;
-- «google/gemini-2.5-flash», «Gemini-2.5-Flash» and «Google: Gemini 2.5 Flash» are one model
create or replace function ai_model_key(p text) returns text language sql immutable set search_path to 'public' as $f$ select regexp_replace(regexp_replace(lower(coalesce(p, '')), '^(.*/|google: *)', ''), '[^a-z0-9]', '', 'g') $f$;
insert into ai_prices (model, label, in_rial, out_rial) values (ai_model_key('Gemini 2.0 Flash'), 'Gemini 2.0 Flash', 341, 1365), (ai_model_key('Gemini 2.5 Flash'), 'Gemini 2.5 Flash', 960, 8000), (ai_model_key('Gemini 2.5 Pro'), 'Gemini 2.5 Pro', 4000, 32000) on conflict (model) do nothing;
create or replace function ai_today() returns date language sql stable as $f$ select (now() at time zone 'Asia/Tehran')::date $f$;

create or replace function ai_take(p_user uuid) returns text language plpgsql security definer set search_path to 'public' as $f$
declare l ai_limits; u uuid := coalesce(p_user, '00000000-0000-0000-0000-000000000000'); v_max int; n int;
begin
  select * into l from ai_limits where id = 1;
  if (select coalesce(sum(rial), 0) from ai_people where day > ai_today() - 30) >= l.total_rial then return 'limit_total'; end if;
  v_max := case when p_user is null then null else coalesce((select person_day from ai_person_limits where user_id = p_user), l.person_day) end;
  if v_max = 0 then return 'limit_person'; end if;
  -- one statement, so two requests at the same moment cannot both take the last place
  insert into ai_people as a (day, user_id, calls) values (ai_today(), u, 1) on conflict (day, user_id) do update set calls = a.calls + 1 where v_max is null or a.calls < v_max returning calls into n;
  return case when n is null then 'limit_person' end;
end $f$;
create or replace function ai_spend(p_user uuid, p_model text, p_in bigint, p_out bigint) returns void language sql security definer set search_path to 'public' as $f$
  insert into ai_people as a (day, user_id, rial) select ai_today(), coalesce(p_user, '00000000-0000-0000-0000-000000000000'), (greatest(coalesce(p_in, 0), 0) * p.in_rial + greatest(coalesce(p_out, 0), 0) * p.out_rial) / 1000 from ai_prices p where p.model = ai_model_key(p_model)
  on conflict (day, user_id) do update set rial = a.rial + excluded.rial $f$;

create or replace function ai_limits_look() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return (select jsonb_build_object('person_day', l.person_day, 'total_rial', l.total_rial, 'spent_rial', (select coalesce(round(sum(rial)), 0) from ai_people where day > ai_today() - 30),
    'prices', (select coalesce(jsonb_agg(to_jsonb(p) order by p.out_rial), '[]') from ai_prices p),
    'people', (select coalesce(jsonb_agg(x order by x.rial desc, x.calls desc), '[]') from (select i.user_id id, coalesce(f.full_name, 'سامانه (پیام صوتی بله)') as name, i.today, i.calls, round(i.rial) rial, z.person_day own from (
        select user_id, coalesce(sum(calls) filter (where day = ai_today()), 0) today, sum(calls) calls, sum(rial) rial from (select user_id, day, calls, rial from ai_people where day > ai_today() - 30 union all select user_id, ai_today(), 0, 0 from ai_person_limits) k group by user_id) i
        left join profiles f on f.id = i.user_id left join ai_person_limits z on z.user_id = i.user_id) x)) from ai_limits l where l.id = 1);
end $f$;
create or replace function ai_limits_save(p_person_day int, p_total_rial bigint) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  update ai_limits set person_day = p_person_day, total_rial = p_total_rial where id = 1;
end $f$;
-- a person's own number instead of the general one; empty: back to the general one
create or replace function ai_person_limit_save(p_user uuid, p_day int) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_day is null then delete from ai_person_limits where user_id = p_user; else insert into ai_person_limits (user_id, person_day) values (p_user, p_day) on conflict (user_id) do update set person_day = excluded.person_day; end if;
end $f$;
create or replace function ai_price_save(p_label text, p_in numeric, p_out numeric) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if ai_model_key(p_label) = '' or p_in is null or p_out is null then raise exception 'price_invalid'; end if;
  insert into ai_prices (model, label, in_rial, out_rial) values (ai_model_key(p_label), left(btrim(p_label), 80), p_in, p_out) on conflict (model) do update set in_rial = excluded.in_rial, out_rial = excluded.out_rial;
end $f$;
revoke all on function ai_take(uuid), ai_spend(uuid, text, bigint, bigint), ai_limits_look(), ai_limits_save(int, bigint), ai_person_limit_save(uuid, int), ai_price_save(text, numeric, numeric) from public, anon, authenticated;
grant execute on function ai_take(uuid), ai_spend(uuid, text, bigint, bigint) to service_role;
grant execute on function ai_limits_look(), ai_limits_save(int, bigint), ai_person_limit_save(uuid, int), ai_price_save(text, numeric, numeric) to authenticated;
notify pgrst, 'reload schema';
