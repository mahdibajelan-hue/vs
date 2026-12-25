-- A letter sent to somebody who has no account here: a link of his own, opened with a code, and the record of it.
--   cor_contacts      the address book of the letters, by project: name, position, organisation, email, mobile, fax
--   cor_sends         one row for each person a letter was sent to: his link (token), how he proves himself (way: a code by sms or email, or a passcode he is told
--                     by the sender), until when it works, when he opened it and when he confirmed having received it
--   cor_send_tries    each time it was handed to a channel, and whether the channel took it
--   cor_receipts      out_sent · out_open · out_ack join the letter's record (and so the chain of the trust centre and the certificate of delivery)
-- The page of the recipient speaks only with functions/cor-send, which alone may call the functions marked «service». Needs 009, 011, 015, esign/001.
-- Idempotent; no begin/commit. Undo: rollback/016_outside.sql.
create table if not exists cor_contacts (
  id uuid primary key default gen_random_uuid(), project_id uuid references master_projects (id) on delete cascade, honor text not null default '', name text not null default '', title text not null default '', org text not null default '',
  email text not null default '', phone text not null default '', fax text not null default '', by_user uuid default auth.uid(), updated_at timestamptz not null default now(), check (name <> '' or org <> '')
);
create unique index if not exists cor_contacts_one on cor_contacts (coalesce(project_id, '00000000-0000-0000-0000-000000000000'), lower(name), lower(org));
create table if not exists cor_sends (
  id uuid primary key default gen_random_uuid(), letter_id uuid not null references cor_letters (id) on delete cascade, token text not null unique, honor text not null default '', name text not null default '', title text not null default '', org text not null default '',
  email text not null default '', phone text not null default '', way text not null check (way in ('sms','email','pin')), pin_hash text, pin_tries int not null default 0, attach boolean not null default false,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(), expires_at timestamptz not null, revoked_at timestamptz, opened_at timestamptz, opens int not null default 0, last_open timestamptz, ack_at timestamptz, ack_name text
);
create index if not exists cor_sends_letter on cor_sends (letter_id, created_at);
create table if not exists cor_send_tries (id bigint generated always as identity primary key, send_id uuid not null references cor_sends (id) on delete cascade, channel text not null check (channel in ('email','sms','link')), target text not null default '', ok boolean not null, error text, at timestamptz not null default now(), by_user uuid);
create index if not exists cor_send_tries_send on cor_send_tries (send_id, id);
create table if not exists cor_send_codes (id bigint generated always as identity primary key, send_id uuid not null references cor_sends (id) on delete cascade, hash text not null, expires_at timestamptz not null, attempts int not null default 0, used_at timestamptz, created_at timestamptz not null default now());
create table if not exists cor_send_sessions (hash text primary key, send_id uuid not null references cor_sends (id) on delete cascade, until timestamptz not null);
alter table cor_contacts enable row level security; alter table cor_sends enable row level security; alter table cor_send_tries enable row level security; alter table cor_send_codes enable row level security; alter table cor_send_sessions enable row level security;
revoke all on cor_contacts, cor_sends, cor_send_tries, cor_send_codes, cor_send_sessions from public, anon, authenticated;
alter table cor_receipts drop constraint if exists cor_receipts_kind_check;
alter table cor_receipts add constraint cor_receipts_kind_check check (kind in ('issued','registered','delivered','opened','file','ack','proof','answer','out_sent','out_open','out_ack'));

