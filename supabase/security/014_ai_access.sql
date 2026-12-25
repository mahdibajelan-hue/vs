-- Who may use the outside AI models. For each part of the app the system admin chooses: everybody (as before), or only the people on his list.
--   ai_may      asked by functions/*/ai.ts before anything is sent out (service role): is this part open to this person? The system itself and system admins: always
--   ai_access_look / ai_access_part / ai_access_people   the admin's page «مدیریت کاربران ← هوش مصنوعی»
--   ai_spent    what each person's requests used, part by part: number, tokens, money. Never a text
-- A person without access keeps the built-in tools. Needs 011, 012. Idempotent; no begin/commit. Undo: rollback/014_ai_access.sql.
alter table ai_choice add column if not exists only_listed boolean not null default false;
create table if not exists ai_listed (user_id uuid primary key references profiles (id) on delete cascade, by_user uuid default auth.uid(), at timestamptz not null default now());
create table if not exists ai_spent (day date not null, user_id uuid not null, part text not null, calls int not null default 0, tokens_in bigint not null default 0, tokens_out bigint not null default 0, rial numeric not null default 0, last_at timestamptz not null default now(), primary key (day, user_id, part));
alter table ai_listed enable row level security; alter table ai_spent enable row level security;
revoke all on ai_listed, ai_spent from public, anon, authenticated;

create or replace function ai_may(p_part text, p_user uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select p_user is null or not coalesce((select only_listed from ai_choice where part = p_part), false) or exists (select 1 from ai_listed where user_id = p_user) or coalesce((select is_admin from profiles where id = p_user), false) $f$;
-- the same as before, and for which part
drop function if exists ai_spend(uuid, text, bigint, bigint);
create or replace function ai_spend(p_user uuid, p_model text, p_in bigint, p_out bigint, p_part text default null) returns void language plpgsql security definer set search_path to 'public' as $f$
declare u uuid := coalesce(p_user, '00000000-0000-0000-0000-000000000000'); i bigint := greatest(coalesce(p_in, 0), 0); o bigint := greatest(coalesce(p_out, 0), 0); r numeric := (select (i * p.in_rial + o * p.out_rial) / 1000 from ai_prices p where p.model = ai_model_key(p_model));
begin
  if r is not null then insert into ai_people as a (day, user_id, rial) values (ai_today(), u, r) on conflict (day, user_id) do update set rial = a.rial + excluded.rial; end if;
  if p_part is not null then insert into ai_spent as a (day, user_id, part, calls, tokens_in, tokens_out, rial) values (ai_today(), u, p_part, 1, i, o, coalesce(r, 0))
    on conflict (day, user_id, part) do update set calls = a.calls + 1, tokens_in = a.tokens_in + excluded.tokens_in, tokens_out = a.tokens_out + excluded.tokens_out, rial = a.rial + excluded.rial, last_at = now(); end if;
end $f$;

create or replace function ai_access_look() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return jsonb_build_object('parts', (select coalesce(jsonb_agg(part), '[]') from ai_choice where only_listed), 'listed', (select coalesce(jsonb_agg(user_id), '[]') from ai_listed),
    'everyone', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'title', coalesce(p.position_title, ''), 'admin', coalesce(p.is_admin, false), 'pm', exists (select 1 from master_project_team t where t.user_id = p.id and t.position_key = 'project_manager')) order by p.full_name), '[]') from profiles p where btrim(coalesce(p.full_name, '')) <> ''),
    'spent', (select coalesce(jsonb_agg(x), '[]') from (select user_id id, part, sum(calls) calls, sum(tokens_in + tokens_out) tokens, round(sum(rial)) rial, max(last_at) last_at from ai_spent where day > ai_today() - 30 group by 1, 2) x));
end $f$;
create or replace function ai_access_part(p_part text, p_only boolean) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  insert into ai_choice (part, only_listed, by_user) values (p_part, coalesce(p_only, false), auth.uid()) on conflict (part) do update set only_listed = excluded.only_listed, by_user = excluded.by_user, at = now();
end $f$;
create or replace function ai_access_people(p_users uuid[], p_on boolean) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_on then insert into ai_listed (user_id) select id from profiles where id = any (p_users) on conflict do nothing; else delete from ai_listed where user_id = any (p_users); end if;
end $f$;
revoke all on function ai_may(text, uuid), ai_spend(uuid, text, bigint, bigint, text), ai_access_look(), ai_access_part(text, boolean), ai_access_people(uuid[], boolean) from public, anon, authenticated;
grant execute on function ai_may(text, uuid), ai_spend(uuid, text, bigint, bigint, text) to service_role;
grant execute on function ai_access_look(), ai_access_part(text, boolean), ai_access_people(uuid[], boolean) to authenticated;
notify pgrst, 'reload schema';
