-- «ندا»: one Bale bot for all of Farin (missions, the executive's office, issues and actions, account codes).
-- The missions bot is the base: ms_bale_links becomes the single link of a user to Bale. The office's and the issues'
-- link tables become views of it (writes through them land in ms_bale_links), so every SQL function that reads them
-- keeps working; the old rows are kept as *_legacy for the farewell message of the retired bots, which carries a
-- personal one-tap link to «ندا» (a code valid for 30 days).
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/bale_001_rollback.sql

-- codes: an expiry of their own (the farewell codes live 30 days; the app's codes 30 minutes as before)
alter table ms_bale_codes add column if not exists expires_at timestamptz;
create or replace function ms_bale_new_code() returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  delete from ms_bale_codes where user_id = auth.uid() or coalesce(expires_at, created_at + interval '1 day') < now();
  v := lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into ms_bale_codes (code, user_id) values (v, auth.uid());
  return v;
end $$;

-- a one-tap link code for someone linked to a retired bot (the server only)
create or replace function neda_farewell_code(p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  select code into v from ms_bale_codes where user_id = p_user and expires_at > now() + interval '1 day' limit 1;
  if v is not null then return v; end if;
  v := lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into ms_bale_codes (code, user_id, expires_at) values (v, p_user, now() + interval '30 days');
  return v;
end $$;
revoke execute on function neda_farewell_code(uuid) from public, anon, authenticated;

-- the office's and the issues' links: views of the one link (their old rows kept for the farewell)
do $$ begin
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'ofc_bale_links' and c.relkind = 'r') then
    alter table ofc_bale_links rename to ofc_bale_links_legacy;
  end if;
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'im_bale_links' and c.relkind = 'r') then
    alter table im_bale_links rename to im_bale_links_legacy;
  end if;
end $$;
alter table if exists ofc_bale_links_legacy add column if not exists farewell_at timestamptz;
alter table if exists im_bale_links_legacy add column if not exists farewell_at timestamptz;
create or replace view ofc_bale_links with (security_invoker = true) as select user_id, chat_id, bale_name, linked_at from ms_bale_links;
create or replace view im_bale_links with (security_invoker = true) as select user_id, chat_id, bale_name, linked_at from ms_bale_links;
grant select on ofc_bale_links, im_bale_links to authenticated;

-- linking Bale is asking for its alerts: the issues' «پیام‌رسان» channel goes on (as the issues bot did when linking)
create or replace function neda_link_prefs() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if to_regclass('public.im_notif_prefs') is null then return new; end if;
  if exists (select 1 from im_notif_prefs where user_id = new.user_id) then
    update im_notif_prefs set messenger = true, updated_at = now() where user_id = new.user_id and not messenger;
  else
    insert into im_notif_prefs (user_id, messenger) values (new.user_id, true) on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists trg_neda_link_prefs on ms_bale_links;
create trigger trg_neda_link_prefs after insert on ms_bale_links for each row execute function neda_link_prefs();

-- who is linked now gets the issues' alerts in Bale unless he had chosen otherwise while linked to the old bot
do $$ begin
  if to_regclass('public.im_notif_prefs') is not null then
    insert into im_notif_prefs (user_id, messenger)
      select l.user_id, true from ms_bale_links l where not exists (select 1 from im_notif_prefs p where p.user_id = l.user_id)
    on conflict do nothing;
    update im_notif_prefs p set messenger = true, updated_at = now()
     where not p.messenger and exists (select 1 from ms_bale_links l where l.user_id = p.user_id)
       and not exists (select 1 from im_bale_links_legacy x where x.user_id = p.user_id);
  end if;
end $$;
