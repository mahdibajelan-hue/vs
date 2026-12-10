-- 024 — the «پیام‌رسان» channel of notifications and escalation goes to the Bale bot «Issue Tracker».
--
-- * im_bale_links: a user's Bale chat (filled by the im-notify function when the user taps «شروع» on the bot with
--   their one-time code). Each user reads only their own row; the chat id is never shown to others.
-- * im_bale_codes: one-time link codes (30 minutes); read and written only by the server (no policy).
-- * im_bale_new_code() / im_bale_unlink(): what the «اتصال به بله» card of «اعلان و تشدید» calls.
-- * every rule of the issues module now also sends to the messenger (a person receives it only after linking Bale,
--   which switches their «پیام‌رسان» preference on; the admin can take it off a rule in the same page).
-- * an admin may change a rule's channels (until now they could only switch a rule on or off).
-- Idempotent. Rollback: rollback/024_bale_messenger.sql

create table if not exists im_bale_links (
  user_id uuid primary key references profiles (id) on delete cascade,
  chat_id bigint not null,
  bale_name text not null default '',
  linked_at timestamptz not null default now()
);
alter table im_bale_links enable row level security;
drop policy if exists im_bale_links_own on im_bale_links;
create policy im_bale_links_own on im_bale_links for select to authenticated using (user_id = (select auth.uid()) or is_admin_user());
grant select on im_bale_links to authenticated;

create table if not exists im_bale_codes (
  code text primary key,
  user_id uuid not null references profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table im_bale_codes enable row level security;
revoke all on im_bale_codes from anon, authenticated;

create or replace function im_bale_new_code() returns text
language plpgsql volatile security definer set search_path = public as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  delete from im_bale_codes where user_id = auth.uid() or created_at < now() - interval '1 day';
  c := 'it' || replace(gen_random_uuid()::text, '-', '');
  c := substr(c, 1, 18);
  insert into im_bale_codes (code, user_id) values (c, auth.uid());
  return c;
end $$;
revoke all on function im_bale_new_code() from public, anon;
grant execute on function im_bale_new_code() to authenticated;

create or replace function im_bale_unlink() returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  delete from im_bale_links where user_id = auth.uid();
  update im_notif_prefs set messenger = false, updated_at = now() where user_id = auth.uid();
end $$;
revoke all on function im_bale_unlink() from public, anon;
grant execute on function im_bale_unlink() to authenticated;

update im_notif_rules set channels = channels || '{messenger}'::text[]
where scope = 'issues' and not ('messenger' = any (channels));

-- the admin edits a rule's channels from the page (in-app always stays)
create or replace function im_set_rule_channels(p_key text, p_channels text[]) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not is_admin_user() then raise exception 'admin_only'; end if;
  update im_notif_rules
     set channels = array(select distinct c from unnest(array['in_app'] || coalesce(p_channels, '{}')) c
                          where c in ('in_app', 'email', 'sms', 'push', 'messenger') order by 1)
   where key = p_key;
end $$;
revoke all on function im_set_rule_channels(text, text[]) from public, anon;
grant execute on function im_set_rule_channels(text, text[]) to authenticated;
