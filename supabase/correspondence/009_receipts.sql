-- «ابلاغ و رسید»: who a letter was put before, when he opened it, and his own acknowledgement — written once, never changed.
--   cor_letters.to_users   the addressees who have an account here; at the moment of signing the letter is put in their inbox
--   cor_receipts           issued · registered · delivered · opened · file · ack · proof. Each row stands on an event of the trust centre's chain
--                          (esg_events: the server's time, the address, the device, the session, the hash of the event before it), whose head leaves the system
--                          every evening; the event also carries the fingerprint of the letter as it was at that moment
--   cor_open               the only way to the text of a letter: whoever reads it leaves the trace of having opened it. The list gives no text
--   cor_ack                the addressee's own acknowledgement, always with a one-time code
--   cor_proof              a delivery outside the system: the stamp of a secretariat, a courier's receipt …
-- Needs 001 to 008, esign/001 and 005, execution/091. Idempotent; no begin/commit. Undo: rollback/009_receipts.sql.
alter table cor_letters add column if not exists to_users uuid[] not null default '{}';
alter table cor_referrals add column if not exists formal boolean not null default false;   -- put before the addressee himself, not passed on inside

-- no foreign key: a record of delivery outlives the letter's row
create table if not exists cor_receipts (
  id bigint generated always as identity primary key, letter_id uuid not null, kind text not null check (kind in ('issued','registered','delivered','opened','file','ack','proof')),
  user_id uuid, name text not null default '', title text not null default '', at timestamptz not null, detail jsonb not null default '{}', event_id bigint not null unique
);
create index if not exists cor_receipts_letter on cor_receipts (letter_id, id);
create index if not exists cor_receipts_user on cor_receipts (user_id, letter_id, kind);
drop trigger if exists trg_cor_receipts_lock on cor_receipts;
create trigger trg_cor_receipts_lock before update or delete on cor_receipts for each row execute function esg_block_change();
drop trigger if exists trg_cor_receipts_trunc on cor_receipts;
create trigger trg_cor_receipts_trunc before truncate on cor_receipts for each statement execute function esg_block_change();
alter table cor_receipts enable row level security;
revoke all on cor_receipts from public, anon, authenticated;
grant select on cor_receipts to authenticated;
drop policy if exists cor_receipts_sel on cor_receipts;
create policy cor_receipts_sel on cor_receipts for select to authenticated using (cor_sees(letter_id));

-- the letter in one number: any later change of its words, its addressee or its file gives another one
create or replace function cor_print(l cor_letters) returns text language sql stable set search_path to 'public' as $f$
  select esg_sha256(concat_ws(chr(31), l.no, l.letter_date::text, l.to_honor, l.to_name, l.to_title, l.to_org, l.from_name, l.from_title, l.from_org, l.their_no, l.their_date::text, l.subject, l.body, l.cc, l.attachments::text, l.file_sha)) $f$;
create or replace function cor_receipt_add(p_letter uuid, p_kind text, p_user uuid, p_detail jsonb default '{}') returns void language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters; v bigint; v_at timestamptz; f profiles;
begin
  select * into l from cor_letters where id = p_letter;
  select * into f from profiles where id = p_user;
  v := esg_log(null, null, 'cor_' || p_kind, jsonb_strip_nulls(jsonb_build_object('letter', l.id, 'no', l.no, 'code', l.code, 'print', cor_print(l), 'file', l.file_sha, 'person', p_user)) || coalesce(p_detail, '{}'));
  select at into v_at from esg_events where id = v;
  insert into cor_receipts (letter_id, kind, user_id, name, title, at, detail, event_id) values (p_letter, p_kind, p_user, coalesce(f.full_name, ''), coalesce(to_jsonb(f) ->> 'position_title', ''), v_at, coalesce(p_detail, '{}'), v);
end $f$;

-- ───────────── issued, registered, and put before somebody
create or replace function cor_receipt_letter_trg() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if new.status in ('issued','registered') and (tg_op = 'INSERT' or new.status is distinct from old.status) then perform cor_receipt_add(new.id, new.status, coalesce(new.issued_by, auth.uid())); end if;
  return null;
end $f$;
drop trigger if exists cor_receipt_letter on cor_letters;
create trigger cor_receipt_letter after insert or update of status on cor_letters for each row execute function cor_receipt_letter_trg();
create or replace function cor_receipt_refer_trg() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters;
begin
  select * into l from cor_letters where id = new.letter_id;
  perform cor_receipt_add(new.letter_id, 'delivered', new.to_user, jsonb_strip_nulls(jsonb_build_object('formal', new.formal, 'ref', new.id, 'due', new.due)));
  -- a word in Bale too: the number only, never the subject
  if (new.formal or new.purpose <> 'info') and to_regclass('public.ofc_outbox') is not null then
    insert into ofc_outbox (dedupe_key, chat_id, kind, payload) select 'cor-' || new.id, k.chat_id, 'cor_letter', jsonb_strip_nulls(jsonb_build_object('no', l.no, 'formal', new.formal, 'urgent', l.urgent, 'due', new.due))
      from ofc_bale_links k where k.user_id = new.to_user on conflict (dedupe_key) do nothing;
  end if;
  return null;
end $f$;
drop trigger if exists cor_receipt_refer on cor_referrals;
create trigger cor_receipt_refer after insert on cor_referrals for each row execute function cor_receipt_refer_trg();

create or replace function cor_put_before(p_id uuid, p_users uuid[], p_due date, p_note text) returns int language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters; u uuid; n int := 0;
begin
  select * into l from cor_letters where id = p_id;
  foreach u in array (select coalesce(array_agg(distinct x), '{}') from unnest(p_users) x) loop
    if u is null or u = auth.uid() or not cor_of_project(u, l.project_id) then raise exception 'person_not_in_project'; end if;
    if exists (select 1 from cor_referrals where letter_id = p_id and to_user = u and formal) then continue; end if;
    insert into cor_referrals (letter_id, to_user, purpose, note, due, formal) values (p_id, u, case when p_due is null then 'action' else 'reply' end, btrim(coalesce(p_note, '')), p_due, true); n := n + 1;
  end loop;
  return n;
end $f$;
-- an issued letter put before its addressee later on
create or replace function cor_deliver(p_id uuid, p_users uuid[], p_due date default null, p_note text default '') returns int language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters; n int;
begin
  select * into l from cor_letters where id = p_id for update;
  if l.id is null or not cor_sees(p_id) then raise exception 'not_found'; end if;
  if l.dir <> 'out' or l.status <> 'issued' then raise exception 'letter_locked'; end if;
  if auth.uid() is distinct from l.signer_id and not cor_can(l.project_id, 'write') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if coalesce(cardinality(p_users), 0) not between 1 and 30 then raise exception 'letter_incomplete'; end if;
  n := cor_put_before(p_id, p_users, coalesce(p_due, l.reply_by), p_note);
  if n > 0 then
    update cor_letters set to_users = (select array_agg(distinct x) from unnest(to_users || p_users) x) where id = p_id;
    insert into cor_events (letter_id, step, note) values (p_id, 'deliver', btrim(coalesce(p_note, '')));
  end if;
  return n;
end $f$;

-- the addressees are written with the letter and served when it is signed
do $$ declare d text; a text; begin
  d := pg_get_functiondef('public.cor_save(uuid,jsonb)'::regprocedure);
  if position('to_users' in d) = 0 then
    a := 'cc = coalesce(p->>''cc'', '''')'; if position(a in d) = 0 then raise exception 'cor_save is not the expected version'; end if;
    d := replace(d, a, 'to_users = v_to, ' || a);
    a := 'update cor_letters set to_honor'; if position(a in d) = 0 then raise exception 'cor_save is not the expected version'; end if;
    d := replace(d, a, 'if coalesce(p->>''dir'', l.dir) = ''out'' then select coalesce(array_agg(distinct z::uuid), ''{}'') into v_to from jsonb_array_elements_text(case when jsonb_typeof(p->''to_users'') = ''array'' then p->''to_users'' else ''[]''::jsonb end) z; end if;
  if cardinality(v_to) > 30 or exists (select 1 from unnest(v_to) z where not cor_of_project(z, v_project)) then raise exception ''person_not_in_project''; end if;
  ' || a);
    a := 'v_id uuid;'; if position(a in d) = 0 then raise exception 'cor_save is not the expected version'; end if;
    execute replace(d, a, a || ' v_to uuid[] := ''{}'';');
  end if;
  d := pg_get_functiondef('public.cor_sign_finish(uuid,text,text,jsonb)'::regprocedure);
  if position('cor_put_before' in d) = 0 then
    a := 'insert into cor_events (letter_id, step) values (p_id, ''issue'');'; if position(a in d) = 0 then raise exception 'cor_sign_finish is not the expected version'; end if;
    execute replace(d, a, a || '
  -- somebody who has left the project since is not served; the letter then shows him without a delivery
  perform cor_put_before(p_id, (select array_agg(z) from unnest(l.to_users) z where z <> auth.uid() and cor_of_project(z, l.project_id)), l.reply_by, '''');');
  end if;
