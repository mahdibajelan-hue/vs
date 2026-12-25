-- «مکاتبات»: the one register of the letters of every project — written or received, numbered by the app, referred to people, kept.
--   draft → to_sign (waits for its signer) → issued (numbered, never changes; may be voided with a reason); a received letter: draft → registered.
-- Who sees the letters of a project is a list of named people (cor_people), not the project's members; a referral opens one letter to one person.
-- Only a person marked can_sign may sign, and only the letters addressed to them for signature. Undo: rollback/001_core.sql.

create table if not exists cor_people (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references master_projects (id) on delete cascade,   -- null: every project
  user_id uuid not null references profiles (id) on delete cascade,
  can_write boolean not null default false, can_sign boolean not null default false, can_manage boolean not null default false,
  sees_secret boolean not null default false, sign_title text not null default '',
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
create unique index if not exists cor_people_one on cor_people (coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid), user_id);
create index if not exists cor_people_user on cor_people (user_id);

create table if not exists cor_settings (id int primary key default 1 check (id = 1), pattern text not null default '{year}/{dir}/{seq}', digits int not null default 4 check (digits between 1 and 8), out_mark text not null default 'خ', in_mark text not null default 'و');
insert into cor_settings (id) values (1) on conflict do nothing;
create table if not exists cor_counters (year int not null, dir text not null, last int not null default 0, primary key (year, dir));

create table if not exists cor_templates (
  id uuid primary key default gen_random_uuid(), name text not null, is_default boolean not null default false,
  layout jsonb not null default '{}'::jsonb,   -- the look: company, unit, address, colours, style, band, qr, opening, closing, font size
  preset jsonb not null default '{}'::jsonb,   -- the words it starts with: subject, body, cc
  created_by uuid default auth.uid(), updated_at timestamptz not null default now()
);
create unique index if not exists cor_templates_default on cor_templates (is_default) where is_default;

create table if not exists cor_letters (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references master_projects (id) on delete cascade,
  dir text not null check (dir in ('out','in')),
  status text not null default 'draft' check (status in ('draft','to_sign','issued','registered','void')),
  no text, year int, seq int, letter_date date,
  to_honor text not null default '', to_name text not null default '', to_title text not null default '', to_org text not null default '',
  from_name text not null default '', from_title text not null default '', from_org text not null default '',
  cc text not null default '', subject text not null default '', body text not null default '',
  attach_note text not null default '', attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  template_id uuid references cor_templates (id) on delete set null, layout jsonb,   -- the look as issued
  signer_id uuid references profiles (id) on delete set null,
  secret boolean not null default false, urgent boolean not null default false,
  reply_by date, reply_to uuid references cor_letters (id) on delete set null, follows uuid references cor_letters (id) on delete set null,
  their_no text not null default '', their_date date,         -- a received letter: the sender's own number and date
  file_bucket text not null default 'cor-docs', file_path text, file_sha text,
  code text not null unique default 'LT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  check_code text not null default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  cover_no text not null default '', cover_date date,          -- announced again with a covering letter in the company's own system
  source_module text, source_id uuid,
  return_note text not null default '', void_reason text not null default '',
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  issued_by uuid, issued_at timestamptz
);
create unique index if not exists cor_letters_no on cor_letters (year, dir, seq) where seq is not null;
create unique index if not exists cor_letters_source on cor_letters (source_module, source_id) where source_id is not null;
create index if not exists cor_letters_project on cor_letters (project_id, created_at desc);
create index if not exists cor_letters_signer on cor_letters (signer_id) where status = 'to_sign';
create index if not exists cor_letters_reply on cor_letters (reply_to) where reply_to is not null;
create index if not exists cor_letters_file on cor_letters (file_path) where file_path is not null;
create index if not exists cor_letters_files on cor_letters using gin (attachments jsonb_path_ops);