-- the writers of the project's letters, and the one who signed this one
create or replace function cor_out_may(p_letter uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from cor_letters l where l.id = p_letter and cor_sees(l.id) and (l.signer_id = auth.uid() or cor_can(l.project_id, 'write'))) $f$;
create or replace function cor_out_log(s cor_sends, p_kind text, p_detail jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters; v bigint; v_at timestamptz; d jsonb := jsonb_strip_nulls(jsonb_build_object('send', s.id, 'to', concat_ws('، ', nullif(btrim(concat_ws(' ', nullif(s.honor, ''), nullif(s.name, ''))), ''), nullif(s.title, ''), nullif(s.org, ''))) || p_detail);
begin
  select * into l from cor_letters where id = s.letter_id;
  v := esg_log(null, null, 'cor_' || p_kind, jsonb_build_object('letter', l.id, 'no', l.no, 'code', l.code, 'print', cor_print(l), 'file', l.file_sha) || d);
  select at into v_at from esg_events where id = v;
  insert into cor_receipts (letter_id, kind, user_id, name, title, at, detail, event_id) values (l.id, p_kind, case when p_kind = 'out_sent' then auth.uid() end, coalesce(nullif(s.name, ''), s.org), concat_ws('، ', nullif(s.title, ''), nullif(s.org, '')), v_at, d, v);
end $f$;
create or replace function cor_mask(p text) returns text language sql immutable set search_path to 'public' as $f$ select case when p like '%@%' then regexp_replace(p, '^(.{1,2}).*(@.*)$', '\1***\2') when p <> '' then left(p, 4) || '***' || right(p, 3) else '' end $f$;
create or replace function cor_pin_new(p_id uuid) returns text language plpgsql security definer set search_path to 'public' as $f$
declare v text := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
begin update cor_sends set pin_hash = esg_sha256(p_id || ':' || v), pin_tries = 0 where id = p_id; return v; end $f$;

create or replace function cor_out_look(p_letter uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare v_may boolean := cor_out_may(p_letter); l cor_letters;
begin
  if not cor_sees(p_letter) then raise exception 'not_found'; end if;
  select * into l from cor_letters where id = p_letter;
  return jsonb_build_object('may', v_may,
    'sends', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'honor', s.honor, 'name', s.name, 'title', s.title, 'org', s.org, 'email', case when v_may then s.email else cor_mask(s.email) end, 'phone', case when v_may then s.phone else cor_mask(s.phone) end, 'way', s.way,
        'token', case when v_may then s.token end, 'created_at', s.created_at, 'expires_at', s.expires_at, 'revoked_at', s.revoked_at, 'opened_at', s.opened_at, 'opens', s.opens, 'ack_at', s.ack_at, 'ack_name', s.ack_name,
        'tries', coalesce((select jsonb_agg(jsonb_build_object('channel', t.channel, 'ok', t.ok, 'at', t.at, 'error', t.error) order by t.id) from cor_send_tries t where t.send_id = s.id), '[]')) order by s.created_at) from cor_sends s where s.letter_id = p_letter), '[]'),
    'contacts', case when v_may then coalesce((select jsonb_agg(to_jsonb(c) - 'by_user' - 'project_id' order by c.updated_at desc) from (select * from cor_contacts where project_id is not distinct from l.project_id order by updated_at desc limit 300) c), '[]') else '[]'::jsonb end);
end $f$;
create or replace function cor_out_new(p_letter uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters; s cor_sends; k text; v jsonb := '{}'; v_pin text; v_days int := coalesce((p->>'days')::int, 30);
begin
  select * into l from cor_letters where id = p_letter;
  if l.id is null or not cor_out_may(p_letter) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if l.dir <> 'out' or l.status <> 'issued' or l.file_path is null then raise exception 'letter_locked'; end if;
  foreach k in array array['honor','name','title','org','email','phone','fax'] loop v := v || jsonb_build_object(k, left(btrim(coalesce(p->>k, '')), 160)); end loop;
  if v->>'name' = '' and v->>'org' = '' then raise exception 'outside_name'; end if;
  if v->>'email' <> '' and v->>'email' !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]{2,}$' then raise exception 'outside_email'; end if;
  if v->>'phone' <> '' and v->>'phone' !~ '^09[0-9]{9}$' then raise exception 'outside_phone'; end if;
  if coalesce(p->>'way', '') not in ('sms','email','pin') or (p->>'way' = 'sms' and v->>'phone' = '') or (p->>'way' = 'email' and v->>'email' = '') then raise exception 'outside_way'; end if;
  if v_days not between 1 and 180 or (select count(*) from cor_sends where letter_id = p_letter) >= 60 then raise exception 'outside_limit'; end if;
  insert into cor_sends (letter_id, token, honor, name, title, org, email, phone, way, attach, expires_at)
    values (p_letter, translate(encode(extensions.gen_random_bytes(16), 'base64'), '+/=', 'Aa'), v->>'honor', v->>'name', v->>'title', v->>'org', v->>'email', v->>'phone', p->>'way', coalesce((p->>'attach')::boolean, false) and not l.secret, now() + make_interval(days => v_days)) returning * into s;
  if s.way = 'pin' then v_pin := cor_pin_new(s.id); insert into cor_send_tries (send_id, channel, ok, by_user) values (s.id, 'link', true, auth.uid()); perform cor_out_log(s, 'out_sent', '{"way":"link"}'); end if;
  insert into cor_contacts (project_id, honor, name, title, org, email, phone, fax) values (l.project_id, v->>'honor', v->>'name', v->>'title', v->>'org', v->>'email', v->>'phone', v->>'fax')
    on conflict (coalesce(project_id, '00000000-0000-0000-0000-000000000000'), lower(name), lower(org)) do update set honor = excluded.honor, title = excluded.title, email = coalesce(nullif(excluded.email, ''), cor_contacts.email), phone = coalesce(nullif(excluded.phone, ''), cor_contacts.phone), fax = coalesce(nullif(excluded.fax, ''), cor_contacts.fax), by_user = auth.uid(), updated_at = now();
  return jsonb_build_object('id', s.id, 'token', s.token, 'pin', v_pin);