end $$;

-- ───────────── opening
create or replace function cor_open(p_id uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters;
begin
  if not cor_sees(p_id) then raise exception 'not_found'; end if;
  select * into l from cor_letters where id = p_id;
  if l.status in ('issued','registered','void') then
    perform pg_advisory_xact_lock(hashtextextended('cor_open:' || p_id || auth.uid(), 0));
    -- the one who issued it knows it; for the others every opening counts, once in a quarter of an hour
    if auth.uid() is distinct from l.issued_by and not exists (select 1 from cor_receipts where letter_id = p_id and user_id = auth.uid() and kind = 'opened' and at > now() - interval '15 minutes') then perform cor_receipt_add(p_id, 'opened', auth.uid()); end if;
    update cor_referrals set seen_at = coalesce(seen_at, now()), done_at = case when purpose = 'info' then now() end where letter_id = p_id and to_user = auth.uid() and done_at is null and seen_at is null;
    insert into cor_reads (user_id, letter_id) values (auth.uid(), p_id) on conflict do nothing;
  end if;
  return jsonb_build_object('cc', l.cc, 'body', l.body, 'attach_note', l.attach_note, 'attachments', l.attachments, 'template_id', l.template_id, 'code', l.code, 'check_code', l.check_code, 'layout', l.layout, 'to_users', to_jsonb(l.to_users));
end $f$;
create or replace function cor_file_opened(p_id uuid, p_path text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters; v_name text;
begin
  if not cor_sees(p_id) then raise exception 'not_found'; end if;
  select * into l from cor_letters where id = p_id;
  v_name := case when l.file_path = p_path then 'نامه' else (select a->>'name' from jsonb_array_elements(l.attachments) a where a->>'path' = p_path limit 1) end;
  if v_name is null or l.status not in ('issued','registered') or auth.uid() is not distinct from l.issued_by then return; end if;
  if exists (select 1 from cor_receipts where letter_id = p_id and user_id = auth.uid() and kind = 'file' and detail->>'name' = v_name and at > now() - interval '15 minutes') then return; end if;
  perform cor_receipt_add(p_id, 'file', auth.uid(), jsonb_build_object('name', v_name));
end $f$;
-- the text only through cor_open: the list reads these columns
revoke select on cor_letters from authenticated;
do $$ begin execute 'grant select (' || (select string_agg(quote_ident(column_name), ', ') from information_schema.columns where table_schema = 'public' and table_name = 'cor_letters'
  and column_name not in ('cc','body','attach_note','attachments','template_id','layout','code','check_code','file_sha')) || ') on cor_letters to authenticated'; end $$;
-- a person the letter was put before gets its files only after he has opened it
create or replace function cor_file_ok(p_name text, p_bucket text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from cor_letters l where l.file_bucket = p_bucket and (l.file_path = p_name or l.attachments @> jsonb_build_array(jsonb_build_object('path', p_name))) and cor_sees(l.id)
      and (auth.uid() in (l.created_by, l.signer_id, l.issued_by) or not exists (select 1 from cor_referrals r where r.letter_id = l.id and r.to_user = auth.uid() and r.seen_at is null) or exists (select 1 from cor_receipts x where x.letter_id = l.id and x.user_id = auth.uid() and x.kind = 'opened')))
    or (p_bucket = 'cor-docs' and exists (select 1 from cor_receipts x where x.kind = 'proof' and x.detail->>'file' = p_name and cor_sees(x.letter_id)));
$f$;

-- ───────────── the addressee's acknowledgement, and a delivery outside
create or replace function cor_ack(p_id uuid, p_note text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters; v jsonb;
begin
  select * into l from cor_letters where id = p_id;
  if l.id is null or not cor_sees(p_id) then raise exception 'not_found'; end if;
  if l.status not in ('issued','registered') then raise exception 'letter_locked'; end if;
  if not exists (select 1 from cor_referrals where letter_id = p_id and to_user = auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if exists (select 1 from cor_receipts where letter_id = p_id and user_id = auth.uid() and kind = 'ack') then return; end if;
  v := esg_step_up(); if v is null then raise exception 'step_up_required'; end if;   -- always a one-time code, whatever the general setting
  perform cor_receipt_add(p_id, 'ack', auth.uid(), jsonb_strip_nulls(jsonb_build_object('method', v->>'method', 'statement', 'دریافت این نامه را تأیید می‌کنم. اعلام وصول به معنی پذیرش مفاد نامه نیست.', 'note', nullif(left(btrim(coalesce(p_note, '')), 500), ''))));
end $f$;
create or replace function cor_proof(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters; v_file text := nullif(p->>'file', '');
begin
  select * into l from cor_letters where id = p_id;
  if l.id is null or not cor_sees(p_id) then raise exception 'not_found'; end if;
  if l.dir <> 'out' or l.status <> 'issued' then raise exception 'letter_locked'; end if;
  if not cor_can(l.project_id, 'write') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if coalesce(p->>'way', '') not in ('secretariat','courier','post','email','fax','hand','other') or btrim(coalesce(p->>'to', '')) = '' or (p->>'on')::date is null or (p->>'on')::date > cor_today() then raise exception 'proof_incomplete'; end if;
  if v_file is not null and (cor_file_project(v_file) is distinct from l.project_id or split_part(v_file, '/', 2) <> auth.uid()::text) then raise exception 'file_invalid'; end if;
  perform cor_receipt_add(p_id, 'proof', auth.uid(), jsonb_strip_nulls(jsonb_build_object('way', p->>'way', 'to', left(btrim(p->>'to'), 200), 'no', nullif(left(btrim(coalesce(p->>'no', '')), 80), ''), 'on', p->>'on', 'file', v_file, 'sha', case when p->>'sha' ~ '^[0-9a-f]{64}$' then p->>'sha' end)));
end $f$;

-- ───────────── all of it for the certificate of delivery (functions/esign), for the letter's signer and those who keep the letters
create or replace function cor_receipt_facts(p_id uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare l cor_letters; v_from bigint; v_last bigint;
begin
  select * into l from cor_letters where id = p_id;
  if l.id is null or not cor_sees(p_id) then raise exception 'not_found'; end if;
  if auth.uid() is distinct from l.signer_id and auth.uid() is distinct from l.issued_by and not cor_can(l.project_id, 'manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select min(event_id), max(event_id) into v_from, v_last from cor_receipts where letter_id = p_id;
  return jsonb_build_object('letter', jsonb_build_object('no', l.no, 'date', l.letter_date, 'dir', l.dir, 'status', l.status, 'subject', l.subject, 'to', concat_ws('، ', nullif(btrim(concat_ws(' ', l.to_honor, l.to_name)), ''), nullif(l.to_title, ''), nullif(l.to_org, '')),
      'from', concat_ws('، ', nullif(l.from_name, ''), nullif(l.from_title, ''), nullif(l.from_org, '')), 'their_no', l.their_no, 'reply_by', l.reply_by, 'code', l.code, 'file_sha', l.file_sha, 'print', cor_print(l), 'project', (select official_name from master_projects where id = l.project_id), 'void', l.void_reason),
    'receipts', coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'name', r.name, 'title', r.title, 'at', r.at, 'detail', r.detail, 'event', e.id, 'hash', e.hash, 'intact', e.hash = esg_sha256(esg_event_text(e)) and e.detail->>'letter' = l.id::text, 'print', e.detail->>'print', 'by', e.actor_name, 'ip', e.ip, 'ua', e.user_agent) order by r.id) from cor_receipts r join esg_events e on e.id = r.event_id where r.letter_id = p_id), '[]'),
    'told', coalesce((select jsonb_agg(jsonb_build_object('name', (select full_name from profiles where id = r.to_user), 'at', o.sent_at) order by o.sent_at) from cor_referrals r join ofc_outbox o on o.dedupe_key = 'cor-' || r.id where r.letter_id = p_id and o.status = 'sent'), '[]'),
    'work', coalesce((select jsonb_agg(jsonb_build_object('name', (select full_name from profiles where id = r.to_user), 'formal', r.formal, 'due', r.due, 'done_at', r.done_at, 'purpose', r.purpose, 'answer', r.answer) order by r.created_at) from cor_referrals r where r.letter_id = p_id), '[]'),
    'replies', coalesce((select jsonb_agg(jsonb_build_object('no', coalesce(nullif(a.their_no, ''), a.no), 'date', coalesce(a.their_date, a.letter_date), 'at', a.issued_at) order by a.issued_at) from cor_letters a where a.reply_to = p_id and a.status in ('issued','registered')), '[]'),
    'anchor', (select jsonb_build_object('at', a.at, 'head', a.head_hash, 'last', a.last_event_id) from esg_anchors a where a.last_event_id >= v_last order by a.id limit 1),
    'first', v_from, 'last', v_last);
end $f$;
-- the certificate itself leaves its fingerprint in the chain
create or replace function cor_certified(p_id uuid, p_user uuid, p_sha text) returns bigint language sql security definer set search_path to 'public' as $f$
  select esg_log(null, null, 'cor_certificate', jsonb_build_object('letter', p_id, 'asked_by', p_user, 'sha256', p_sha)) $f$;

revoke all on function cor_print(cor_letters), cor_receipt_add(uuid, text, uuid, jsonb), cor_receipt_letter_trg(), cor_receipt_refer_trg(), cor_put_before(uuid, uuid[], date, text), cor_deliver(uuid, uuid[], date, text), cor_open(uuid), cor_file_opened(uuid, text), cor_ack(uuid, text), cor_proof(uuid, jsonb), cor_receipt_facts(uuid), cor_certified(uuid, uuid, text) from public, anon, authenticated;
grant execute on function cor_deliver(uuid, uuid[], date, text), cor_open(uuid), cor_file_opened(uuid, text), cor_ack(uuid, text), cor_proof(uuid, jsonb), cor_receipt_facts(uuid) to authenticated;
do $$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function cor_certified(uuid, uuid, text) to service_role; end if; end $$;
notify pgrst, 'reload schema';