create table if not exists cor_referrals (
  id uuid primary key default gen_random_uuid(), letter_id uuid not null references cor_letters (id) on delete cascade,
  from_user uuid default auth.uid(), to_user uuid not null references profiles (id) on delete cascade,
  purpose text not null default 'action' check (purpose in ('action','reply','info')),
  note text not null default '', due date, seen_at timestamptz, done_at timestamptz, answer text not null default '', created_at timestamptz not null default now()
);
create index if not exists cor_referrals_letter on cor_referrals (letter_id);
create index if not exists cor_referrals_to on cor_referrals (to_user, letter_id);
create table if not exists cor_events (id bigint generated always as identity primary key, letter_id uuid not null references cor_letters (id) on delete cascade, at timestamptz not null default now(), by_user uuid default auth.uid(), step text not null, note text not null default '');
create index if not exists cor_events_letter on cor_events (letter_id);

-- ───────────── who may do what
create or replace function cor_can(p_project uuid, p_what text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and ((p_what in ('view','write','manage') and is_admin_user()) or exists (
    select 1 from cor_people p where p.user_id = auth.uid() and (p.project_id is null or p.project_id = p_project)
      and case p_what when 'view' then true when 'write' then p.can_write or p.can_sign or p.can_manage when 'sign' then p.can_sign when 'manage' then p.can_manage when 'secret' then p.sees_secret else false end));
$f$;
-- the letters the signed-in person may open. A secret letter: its writer, its signer, those it was referred to, and those marked for it.
create or replace function cor_sees(p_id uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and exists (select 1 from cor_letters l where l.id = p_id and (
    l.created_by = auth.uid() or l.signer_id = auth.uid()
    or exists (select 1 from cor_referrals r where r.letter_id = l.id and r.to_user = auth.uid())
    or (cor_can(l.project_id, case when l.status in ('draft','to_sign') then 'write' else 'view' end) and (not l.secret or cor_can(l.project_id, 'secret')))));
$f$;
create or replace function cor_file_ok(p_name text, p_bucket text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from cor_letters l where l.file_bucket = p_bucket and (l.file_path = p_name or l.attachments @> jsonb_build_array(jsonb_build_object('path', p_name))) and cor_sees(l.id));
$f$;
create or replace function cor_referred() returns setof uuid language sql stable security definer set search_path to 'public' as $f$ select letter_id from cor_referrals where to_user = auth.uid() $f$;
-- a person of this project: on its letters' list, or with access to the project itself
create or replace function cor_of_project(p_user uuid, p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from cor_people where user_id = p_user and (project_id is null or project_id = p_project)) or coalesce(rasta_project_scope_ok(p_user, p_project), false) or exists (select 1 from profiles where id = p_user and is_admin);
$f$;

alter table cor_people enable row level security; alter table cor_settings enable row level security; alter table cor_counters enable row level security;
alter table cor_templates enable row level security; alter table cor_letters enable row level security; alter table cor_referrals enable row level security; alter table cor_events enable row level security;
revoke all on cor_people, cor_settings, cor_counters, cor_templates, cor_letters, cor_referrals, cor_events from anon, authenticated;
grant select on cor_people, cor_settings, cor_templates, cor_letters, cor_referrals, cor_events to authenticated;
drop policy if exists cor_people_sel on cor_people;
create policy cor_people_sel on cor_people for select to authenticated using (user_id = (select auth.uid()) or (select is_admin_user()) or (project_id is null) or cor_can(project_id, 'view'));
drop policy if exists cor_settings_sel on cor_settings;
create policy cor_settings_sel on cor_settings for select to authenticated using (true);
drop policy if exists cor_templates_sel on cor_templates;
create policy cor_templates_sel on cor_templates for select to authenticated using ((select is_admin_user()) or exists (select 1 from cor_people p where p.user_id = (select auth.uid())));
drop policy if exists cor_letters_sel on cor_letters;
create policy cor_letters_sel on cor_letters for select to authenticated using (
  created_by = (select auth.uid()) or signer_id = (select auth.uid()) or id in (select cor_referred())
  or (cor_can(project_id, case when status in ('draft','to_sign') then 'write' else 'view' end) and (not secret or cor_can(project_id, 'secret'))));
drop policy if exists cor_referrals_sel on cor_referrals;
create policy cor_referrals_sel on cor_referrals for select to authenticated using (to_user = (select auth.uid()) or from_user = (select auth.uid()) or cor_sees(letter_id));
drop policy if exists cor_events_sel on cor_events;
create policy cor_events_sel on cor_events for select to authenticated using (cor_sees(letter_id));

-- files: <project>/<who put it there>/<file>
insert into storage.buckets (id, name, public, file_size_limit) values ('cor-docs', 'cor-docs', false, 26214400) on conflict (id) do nothing;
create or replace function cor_file_project(p_name text) returns uuid language sql immutable as $f$ select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then split_part(p_name, '/', 1)::uuid end $f$;
drop policy if exists cor_docs_read on storage.objects;
create policy cor_docs_read on storage.objects for select to authenticated using (bucket_id = 'cor-docs' and (split_part(name, '/', 2) = (select auth.uid())::text or cor_file_ok(name, 'cor-docs')));
drop policy if exists cor_docs_insert on storage.objects;
create policy cor_docs_insert on storage.objects for insert to authenticated with check (bucket_id = 'cor-docs' and split_part(name, '/', 2) = (select auth.uid())::text and cor_can(cor_file_project(name), 'write'));

-- ───────────── numbers: one row of numbers for each year and direction, given only when a letter is signed or registered
create or replace function cor_today() returns date language sql stable as $f$ select (now() at time zone 'Asia/Tehran')::date $f$;
create or replace function cor_jalali_year(d date) returns int language plpgsql immutable as $f$
declare gy int := extract(year from d); gm int := extract(month from d); gy2 int; days int; jy int;
begin
  gy2 := case when gm > 2 then gy + 1 else gy end;
  days := 355666 + 365 * gy + (gy2 + 3) / 4 - (gy2 + 99) / 100 + (gy2 + 399) / 400 + extract(day from d)::int + (array[0,31,59,90,120,151,181,212,243,273,304,334])[gm];
  jy := -1595 + 33 * (days / 12053); days := days % 12053; jy := jy + 4 * (days / 1461); days := days % 1461;
  return case when days > 365 then jy + (days - 1) / 365 else jy end;
end $f$;
create or replace function cor_give_number(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters; s cor_settings; y int := cor_jalali_year(cor_today()); n int;
begin
  select * into l from cor_letters where id = p_id for update;
  if l.seq is not null then return; end if;
  select * into s from cor_settings where id = 1;
  insert into cor_counters (year, dir, last) values (y, l.dir, 1) on conflict (year, dir) do update set last = cor_counters.last + 1 returning last into n;
  update cor_letters set year = y, seq = n, letter_date = case when dir = 'out' then cor_today() else coalesce(letter_date, cor_today()) end,
    no = replace(replace(replace(s.pattern, '{year}', y::text), '{dir}', case when l.dir = 'out' then s.out_mark else s.in_mark end), '{seq}', case when length(n::text) >= s.digits then n::text else lpad(n::text, s.digits, '0') end) where id = p_id;
end $f$;

-- ───────────── letters
create or replace function cor_save(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters; v_project uuid := (p->>'project_id')::uuid; v_id uuid; v_signer uuid := nullif(p->>'signer_id', '')::uuid; x uuid;
begin
  if p_id is null then
    if not cor_can(v_project, 'write') then raise exception 'not_allowed' using errcode = '42501'; end if;
    if coalesce(p->>'dir', '') not in ('out','in') then raise exception 'letter_incomplete'; end if;
    insert into cor_letters (project_id, dir) values (v_project, p->>'dir') returning id into v_id;
    insert into cor_events (letter_id, step) values (v_id, 'create');
  else
    select * into l from cor_letters where id = p_id for update;
    if l.id is null or not cor_sees(p_id) then raise exception 'not_found'; end if;
    if l.source_id is not null or l.status not in ('draft','to_sign') then raise exception 'letter_locked'; end if;
    -- a letter waiting for a signature is changed only by its signer
    if not cor_can(l.project_id, 'write') or (l.status = 'to_sign' and l.signer_id is distinct from auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
    v_id := p_id; v_project := l.project_id;
    if l.status = 'to_sign' then v_signer := l.signer_id; end if;
  end if;
  if v_signer is not null and not exists (select 1 from cor_people where user_id = v_signer and can_sign and (project_id is null or project_id = v_project)) then raise exception 'signer_not_allowed'; end if;
  foreach x in array array[nullif(p->>'reply_to', '')::uuid, nullif(p->>'follows', '')::uuid] loop
    if x is not null and (x = v_id or not exists (select 1 from cor_letters where id = x and project_id = v_project and status in ('issued','registered')) or not cor_sees(x)) then raise exception 'thread_invalid'; end if;
  end loop;
  -- only files of this project that this person put there, or that the letter already had: naming another letter's file must not open it
  if exists (select 1 from (select nullif(p->>'file_path', '') f union all select att.v->>'path' from jsonb_array_elements(coalesce(p->'attachments', '[]')) att(v)) q where f is not null
    and f is distinct from l.file_path and not coalesce(l.attachments @> jsonb_build_array(jsonb_build_object('path', f)), false) and (cor_file_project(f) is distinct from v_project or split_part(f, '/', 2) <> auth.uid()::text)) then raise exception 'file_invalid'; end if;
  update cor_letters set to_honor = btrim(coalesce(p->>'to_honor', '')), to_name = btrim(coalesce(p->>'to_name', '')), to_title = btrim(coalesce(p->>'to_title', '')), to_org = btrim(coalesce(p->>'to_org', '')),
    from_name = btrim(coalesce(p->>'from_name', '')), from_title = btrim(coalesce(p->>'from_title', '')), from_org = btrim(coalesce(p->>'from_org', '')),
    cc = coalesce(p->>'cc', ''), subject = btrim(coalesce(p->>'subject', '')), body = coalesce(p->>'body', ''), attach_note = btrim(coalesce(p->>'attach_note', '')), attachments = coalesce(p->'attachments', '[]'),
    template_id = nullif(p->>'template_id', '')::uuid, signer_id = v_signer, secret = coalesce((p->>'secret')::boolean, false), urgent = coalesce((p->>'urgent')::boolean, false),
    reply_by = nullif(p->>'reply_by', '')::date, reply_to = nullif(p->>'reply_to', '')::uuid, follows = nullif(p->>'follows', '')::uuid,
    their_no = btrim(coalesce(p->>'their_no', '')), their_date = nullif(p->>'their_date', '')::date,
    file_path = case when dir = 'in' then nullif(p->>'file_path', '') else file_path end,
    letter_date = case when dir = 'in' then coalesce(nullif(p->>'letter_date', '')::date, cor_today()) else letter_date end, updated_at = now() where id = v_id;
  return v_id;
end $f$;

create or replace function cor_complete(l cor_letters) returns boolean language sql immutable as $f$
  select case l.dir when 'out' then (l.to_name <> '' or l.to_title <> '' or l.to_org <> '') and l.subject <> '' and btrim(l.body) <> '' and l.signer_id is not null
    else l.subject <> '' and (l.from_org <> '' or l.from_name <> '') and l.file_path is not null end $f$;

create or replace function cor_step(p_id uuid, p_step text, p_note text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters; v_note text := btrim(coalesce(p_note, ''));
begin
  select * into l from cor_letters where id = p_id for update;
  if l.id is null or not cor_sees(p_id) then raise exception 'not_found'; end if;
  if p_step = 'send' then
    if l.dir <> 'out' or l.status <> 'draft' or l.source_id is not null then raise exception 'letter_locked'; end if;
    if not cor_can(l.project_id, 'write') then raise exception 'not_allowed' using errcode = '42501'; end if;
    if not cor_complete(l) then raise exception 'letter_incomplete'; end if;
    update cor_letters set status = 'to_sign', return_note = '', updated_at = now() where id = p_id;
  elsif p_step = 'return' then
    if l.status <> 'to_sign' then raise exception 'letter_locked'; end if;
    if auth.uid() is distinct from l.signer_id and auth.uid() is distinct from l.created_by and not cor_can(l.project_id, 'manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
    if v_note = '' then raise exception 'reason_required'; end if;
    update cor_letters set status = 'draft', return_note = v_note, updated_at = now() where id = p_id;
  elsif p_step = 'register' then
    if l.dir <> 'in' or l.status <> 'draft' then raise exception 'letter_locked'; end if;
    if not cor_can(l.project_id, 'write') then raise exception 'not_allowed' using errcode = '42501'; end if;
    if not cor_complete(l) then raise exception 'letter_incomplete'; end if;
    if l.their_no <> '' and exists (select 1 from cor_letters where project_id = l.project_id and dir = 'in' and status = 'registered' and their_no = l.their_no and from_org = l.from_org) then raise exception 'already_registered'; end if;
    perform cor_give_number(p_id);
    update cor_letters set status = 'registered', issued_by = auth.uid(), issued_at = now() where id = p_id;
  elsif p_step = 'void' then
    -- a letter of another module is that module's to correct; only what never went out may be crossed out here
    if l.source_id is not null or l.status = 'void' or l.seq is null and l.status not in ('issued','registered') then raise exception 'letter_locked'; end if;
    if auth.uid() is distinct from l.signer_id and not cor_can(l.project_id, 'manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
    if v_note = '' then raise exception 'reason_required'; end if;
    update cor_letters set status = 'void', void_reason = v_note, updated_at = now() where id = p_id;
  elsif p_step = 'nofollow' then   -- no answer is awaited any more
    if not cor_can(l.project_id, 'write') then raise exception 'not_allowed' using errcode = '42501'; end if;
    update cor_letters set reply_by = null where id = p_id;
  elsif p_step = 'delete' then     -- only what never had a number
    if l.status not in ('draft','to_sign') or l.seq is not null or l.source_id is not null then raise exception 'letter_locked'; end if;
    if auth.uid() is distinct from l.created_by and not cor_can(l.project_id, 'manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
    delete from cor_letters where id = p_id; return;
  else raise exception 'letter_locked'; end if;
  insert into cor_events (letter_id, step, note) values (p_id, p_step, v_note);
end $f$;

-- signing, in two moves: the number is fixed on the letter so the paper can carry it, then the finished paper is stored. A number once given stays with its letter.
create or replace function cor_sign_begin(p_id uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters;
begin
  select * into l from cor_letters where id = p_id for update;
  if l.id is null or not cor_sees(p_id) then raise exception 'not_found'; end if;
  if l.dir <> 'out' or l.status not in ('draft','to_sign') or l.source_id is not null then raise exception 'letter_locked'; end if;
  if l.signer_id is distinct from auth.uid() or not cor_can(l.project_id, 'sign') then raise exception 'signer_only' using errcode = '42501'; end if;
  if not cor_complete(l) then raise exception 'letter_incomplete'; end if;
  update cor_letters set from_name = coalesce((select full_name from profiles where id = auth.uid()), ''),
    from_title = coalesce((select nullif(sign_title, '') from cor_people where user_id = auth.uid() and can_sign and (project_id is null or project_id = l.project_id) order by project_id nulls last limit 1), nullif(l.from_title, ''), '') where id = p_id;
  perform cor_give_number(p_id);
  return (select jsonb_build_object('no', no, 'letter_date', letter_date, 'code', code, 'check', check_code, 'from_name', from_name, 'from_title', from_title) from cor_letters where id = p_id);
end $f$;
create or replace function cor_sign_finish(p_id uuid, p_file text, p_sha text, p_layout jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters;
begin
  select * into l from cor_letters where id = p_id for update;
  if l.id is null then raise exception 'not_found'; end if;
  if l.signer_id is distinct from auth.uid() or not cor_can(l.project_id, 'sign') then raise exception 'signer_only' using errcode = '42501'; end if;
  if l.status not in ('draft','to_sign') or l.seq is null or l.source_id is not null then raise exception 'letter_locked'; end if;
  if cor_file_project(p_file) is distinct from l.project_id or split_part(p_file, '/', 2) <> auth.uid()::text or coalesce(p_sha, '') !~ '^[0-9a-f]{64}$' then raise exception 'letter_incomplete'; end if;
  update cor_letters set status = 'issued', file_path = p_file, file_sha = p_sha, layout = p_layout, issued_by = auth.uid(), issued_at = now(), updated_at = now() where id = p_id;
  insert into cor_events (letter_id, step) values (p_id, 'issue');
end $f$;

create or replace function cor_cover(p_id uuid, p_no text, p_date date) returns void language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters;
begin
  select * into l from cor_letters where id = p_id for update;
  if l.id is null or not cor_can(l.project_id, 'write') or not cor_sees(p_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if l.status <> 'issued' then raise exception 'letter_locked'; end if;
  update cor_letters set cover_no = btrim(coalesce(p_no, '')), cover_date = p_date where id = p_id;
  insert into cor_events (letter_id, step, note) values (p_id, 'cover', btrim(coalesce(p_no, '')));
end $f$;

-- ───────────── referrals: whoever can open a letter can pass it on
create or replace function cor_refer(p_id uuid, p_users uuid[], p_purpose text, p_note text, p_due date) returns int language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters; u uuid; n int := 0;
begin
  select * into l from cor_letters where id = p_id;
  if l.id is null or not cor_sees(p_id) then raise exception 'not_found'; end if;
  if l.status not in ('issued','registered') then raise exception 'letter_locked'; end if;
  if coalesce(cardinality(p_users), 0) = 0 then raise exception 'letter_incomplete'; end if;
  foreach u in array (select array_agg(distinct x) from unnest(p_users) x) loop
    if u = auth.uid() or not cor_of_project(u, l.project_id) then raise exception 'person_not_in_project'; end if;
    if exists (select 1 from cor_referrals where letter_id = p_id and to_user = u and done_at is null) then continue; end if;   -- it already waits for them
    insert into cor_referrals (letter_id, to_user, purpose, note, due) values (p_id, u, p_purpose, btrim(coalesce(p_note, '')), p_due); n := n + 1;
  end loop;
  if n > 0 then insert into cor_events (letter_id, step, note) values (p_id, 'refer', btrim(coalesce(p_note, ''))); end if;
  return n;
end $f$;
create or replace function cor_refer_step(p_id uuid, p_step text, p_answer text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare r cor_referrals;
begin
  select * into r from cor_referrals where id = p_id for update;
  if r.id is null or r.to_user is distinct from auth.uid() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if r.done_at is not null then return; end if;
  if p_step = 'seen' then update cor_referrals set seen_at = coalesce(seen_at, now()), done_at = case when purpose = 'info' then now() end where id = p_id; return; end if;
  if p_step <> 'done' then raise exception 'letter_locked'; end if;
  if btrim(coalesce(p_answer, '')) = '' then raise exception 'reason_required'; end if;
  update cor_referrals set seen_at = coalesce(seen_at, now()), done_at = now(), answer = btrim(p_answer) where id = p_id;
  insert into cor_events (letter_id, step, note) values (r.letter_id, 'done', btrim(p_answer));
end $f$;

-- ───────────── who, looks, numbers
create or replace function cor_person_save(p_project uuid, p_user uuid, p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  -- a project's own manager looks after its list; signing, managing and «every project» are given by the administrator
  if not is_admin_user() and (p_project is null or not cor_can(p_project, 'manage') or coalesce((p->>'can_sign')::boolean, false) or coalesce((p->>'can_manage')::boolean, false) or coalesce((p->>'sees_secret')::boolean, false)
    or exists (select 1 from cor_people where project_id = p_project and user_id = p_user and (can_sign or can_manage or sees_secret))) then raise exception 'admin_only' using errcode = '42501'; end if;
  if p_project is not null and not (coalesce(rasta_project_scope_ok(p_user, p_project), false) or exists (select 1 from profiles where id = p_user and is_admin)) then raise exception 'person_not_in_project'; end if;
  delete from cor_people where user_id = p_user and project_id is not distinct from p_project;
  insert into cor_people (project_id, user_id, can_write, can_sign, can_manage, sees_secret, sign_title) values (p_project, p_user, coalesce((p->>'can_write')::boolean, false), coalesce((p->>'can_sign')::boolean, false), coalesce((p->>'can_manage')::boolean, false), coalesce((p->>'sees_secret')::boolean, false), btrim(coalesce(p->>'sign_title', '')));
end $f$;
create or replace function cor_person_remove(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare x cor_people;
begin
  select * into x from cor_people where id = p_id;
  if x.id is null then return; end if;
  if not is_admin_user() and (x.project_id is null or not cor_can(x.project_id, 'manage') or x.can_sign or x.can_manage or x.sees_secret) then raise exception 'admin_only' using errcode = '42501'; end if;
  delete from cor_people where id = p_id;
end $f$;
create or replace function cor_may_design() returns boolean language sql stable security definer set search_path to 'public' as $f$ select is_admin_user() or exists (select 1 from cor_people where user_id = auth.uid() and can_manage) $f$;
create or replace function cor_template_save(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare v_id uuid := p_id;
begin
  if not cor_may_design() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if btrim(coalesce(p->>'name', '')) = '' then raise exception 'letter_incomplete'; end if;
  if coalesce((p->>'is_default')::boolean, false) then update cor_templates set is_default = false where is_default and id is distinct from p_id; end if;
  if v_id is null then insert into cor_templates (name) values (btrim(p->>'name')) returning id into v_id; end if;
  update cor_templates set name = btrim(p->>'name'), is_default = coalesce((p->>'is_default')::boolean, false), layout = coalesce(p->'layout', '{}'), preset = coalesce(p->'preset', '{}'), updated_at = now() where id = v_id;
  return v_id;
end $f$;
create or replace function cor_template_remove(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
begin if not cor_may_design() then raise exception 'not_allowed' using errcode = '42501'; end if; delete from cor_templates where id = p_id; end $f$;
create or replace function cor_settings_save(p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  if coalesce(p->>'pattern', '') not like '%{seq}%' or p->>'pattern' not like '%{year}%' or p->>'pattern' not like '%{dir}%' or btrim(coalesce(p->>'out_mark', '')) = '' or btrim(p->>'out_mark') = btrim(coalesce(p->>'in_mark', '')) then raise exception 'pattern_invalid'; end if;
  update cor_settings set pattern = btrim(p->>'pattern'), digits = (p->>'digits')::int, out_mark = btrim(p->>'out_mark'), in_mark = btrim(coalesce(p->>'in_mark', '')) where id = 1;
end $f$;

-- ───────────── what waits for the signed-in person (the «نامه‌ها» tab of the inbox), and whether the module is theirs at all
create or replace function cor_member() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and (is_admin_user() or exists (select 1 from cor_people where user_id = auth.uid()) or exists (select 1 from cor_referrals where to_user = auth.uid())) $f$;
create or replace function cor_my_work() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  with me as (select auth.uid() u), w as (
    select 'sign' kind, l.id letter_id, null::uuid ref_id, l.reply_by due, l.updated_at since, '' note, null::uuid by_user from cor_letters l, me where l.status = 'to_sign' and l.signer_id = me.u
    union all select 'returned', l.id, null, null, l.updated_at, l.return_note, l.signer_id from cor_letters l, me where l.status = 'draft' and l.return_note <> '' and l.created_by = me.u
    union all select r.purpose, r.letter_id, r.id, r.due, r.created_at, r.note, r.from_user from cor_referrals r join cor_letters x on x.id = r.letter_id and x.status <> 'void', me where r.to_user = me.u and r.done_at is null
    union all select 'overdue', l.id, null, l.reply_by, l.issued_at, '', null from cor_letters l, me where l.status = 'issued' and l.reply_by < cor_today() and me.u in (l.created_by, l.issued_by) and not exists (select 1 from cor_letters a where a.reply_to = l.id and a.status = 'registered'))
  select jsonb_build_object('member', cor_member(),
    'items', coalesce((select jsonb_agg(jsonb_build_object('kind', w.kind, 'letter_id', w.letter_id, 'ref_id', w.ref_id, 'due', w.due, 'since', w.since, 'note', w.note, 'by', (select full_name from profiles where id = w.by_user),
      'no', l.no, 'subject', l.subject, 'urgent', l.urgent, 'secret', l.secret, 'dir', l.dir, 'project_id', l.project_id, 'project', (select official_name from master_projects where id = l.project_id),
      'party', case when l.dir = 'in' then coalesce(nullif(l.from_org, ''), l.from_name) else coalesce(nullif(l.to_org, ''), nullif(l.to_name, ''), l.to_title) end) order by l.urgent desc, w.due nulls last, w.since) from w join cor_letters l on l.id = w.letter_id), '[]'))
  from me where me.u is not null;
$f$;

-- ───────────── the QR code of a letter: no sign-in. The code alone says whether it is genuine; the holder of the paper (check code) also sees what it is about
create or replace function cor_look(p_code text, p_check text default null) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select jsonb_build_object('found', true, 'status', l.status, 'no', l.no, 'date', l.letter_date, 'sha', l.file_sha)
    || case when not l.secret and l.check_code = upper(btrim(coalesce(p_check, ''))) then jsonb_build_object('subject', l.subject, 'to', concat_ws('، ', nullif(btrim(concat_ws(' ', nullif(l.to_honor, ''), nullif(l.to_name, ''))), ''), nullif(l.to_title, ''), nullif(l.to_org, '')), 'from', concat_ws('، ', nullif(l.from_name, ''), nullif(l.from_title, '')), 'project', (select official_name from master_projects where id = l.project_id)) else '{}'::jsonb end
    from cor_letters l where l.code = upper(btrim(p_code)) and l.dir = 'out' and l.status in ('issued','void')), jsonb_build_object('found', false));
$f$;

revoke all on function cor_can(uuid, text), cor_sees(uuid), cor_file_ok(text, text), cor_referred(), cor_of_project(uuid, uuid), cor_give_number(uuid), cor_save(uuid, jsonb), cor_step(uuid, text, text), cor_sign_begin(uuid), cor_sign_finish(uuid, text, text, jsonb), cor_cover(uuid, text, date),
  cor_refer(uuid, uuid[], text, text, date), cor_refer_step(uuid, text, text), cor_person_save(uuid, uuid, jsonb), cor_person_remove(uuid), cor_may_design(), cor_template_save(uuid, jsonb), cor_template_remove(uuid), cor_settings_save(jsonb), cor_member(), cor_my_work(), cor_look(text, text) from public, anon, authenticated;
grant execute on function cor_can(uuid, text), cor_sees(uuid), cor_file_ok(text, text), cor_referred(), cor_file_project(text), cor_save(uuid, jsonb), cor_step(uuid, text, text), cor_sign_begin(uuid), cor_sign_finish(uuid, text, text, jsonb), cor_cover(uuid, text, date),
  cor_refer(uuid, uuid[], text, text, date), cor_refer_step(uuid, text, text), cor_person_save(uuid, uuid, jsonb), cor_person_remove(uuid), cor_may_design(), cor_template_save(uuid, jsonb), cor_template_remove(uuid), cor_settings_save(jsonb), cor_member(), cor_my_work() to authenticated;
grant execute on function cor_look(text, text) to anon, authenticated;