end $f$;
create or replace function cor_out_step(p_id uuid, p_step text) returns text language plpgsql security definer set search_path to 'public' as $f$
declare s cor_sends;
begin
  select * into s from cor_sends where id = p_id for update;
  if s.id is null or not cor_out_may(s.letter_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_step = 'revoke' then update cor_sends set revoked_at = coalesce(revoked_at, now()) where id = p_id; delete from cor_send_sessions where send_id = p_id; return null; end if;
  if p_step = 'pin' and s.revoked_at is null then update cor_sends set way = 'pin' where id = p_id; return cor_pin_new(p_id); end if;
  raise exception 'not_allowed' using errcode = '42501';
end $f$;
create or replace function cor_contact_remove(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not exists (select 1 from cor_contacts c where c.id = p_id and cor_can(c.project_id, 'write')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  delete from cor_contacts where id = p_id;
end $f$;

-- ───────────── service: called by functions/cor-send only
-- what the sender's side needs to hand it to a channel; the caller has been checked by cor_out_may
create or replace function cor_out_send_data(p_id uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('id', s.id, 'letter', l.id, 'token', s.token, 'name', btrim(concat_ws(' ', nullif(s.honor, ''), nullif(s.name, ''))), 'org', s.org, 'email', s.email, 'phone', s.phone, 'way', s.way, 'attach', s.attach, 'live', s.revoked_at is null and s.expires_at > now() and l.status = 'issued', 'until', s.expires_at,
    'no', l.no, 'date', l.letter_date, 'subject', case when l.secret then null else l.subject end, 'secret', l.secret, 'bucket', l.file_bucket, 'file', l.file_path, 'recent', (select count(*) from cor_send_tries t where t.send_id = s.id and t.channel <> 'link' and t.at > now() - interval '1 hour'))
  from cor_sends s join cor_letters l on l.id = s.letter_id where s.id = p_id $f$;
create or replace function cor_out_sent(p_id uuid, p_user uuid, p_channel text, p_target text, p_error text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare s cor_sends;
begin
  select * into s from cor_sends where id = p_id;
  insert into cor_send_tries (send_id, channel, target, ok, error, by_user) values (p_id, p_channel, p_target, p_error is null, left(p_error, 300), p_user);
  if p_error is null then perform cor_out_log(s, 'out_sent', jsonb_build_object('way', p_channel, 'at_address', cor_mask(p_target), 'by', p_user)); end if;
end $f$;
-- before he has proven himself: only from whom, and how the code reaches him
create or replace function cor_out_door(p_token text) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('id', s.id, 'state', case when l.status = 'void' then 'void' when s.revoked_at is not null then 'revoked' when s.expires_at <= now() then 'expired' when s.way = 'pin' and s.pin_tries >= 10 then 'locked' else 'ok' end, 'way', s.way, 'no', l.no, 'date', l.letter_date,
    'name', btrim(concat_ws(' ', nullif(s.honor, ''), nullif(s.name, ''))), 'org', s.org, 'from_org', nullif(l.from_org, ''), 'mask', cor_mask(case s.way when 'sms' then s.phone when 'email' then s.email else '' end), 'to', case s.way when 'sms' then s.phone when 'email' then s.email end)
  from cor_sends s join cor_letters l on l.id = s.letter_id where s.token = p_token $f$;
create or replace function cor_out_code(p_id uuid, p_hash text) returns text language plpgsql security definer set search_path to 'public' as $f$
begin
  perform pg_advisory_xact_lock(hashtextextended('cor_out:' || p_id, 0));
  if exists (select 1 from cor_send_codes where send_id = p_id and created_at > now() - interval '60 seconds') then return 'wait'; end if;
  if (select count(*) from cor_send_codes where send_id = p_id and created_at > now() - interval '1 hour') >= 5 then return 'too_many'; end if;
  insert into cor_send_codes (send_id, hash, expires_at) values (p_id, p_hash, now() + interval '10 minutes'); return null;
end $f$;
create or replace function cor_out_enter(p_id uuid, p_hash text, p_session text, p_ip text, p_ua text) returns text language plpgsql security definer set search_path to 'public' as $f$
declare s cor_sends; c cor_send_codes; v_log boolean;
begin
  select * into s from cor_sends where id = p_id for update;
  if s.id is null or s.revoked_at is not null or s.expires_at <= now() or (select status from cor_letters where id = s.letter_id) <> 'issued' then return 'closed'; end if;
  if s.way = 'pin' then
    if s.pin_tries >= 10 then return 'locked'; end if;
    if s.pin_hash is distinct from p_hash then update cor_sends set pin_tries = pin_tries + 1 where id = p_id; return 'wrong_code'; end if;
    update cor_sends set pin_tries = 0 where id = p_id;
  else
    select * into c from cor_send_codes where send_id = p_id order by id desc limit 1 for update;   -- a newer code ends the older ones
    if c.id is null or c.used_at is not null or c.expires_at <= now() then return 'expired_code'; end if;
    if c.attempts >= 5 then return 'too_many_tries'; end if;
    update cor_send_codes set attempts = attempts + 1, used_at = case when hash = p_hash then now() end where id = c.id;
    if c.hash <> p_hash then return 'wrong_code'; end if;
  end if;
  delete from cor_send_sessions where until < now();
  insert into cor_send_sessions (hash, send_id, until) values (p_session, p_id, now() + interval '30 minutes');
  v_log := s.last_open is null or s.last_open < now() - interval '15 minutes';
  update cor_sends set opened_at = coalesce(opened_at, now()), opens = opens + v_log::int, last_open = case when v_log then now() else last_open end where id = p_id;
  if v_log then perform cor_out_log(s, 'out_open', jsonb_strip_nulls(jsonb_build_object('method', s.way, 'at_address', nullif(cor_mask(case s.way when 'sms' then s.phone when 'email' then s.email else '' end), ''), 'ip', left(p_ip, 60), 'ua', left(p_ua, 200)))); end if;
  return null;
end $f$;
create or replace function cor_out_read(p_token text, p_session text) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('id', s.id, 'no', l.no, 'date', l.letter_date, 'subject', l.subject, 'secret', l.secret, 'reply_by', l.reply_by, 'to', concat_ws('، ', nullif(btrim(concat_ws(' ', l.to_honor, l.to_name)), ''), nullif(l.to_title, ''), nullif(l.to_org, '')), 'from', concat_ws('، ', nullif(l.from_name, ''), nullif(l.from_title, '')),
    'project', (select official_name from master_projects where id = l.project_id), 'code', l.code, 'check', l.check_code, 'bucket', l.file_bucket, 'file', l.file_path, 'attachments', l.attachments, 'ack_at', s.ack_at, 'ack_name', s.ack_name, 'name', btrim(concat_ws(' ', nullif(s.honor, ''), nullif(s.name, ''))))
  from cor_send_sessions x join cor_sends s on s.id = x.send_id join cor_letters l on l.id = s.letter_id where x.hash = p_session and x.until > now() and s.token = p_token and s.revoked_at is null and s.expires_at > now() and l.status = 'issued' $f$;
create or replace function cor_out_ack(p_token text, p_session text, p_name text, p_ip text, p_ua text) returns text language plpgsql security definer set search_path to 'public' as $f$
declare s cor_sends; n text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 120);
begin
  if cor_out_read(p_token, p_session) is null then return 'closed'; end if;
  if char_length(n) < 3 then return 'name'; end if;
  select * into s from cor_sends where token = p_token for update;
  if s.ack_at is not null then return null; end if;
  update cor_sends set ack_at = now(), ack_name = n where id = s.id;
  perform cor_out_log(s, 'out_ack', jsonb_strip_nulls(jsonb_build_object('method', s.way, 'by_name', n, 'statement', 'دریافت این نامه را تأیید می‌کنم. اعلام وصول به معنی پذیرش مفاد نامه نیست.', 'ip', left(p_ip, 60), 'ua', left(p_ua, 200))));
  return null;
end $f$;
revoke all on function cor_out_may(uuid), cor_out_log(cor_sends, text, jsonb), cor_mask(text), cor_pin_new(uuid), cor_out_look(uuid), cor_out_new(uuid, jsonb), cor_out_step(uuid, text), cor_contact_remove(uuid), cor_out_send_data(uuid), cor_out_sent(uuid, uuid, text, text, text),
  cor_out_door(text), cor_out_code(uuid, text), cor_out_enter(uuid, text, text, text, text), cor_out_read(text, text), cor_out_ack(text, text, text, text, text) from public, anon, authenticated;
grant execute on function cor_out_may(uuid), cor_out_look(uuid), cor_out_new(uuid, jsonb), cor_out_step(uuid, text), cor_contact_remove(uuid) to authenticated;
do $$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function cor_out_send_data(uuid), cor_out_sent(uuid, uuid, text, text, text), cor_out_door(text), cor_out_code(uuid, text), cor_out_enter(uuid, text, text, text, text), cor_out_read(text, text), cor_out_ack(text, text, text, text, text) to service_role; end if; end $$;
notify pgrst, 'reload schema';
