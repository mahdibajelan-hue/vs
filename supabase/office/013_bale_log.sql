-- 013: the history of what the system sent through its Bale bots (the office bot «دفتریار» and the missions bot
-- «ماموریت‌یار»): who it went to, when, what kind and for which record, whether Bale took it. Both bots write one row per
-- message (service role); the recipient's account and name are filled from the bots' link tables by a trigger.
-- Office rows are read by the office (executive, office managers) and the system admin; mission rows by the system admin,
-- the project executives and Administrative Affairs. Idempotent; no begin/commit. Rollback: supabase/execution/rollback/office_013_rollback.sql
create table if not exists bale_log (
  id bigserial primary key,
  bot text not null check (bot in ('office', 'missions')),
  chat_id bigint not null,
  user_id uuid references profiles(id) on delete set null,
  recipient text,
  kind text not null default 'message',
  ref text,
  method text not null default 'sendMessage',
  preview text,
  ok boolean not null default true,
  error text,
  sent_at timestamptz not null default now()
);
create index if not exists bale_log_sent_idx on bale_log (sent_at desc);
create index if not exists bale_log_chat_idx on bale_log (bot, chat_id, sent_at desc);

-- who the chat belongs to: a linked account first (its name from the profile), else the name the person gave the bot
create or replace function bale_log_fill() returns trigger language plpgsql security definer set search_path = public as $f$
declare u uuid; n text;
begin
  if new.user_id is null then
    if new.bot = 'office' then select l.user_id into u from ofc_bale_links l where l.chat_id = new.chat_id limit 1;
    else select l.user_id into u from ms_bale_links l where l.chat_id = new.chat_id limit 1; end if;
    new.user_id := u;
  end if;
  if new.recipient is null or new.recipient = '' then
    if new.user_id is not null then select coalesce(nullif(p.full_name, ''), p.email) into n from profiles p where p.id = new.user_id; end if;
    if n is null and new.bot = 'office' then
      select coalesce(nullif(c.profile->>'name', ''), nullif(c.bale_name, '')) into n from ofc_bale_chats c where c.chat_id = new.chat_id;
    end if;
    new.recipient := coalesce(n, 'چت ' || new.chat_id);
  end if;
  new.preview := left(new.preview, 1200);
  new.error := left(new.error, 400);
  return new;
end $f$;
drop trigger if exists bale_log_fill on bale_log;
create trigger bale_log_fill before insert on bale_log for each row execute function bale_log_fill();

alter table bale_log enable row level security;
drop policy if exists bale_log_read on bale_log;
create policy bale_log_read on bale_log for select to authenticated using (
  is_admin_user()
  or (bot = 'office' and ofc_role() is not null)
  or (bot = 'missions' and (ms_is_manager() or ms_is_admin_affairs()))
);
revoke all on bale_log from anon;
grant select on bale_log to authenticated;
