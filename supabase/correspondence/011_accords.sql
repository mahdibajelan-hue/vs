-- «توافق‌نامهٔ ابلاغ الکترونیکی»: two parties agree, each with a one-time code of his own, that what is put in their inbox here is an official letter between them.
--   cor_accords            the text exactly as both signed it. Its words never change and it is never deleted; it may only be answered once and ended
--   cor_accord_send        the sender signs and puts it before each person · cor_accord_open  the only way to the text; the party's first opening is recorded
--   cor_accord_answer      accepted or refused, with the party's one-time code · cor_accord_end  withdrawn before the answer, or ended after it with a reason
--   cor_letter_accords     the agreements that held when a letter was put before its addressees, for the letter and its certificate
-- Every step stands on an event of the trust centre's chain (esg_events) with the fingerprint of the text. The answer written to a letter («پاسخ») now enters the chain too.
-- Needs 001 to 010 and esign/001. Idempotent; no begin/commit. Undo: rollback/011_accords.sql.
create table if not exists cor_accords (
  id uuid primary key default gen_random_uuid(), code text not null unique, project_id uuid references master_projects (id),   -- empty: the letters of every project
  title text not null, body text not null,
  sender uuid not null, sender_name text not null, sender_title text not null default '', sender_org text not null default '', sender_sign text, sent_at timestamptz not null default clock_timestamp(), sent_method text not null default '',
  party uuid not null, party_name text not null, party_title text not null default '', party_org text not null default '', party_sign text, opened_at timestamptz,
  status text not null default 'waiting' check (status in ('waiting','accepted','refused','withdrawn','ended')), answered_at timestamptz, answer_method text, note text not null default '',
  ended_at timestamptz, ended_by uuid, end_reason text not null default ''
);
create index if not exists cor_accords_party on cor_accords (party, status);
create index if not exists cor_accords_project on cor_accords (project_id);
create unique index if not exists cor_accords_live on cor_accords (party, coalesce(project_id, '00000000-0000-0000-0000-000000000000')) where status in ('waiting','accepted');
alter table cor_accords enable row level security;
revoke all on cor_accords from public, anon, authenticated;   -- read only through the functions below

create or replace function cor_accord_print(a cor_accords) returns text language sql stable set search_path to 'public' as $f$
  select esg_sha256(concat_ws(chr(31), a.code, a.project_id::text, a.title, a.body, a.sender::text, a.sender_name, a.sender_title, a.sender_org, a.party::text, a.party_name, a.party_title, a.party_org)) $f$;
create or replace function cor_accord_guard() returns trigger language plpgsql set search_path to 'public' as $f$
begin
  if tg_op = 'DELETE' then raise exception 'توافق‌نامهٔ امضاشده قابل حذف نیست'; end if;
  if cor_accord_print(new) <> cor_accord_print(old) or (new.id, new.sent_at, new.sent_method, new.sender_sign) is distinct from (old.id, old.sent_at, old.sent_method, old.sender_sign)
    or (old.opened_at is not null and new.opened_at is distinct from old.opened_at)
    or (old.status <> 'waiting' and (new.answered_at, new.answer_method, new.party_sign, new.note) is distinct from (old.answered_at, old.answer_method, old.party_sign, old.note))
    or (new.status <> old.status and not ((old.status = 'waiting' and new.status in ('accepted','refused','withdrawn')) or (old.status = 'accepted' and new.status = 'ended')))
    or (old.ended_at is not null and (new.ended_at, new.ended_by, new.end_reason) is distinct from (old.ended_at, old.ended_by, old.end_reason)) then raise exception 'توافق‌نامهٔ امضاشده قابل تغییر نیست'; end if;
  return new;
end $f$;
drop trigger if exists trg_cor_accords_guard on cor_accords;
create trigger trg_cor_accords_guard before update or delete on cor_accords for each row execute function cor_accord_guard();
drop trigger if exists trg_cor_accords_trunc on cor_accords;
create trigger trg_cor_accords_trunc before truncate on cor_accords for each statement execute function esg_block_change();

create or replace function cor_accord_keeps(a cor_accords) returns boolean language sql stable security definer set search_path to 'public' as $f$ select auth.uid() = a.sender or cor_can(a.project_id, 'manage') $f$;
create or replace function cor_accord_log(a cor_accords, p_kind text, p_detail jsonb default '{}') returns bigint language sql security definer set search_path to 'public' as $f$
  select esg_log(null, null, 'cor_accord_' || p_kind, jsonb_build_object('accord', a.id, 'code', a.code, 'print', cor_accord_print(a), 'sender', a.sender, 'party', a.party) || p_detail) $f$;
