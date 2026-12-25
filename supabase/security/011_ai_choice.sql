-- Which of the connected models each part of the app uses, chosen by the system admin in «مدیریت کاربران ← هوش مصنوعی»:
--   auto (light work to the light model, hard work to the strong one) · light · strong · off (nothing of that part leaves the server).
-- The models themselves (address, key, name) are secrets of the server (deploy/server/ai-setup.sh). Idempotent; no begin/commit. Undo: rollback/011_ai_choice.sql
create table if not exists ai_choice (
  part text primary key check (part in ('letters','review','issues','missions','reports','execution','competency')),
  use_model text not null default 'auto' check (use_model in ('auto','light','strong','off')), by_user uuid default auth.uid(), at timestamptz not null default now()
);
alter table ai_choice enable row level security;
revoke all on ai_choice from public, anon, authenticated;
create or replace function ai_choice_set(p_part text, p_use text) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  insert into ai_choice (part, use_model, by_user) values (p_part, p_use, auth.uid()) on conflict (part) do update set use_model = excluded.use_model, by_user = excluded.by_user, at = now();
end $f$;
create or replace function ai_choices() returns jsonb language sql stable security definer set search_path to 'public' as $f$ select coalesce((select jsonb_object_agg(part, use_model) from ai_choice), '{}') $f$;
revoke all on function ai_choice_set(text, text), ai_choices() from public, anon, authenticated;
grant execute on function ai_choice_set(text, text) to authenticated;
grant execute on function ai_choices() to service_role;
notify pgrst, 'reload schema';
