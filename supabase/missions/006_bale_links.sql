-- Missions 006 — the Bale bot (بله): which Farin user is which Bale chat.
--
-- A user links their Bale account once: the app asks for a one-time code (ms_bale_new_code), opens
-- ble.ir/<bot>?start=<code>, the user taps «شروع» in Bale, and the «bale-bot» function reads the bot's updates and
-- stores the chat. The bot token lives only on the server (functions.env: BALE_BOT_TOKEN), never in the database.
-- Idempotent; no begin/commit of its own. Rollback: supabase/execution/rollback/missions_006_rollback.sql

create table if not exists ms_bale_links (
  user_id uuid primary key references profiles(id) on delete cascade,
  chat_id bigint not null,
  bale_name text not null default '',
  linked_at timestamptz not null default now()
);
alter table ms_bale_links enable row level security;
drop policy if exists ms_bale_links_own on ms_bale_links;
create policy ms_bale_links_own on ms_bale_links for select to authenticated using (user_id = auth.uid() or is_admin_user());
drop policy if exists ms_bale_links_unlink on ms_bale_links;
create policy ms_bale_links_unlink on ms_bale_links for delete to authenticated using (user_id = auth.uid());
grant select, delete on ms_bale_links to authenticated;

create table if not exists ms_bale_codes (
  code text primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table ms_bale_codes enable row level security;
-- no policies: only the function (service role) reads the codes

-- a fresh one-time code for the signed-in user (valid 30 minutes; older codes of the user are dropped)
create or replace function ms_bale_new_code()
returns text language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  delete from ms_bale_codes where user_id = auth.uid() or created_at < now() - interval '1 day';
  v := lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into ms_bale_codes (code, user_id) values (v, auth.uid());
  return v;
end $$;
revoke all on function ms_bale_new_code() from public, anon;
grant execute on function ms_bale_new_code() to authenticated;

-- may the signed-in user send this mission's travel cards (to its applicant)?
create or replace function ms_bale_can_send(p_mission uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select ms_can_view(p_mission);
$$;
revoke all on function ms_bale_can_send(uuid) from public, anon;
grant execute on function ms_bale_can_send(uuid) to authenticated;