create or replace function cor_accord_tell(p_user uuid, p_key text, p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if to_regclass('public.ofc_outbox') is not null then
    insert into ofc_outbox (dedupe_key, chat_id, kind, payload) select p_key, k.chat_id, 'cor_accord', p from ofc_bale_links k where k.user_id = p_user on conflict (dedupe_key) do nothing;
  end if;
end $f$;
-- the one-time code of a signature, and nobody whose electronic signature was taken away
create or replace function cor_accord_code() returns text language plpgsql stable security definer set search_path to 'public' as $f$
declare v jsonb := esg_step_up();
begin
  if exists (select 1 from esg_enrollment where user_id = auth.uid() and status in ('suspended','revoked')) then raise exception 'sign_suspended'; end if;
  if v is null then raise exception 'step_up_required'; end if;
  return v->>'method';
end $f$;

create or replace function cor_accord_send(p_project uuid, p_users uuid[], p jsonb) returns int language plpgsql security definer set search_path to 'public' as $f$
declare a cor_accords; me profiles; f profiles; u uuid; v_how text; v_sign text; n int := 0; v_org text := left(btrim(coalesce(p->>'party_org', '')), 200);
begin
  if not (cor_can(p_project, 'sign') or cor_can(p_project, 'manage')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if length(btrim(coalesce(p->>'title', ''))) not between 3 and 200 or length(btrim(coalesce(p->>'body', ''))) not between 100 and 20000 or btrim(coalesce(p->>'sender_org', '')) = '' or coalesce(cardinality(p_users), 0) not between 1 and 30 then raise exception 'accord_incomplete'; end if;
  v_how := cor_accord_code();
  select * into me from profiles where id = auth.uid(); select image into v_sign from user_signatures where user_id = auth.uid();
  foreach u in array (select array_agg(distinct x) from unnest(p_users) x) loop
    select * into f from profiles where id = u;
    if f.id is null or u = auth.uid() or not cor_of_project(u, p_project) then raise exception 'person_not_in_project'; end if;
    if exists (select 1 from cor_accords where party = u and project_id is not distinct from p_project and status in ('waiting','accepted')) then raise exception 'accord_exists'; end if;
    insert into cor_accords (code, project_id, title, body, sender, sender_name, sender_title, sender_org, sender_sign, sent_method, party, party_name, party_title, party_org)
      values ('AG-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)), p_project, btrim(p->>'title'), btrim(p->>'body'), auth.uid(), coalesce(me.full_name, ''), left(coalesce(nullif(btrim(p->>'sender_title'), ''), to_jsonb(me)->>'position_title', ''), 200), left(btrim(p->>'sender_org'), 200), v_sign, v_how,
        u, coalesce(f.full_name, ''), coalesce(to_jsonb(f)->>'position_title', ''), coalesce(nullif(v_org, ''), to_jsonb(f)->>'organization', '')) returning * into a;
    perform cor_accord_log(a, 'sent', jsonb_build_object('method', v_how));
    perform cor_accord_tell(u, 'accord-' || a.id, jsonb_build_object('step', 'sent', 'name', a.sender_name, 'org', a.sender_org)); n := n + 1;
  end loop;
  return n;
end $f$;

-- the lists: everything for whoever keeps them, his own for a party. Never the text.
create or replace function cor_accords_look(p_project uuid default null, p_all boolean default true) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'code', a.code, 'project_id', a.project_id, 'title', a.title, 'status', a.status, 'sender_name', a.sender_name, 'sender_org', a.sender_org, 'party', a.party, 'party_name', a.party_name, 'party_title', a.party_title, 'party_org', a.party_org,
      'sent_at', a.sent_at, 'opened_at', a.opened_at, 'answered_at', a.answered_at, 'ended_at', a.ended_at, 'mine', a.party = auth.uid(), 'keeps', cor_accord_keeps(a)) order by (a.status = 'waiting') desc, a.sent_at desc)
    from cor_accords a where auth.uid() is not null and (a.party = auth.uid() or cor_accord_keeps(a)) and (p_all or a.project_id is null or a.project_id is not distinct from p_project)), '[]') $f$;
create or replace function cor_accord_open(p_id uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare a cor_accords;
begin
  select * into a from cor_accords where id = p_id for update;
  if a.id is null or auth.uid() is null or not (a.party = auth.uid() or cor_accord_keeps(a)) then raise exception 'not_found'; end if;
  if a.party = auth.uid() and a.opened_at is null then update cor_accords set opened_at = clock_timestamp() where id = p_id returning * into a; perform cor_accord_log(a, 'opened'); end if;
  return to_jsonb(a) || jsonb_build_object('project', (select official_name from master_projects where id = a.project_id), 'mine', a.party = auth.uid(), 'keeps', cor_accord_keeps(a), 'print', cor_accord_print(a));
end $f$;
create or replace function cor_accord_answer(p_id uuid, p_accept boolean, p_note text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare a cor_accords; v_how text; v_note text := left(btrim(coalesce(p_note, '')), 1000);
begin
  select * into a from cor_accords where id = p_id for update;
  if a.id is null or a.party is distinct from auth.uid() then raise exception 'not_found'; end if;
  if a.status <> 'waiting' then raise exception 'accord_answered'; end if;
  if a.opened_at is null then raise exception 'accord_unread'; end if;
  if p_accept is null or (not p_accept and v_note = '') then raise exception 'reason_required'; end if;
  v_how := cor_accord_code();
  update cor_accords set status = case when p_accept then 'accepted' else 'refused' end, answered_at = clock_timestamp(), answer_method = v_how, note = v_note,
    party_sign = case when p_accept then (select image from user_signatures where user_id = auth.uid()) end where id = p_id returning * into a;
  perform cor_accord_log(a, a.status, jsonb_strip_nulls(jsonb_build_object('method', v_how, 'note', nullif(v_note, ''), 'statement', case when p_accept then 'متن این توافق‌نامه را خواندم و آن را می‌پذیرم. می‌دانم که از این پس باید به نامه‌هایی که در این سامانه به من می‌رسد، در مهلت خود پاسخ بدهم.' end)));
  perform cor_accord_tell(a.sender, 'accord-' || a.id || '-answer', jsonb_build_object('step', a.status, 'name', a.party_name, 'org', a.party_org));
end $f$;
create or replace function cor_accord_end(p_id uuid, p_reason text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare a cor_accords; v text := left(btrim(coalesce(p_reason, '')), 1000);
begin
  select * into a from cor_accords where id = p_id for update;
  if a.id is null or auth.uid() is null or not (cor_accord_keeps(a) or (a.party = auth.uid() and a.status <> 'waiting')) then raise exception 'not_found'; end if;
  if a.status not in ('waiting','accepted') then raise exception 'accord_answered'; end if;
  if v = '' then raise exception 'reason_required'; end if;
  update cor_accords set status = case when status = 'waiting' then 'withdrawn' else 'ended' end, ended_at = clock_timestamp(), ended_by = auth.uid(), end_reason = v where id = p_id returning * into a;
  perform cor_accord_log(a, a.status, jsonb_build_object('reason', v));
  perform cor_accord_tell(case when auth.uid() = a.party then a.sender else a.party end, 'accord-' || a.id || '-end', jsonb_build_object('step', a.status, 'name', case when auth.uid() = a.party then a.party_name else a.sender_name end));
end $f$;

-- everything for the signed paper (functions/esign)
create index if not exists esg_events_accord on esg_events ((detail->>'accord')) where detail ? 'accord';
create or replace function cor_accord_facts(p_id uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare a cor_accords; v_from bigint; v_last bigint;
begin
  select * into a from cor_accords where id = p_id;
  if a.id is null or auth.uid() is null or not (a.party = auth.uid() or cor_accord_keeps(a)) then raise exception 'not_found'; end if;
  select min(id), max(id) into v_from, v_last from esg_events where detail ? 'accord' and detail->>'accord' = a.id::text;
  return jsonb_build_object('accord', to_jsonb(a), 'print', cor_accord_print(a), 'project', (select official_name from master_projects where id = a.project_id), 'first', v_from,
    'events', coalesce((select jsonb_agg(jsonb_build_object('kind', substr(e.kind, 12), 'at', e.at, 'name', e.actor_name, 'ip', e.ip, 'ua', e.user_agent, 'event', e.id, 'hash', e.hash, 'method', e.detail->>'method', 'intact', e.hash = esg_sha256(esg_event_text(e)) and e.detail->>'print' = cor_accord_print(a)) order by e.id)
      from esg_events e where e.detail ? 'accord' and e.detail->>'accord' = a.id::text), '[]'),
    'anchor', (select jsonb_build_object('at', x.at, 'head', x.head_hash) from esg_anchors x where x.last_event_id >= v_last order by x.id limit 1));
end $f$;
-- the signed paper leaves its fingerprint in the chain, each time it is made
create or replace function cor_accord_certified(p_id uuid, p_user uuid, p_sha text) returns bigint language sql security definer set search_path to 'public' as $f$
  select esg_log(null, null, 'cor_accord_paper', jsonb_build_object('agreement', p_id, 'asked_by', p_user, 'sha256', p_sha)) $f$;
-- the agreements in force when the letter was put before each formal addressee
create or replace function cor_letter_accords(p_letter uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select case when cor_sees(p_letter) then coalesce((select jsonb_agg(jsonb_build_object('user', a.party, 'name', a.party_name, 'org', a.party_org, 'sender_org', a.sender_org, 'code', a.code, 'at', a.answered_at) order by a.answered_at)
    from cor_letters l join cor_accords a on a.project_id is null or a.project_id = l.project_id
    where l.id = p_letter and l.dir = 'out' and a.status in ('accepted','ended')
      and exists (select 1 from cor_receipts r where r.letter_id = l.id and r.kind = 'delivered' and r.user_id = a.party and (r.detail->>'formal')::boolean and r.at >= a.answered_at and (a.ended_at is null or r.at < a.ended_at))), '[]') end $f$;

-- ───────────── the answer an addressee writes to a letter is kept in the chain as well
alter table cor_receipts drop constraint if exists cor_receipts_kind_check;
alter table cor_receipts add constraint cor_receipts_kind_check check (kind in ('issued','registered','delivered','opened','file','ack','proof','answer'));
create or replace function cor_receipt_answer_trg() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if new.done_at is not null and old.done_at is null and new.purpose <> 'info' and btrim(coalesce(new.answer, '')) <> '' then perform cor_receipt_add(new.letter_id, 'answer', new.to_user, jsonb_build_object('text', left(new.answer, 4000), 'ref', new.id)); end if;
  return null;
end $f$;
drop trigger if exists cor_receipt_answer on cor_referrals;
create trigger cor_receipt_answer after update of done_at on cor_referrals for each row execute function cor_receipt_answer_trg();

-- ───────────── an agreement that waits is part of the person's work, and opens the module to him
create or replace function cor_member() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and (is_admin_user() or exists (select 1 from cor_people where user_id = auth.uid()) or exists (select 1 from cor_referrals where to_user = auth.uid()) or exists (select 1 from cor_accords where party = auth.uid())) $f$;
do $$ declare d text; begin
  if to_regprocedure('public.cor_work_letters()') is null then
    d := pg_get_functiondef('public.cor_my_work()'::regprocedure);
    execute replace(d, 'FUNCTION public.cor_my_work()', 'FUNCTION public.cor_work_letters()');
  end if;
end $$;
create or replace function cor_my_work() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select w || jsonb_build_object('items', coalesce((select jsonb_agg(jsonb_build_object('kind', 'accord', 'letter_id', a.id, 'due', null, 'since', a.sent_at, 'note', '', 'by', a.sender_name, 'no', '', 'subject', a.title, 'urgent', false, 'secret', false, 'dir', 'in', 'project_id', a.project_id, 'project', coalesce((select official_name from master_projects where id = a.project_id), 'همهٔ پروژه‌ها'), 'party', a.sender_org) order by a.sent_at)
      from cor_accords a where a.party = auth.uid() and a.status = 'waiting'), '[]') || (w->'items'))
  from (select cor_work_letters() w) x where w is not null $f$;

revoke all on function cor_accord_print(cor_accords), cor_accord_guard(), cor_accord_keeps(cor_accords), cor_accord_log(cor_accords, text, jsonb), cor_accord_tell(uuid, text, jsonb), cor_accord_code(), cor_receipt_answer_trg(), cor_work_letters(),
  cor_accord_send(uuid, uuid[], jsonb), cor_accords_look(uuid, boolean), cor_accord_open(uuid), cor_accord_answer(uuid, boolean, text), cor_accord_end(uuid, text), cor_accord_facts(uuid), cor_accord_certified(uuid, uuid, text), cor_letter_accords(uuid) from public, anon, authenticated;
grant execute on function cor_accord_send(uuid, uuid[], jsonb), cor_accords_look(uuid, boolean), cor_accord_open(uuid), cor_accord_answer(uuid, boolean, text), cor_accord_end(uuid, text), cor_accord_facts(uuid), cor_letter_accords(uuid) to authenticated;
do $$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function cor_accord_certified(uuid, uuid, text) to service_role; end if; end $$;
revoke all on function cor_my_work() from public, anon; grant execute on function cor_my_work() to authenticated;
notify pgrst, 'reload schema';
