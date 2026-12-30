-- ============================================================================
-- «دستیار جلسه» — the voice assistant of the minutes centre (office/008). It adds nothing parallel: minutes, people, topics,
-- resolutions, signatures and the actions of the issues module stay where they are. New are only
--   ofc_vc_records    a recording (or a file handed in) of one set of minutes · ofc_vc_keys its secret key (no client reads the table)
--   ofc_vc_parts      its sound in pieces of about two minutes, each encrypted in the private bucket office-audio
--   ofc_vc_speakers   the voices of the meeting and the person of the minutes each one is · ofc_vc_voices their voice vectors
--   ofc_vc_segments   the talk in turns: from when to when, which voice, the text as the engine wrote it (never changed) and as corrected
--   ofc_vc_runs / ofc_vc_items  an analysis and what it proposes; nothing enters the minutes until a person accepts it
--   ofc_vc_prints     a voice sample a person keeps for later meetings, only by his own consent, never readable
-- Who: the sound and the raw talk are narrower than the minutes — the office, the writer, the secretary and the chair; the others who were
-- present only when the secretary opens a recording to them. Writing: whoever may edit the draft (ofc_mn_can_edit).
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/office_020_rollback.sql.
-- ============================================================================
alter table ofc_mn_settings add column if not exists voice_on boolean not null default true;
alter table ofc_mn_settings add column if not exists voice_keep_days int not null default 0;     -- 0: the sound is kept; else removed so many days after the minutes became final
alter table ofc_mn_settings drop constraint if exists ofc_mn_settings_voice_ck, add constraint ofc_mn_settings_voice_ck check (voice_keep_days between 0 and 3650);

create table if not exists ofc_vc_records (
  id uuid primary key default gen_random_uuid(), minutes_id uuid not null references ofc_minutes(id) on delete cascade,
  kind text not null check (kind in ('live', 'file')), name text not null default '', state text not null default 'open' check (state in ('open', 'closed')),
  ms int not null default 0, told boolean not null default false, told_by uuid, told_at timestamptz,
  /* stays inside: no piece of it goes to an outside engine */ inside boolean not null default false, /* the people who were present may listen */ shared boolean not null default false,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), sound_gone_at timestamptz, sound_gone_by uuid, sound_gone_why text not null default '',
  constraint ofc_vc_records_told_ck check (told));
create index if not exists ofc_vc_records_m on ofc_vc_records (minutes_id, created_at);
create table if not exists ofc_vc_keys (record_id uuid primary key references ofc_vc_records(id) on delete cascade, key text not null);
create table if not exists ofc_vc_parts (
  id uuid primary key default gen_random_uuid(), record_id uuid not null references ofc_vc_records(id) on delete cascade, minutes_id uuid not null references ofc_minutes(id) on delete cascade,
  n int not null check (n >= 0), from_ms int not null check (from_ms >= 0), ms int not null check (ms > 0), path text not null, mime text not null default 'audio/mpeg', bytes int not null default 0,
  sha256 text not null default '', created_at timestamptz not null default now(), unique (record_id, n));
create index if not exists ofc_vc_parts_m on ofc_vc_parts (minutes_id);
create table if not exists ofc_vc_speakers (
  id uuid primary key default gen_random_uuid(), minutes_id uuid not null references ofc_minutes(id) on delete cascade, n int not null,
  person_id uuid references ofc_minutes_people(id) on delete set null, name text not null default '',
  how text not null default '' check (how in ('', 'intro', 'print', 'hand')), sure real not null default 0, why text not null default '',
  confirmed_by uuid, confirmed_at timestamptz, created_at timestamptz not null default now(), unique (minutes_id, n));
create table if not exists ofc_vc_voices (
  part_id uuid not null references ofc_vc_parts(id) on delete cascade, voice int not null, minutes_id uuid not null references ofc_minutes(id) on delete cascade,
  vector real[] not null check (cardinality(vector) between 16 and 1024), seconds real not null default 0, speaker_id uuid references ofc_vc_speakers(id) on delete set null, primary key (part_id, voice));
create index if not exists ofc_vc_voices_m on ofc_vc_voices (minutes_id);
create index if not exists ofc_vc_voices_s on ofc_vc_voices (speaker_id);
create table if not exists ofc_vc_segments (
  id uuid primary key default gen_random_uuid(), minutes_id uuid not null references ofc_minutes(id) on delete cascade,
  record_id uuid references ofc_vc_records(id) on delete cascade, part_id uuid references ofc_vc_parts(id) on delete cascade, voice int,
  from_ms int not null default 0, to_ms int not null default 0, at timestamptz not null default now(), /* order of the whole meeting */ ord double precision not null default 0,
  speaker_id uuid references ofc_vc_speakers(id) on delete set null, by_hand boolean not null default false /* the speaker of this turn was set by a person */, sure real not null default 0,
  raw text, text text not null default '', note text not null default '', typed boolean not null default false /* written by a person, not from sound */,
  state text not null default 'new' check (state in ('new', 'wait', 'work', 'done', 'empty', 'failed')), engine text not null default '', error text not null default '', tries int not null default 0,
  asked_by uuid, taken_at timestamptz, edited_by uuid, edited_at timestamptz, created_by uuid default auth.uid());
create index if not exists ofc_vc_segments_m on ofc_vc_segments (minutes_id, ord);
create index if not exists ofc_vc_segments_p on ofc_vc_segments (part_id, voice);
create index if not exists ofc_vc_segments_r on ofc_vc_segments (record_id);
create index if not exists ofc_vc_segments_s on ofc_vc_segments (speaker_id);
create index if not exists ofc_vc_segments_wait on ofc_vc_segments (state, at) where state in ('wait', 'work');
create table if not exists ofc_vc_runs (
  id uuid primary key default gen_random_uuid(), minutes_id uuid not null references ofc_minutes(id) on delete cascade, by_user uuid, at timestamptz not null default now(),
  state text not null default 'work' check (state in ('work', 'done', 'failed')), model text not null default '', error text not null default '', turns int not null default 0,
  /* the official wording of what was discussed: [{topic_id, title, text, segments}] */ talk jsonb not null default '[]');
create index if not exists ofc_vc_runs_m on ofc_vc_runs (minutes_id, at desc);
create table if not exists ofc_vc_items (
  id uuid primary key default gen_random_uuid(), minutes_id uuid not null references ofc_minutes(id) on delete cascade, run_id uuid references ofc_vc_runs(id) on delete set null,
  kind text not null check (kind in ('decision', 'resolution', 'commitment', 'action', 'followup', 'disagreement', 'open')),
  /* as the machine wrote it; never changed */ title text not null, body text not null default '', quote text not null default '',
  segments uuid[] not null default '{}', at_ms int, topic_id uuid references ofc_minutes_topics(id) on delete set null, topic_title text not null default '', topic_sure boolean not null default false,
  person_id uuid references ofc_minutes_people(id) on delete set null, owner_id uuid, owner_name text not null default '', due_date date, due_quote text not null default '',
  trust text not null default 'check' check (trust in ('sure', 'check', 'open')), why text not null default '',
  state text not null default 'new' check (state in ('new', 'accepted', 'rejected')), /* as the secretary took it */ final_title text, final_body text, resolution_id uuid,
  decided_by uuid, decided_at timestamptz, created_at timestamptz not null default now());
create index if not exists ofc_vc_items_m on ofc_vc_items (minutes_id, created_at);
create index if not exists ofc_vc_items_run on ofc_vc_items (run_id);
create index if not exists ofc_vc_items_res on ofc_vc_items (resolution_id) where resolution_id is not null;
create table if not exists ofc_vc_prints (user_id uuid primary key references profiles(id) on delete cascade, vector real[] not null, seconds real not null, consent text not null, at timestamptz not null default now());
create table if not exists ofc_vc_trash (path text primary key, at timestamptz not null default now());

-- ── who
create or replace function ofc_vc_mine(p_edit boolean) returns setof uuid language sql stable security definer set search_path = public as $f$
  select x.id from ofc_minutes x where auth.uid() is not null and x.deleted_at is null
    and (ofc_mn_is_office() or x.created_by = auth.uid() or x.secretary_id = auth.uid() or (not p_edit and x.chair_id = auth.uid()))
    and (not p_edit or x.status in ('draft', 'chair_returned'))
$f$;
/* recordings that the secretary opened to the people who were present */
create or replace function ofc_vc_opened() returns setof uuid language sql stable security definer set search_path = public as $f$
  select r.id from ofc_vc_records r join ofc_minutes x on x.id = r.minutes_id and x.deleted_at is null
   where r.shared and exists (select 1 from ofc_minutes_people p where p.minutes_id = x.id and p.user_id = auth.uid() and p.attendance in ('present', 'online'))
$f$;
create or replace function ofc_vc_can_hear(p_record uuid) returns boolean language sql stable security definer set search_path = public as $f$
  select auth.uid() is not null and exists (select 1 from ofc_vc_records r where r.id = p_record and (r.minutes_id in (select ofc_vc_mine(false)) or r.id in (select ofc_vc_opened())))
$f$;

do $d$ declare t text;
begin
  foreach t in array array['ofc_vc_records', 'ofc_vc_keys', 'ofc_vc_parts', 'ofc_vc_speakers', 'ofc_vc_voices', 'ofc_vc_segments', 'ofc_vc_runs', 'ofc_vc_items', 'ofc_vc_prints', 'ofc_vc_trash'] loop
    execute format('alter table %I enable row level security', t); execute format('revoke all on %I from public, anon, authenticated', t); execute format('grant all on %I to service_role', t);
  end loop;
  foreach t in array array['ofc_vc_records', 'ofc_vc_parts', 'ofc_vc_speakers', 'ofc_vc_segments', 'ofc_vc_runs', 'ofc_vc_items'] loop
    execute format('drop policy if exists %I on %I', t || '_sel', t); execute format('grant select on %I to authenticated', t);
    execute format('create policy %I on %I for select to authenticated using (minutes_id in (select ofc_vc_mine(false))%s)', t || '_sel', t,
      case t when 'ofc_vc_records' then ' or id in (select ofc_vc_opened())' when 'ofc_vc_parts' then ' or record_id in (select ofc_vc_opened())' when 'ofc_vc_segments' then ' or record_id in (select ofc_vc_opened())'
             when 'ofc_vc_speakers' then ' or minutes_id in (select r.minutes_id from ofc_vc_records r where r.id in (select ofc_vc_opened()))' else '' end);
  end loop;
  drop policy if exists ofc_vc_voices_sel on ofc_vc_voices; create policy ofc_vc_voices_sel on ofc_vc_voices for select to authenticated using (minutes_id in (select ofc_vc_mine(true)));
  foreach t in array array['ofc_vc_records', 'ofc_vc_parts', 'ofc_vc_speakers', 'ofc_vc_voices', 'ofc_vc_segments'] loop
    execute format('drop policy if exists %I on %I', t || '_ins', t); execute format('create policy %I on %I for insert to authenticated with check (minutes_id in (select ofc_vc_mine(true)))', t || '_ins', t);
  end loop;
  foreach t in array array['ofc_vc_records', 'ofc_vc_speakers', 'ofc_vc_voices', 'ofc_vc_segments', 'ofc_vc_items'] loop
    execute format('drop policy if exists %I on %I', t || '_upd', t); execute format('create policy %I on %I for update to authenticated using (minutes_id in (select ofc_vc_mine(true))) with check (minutes_id in (select ofc_vc_mine(true)))', t || '_upd', t);
  end loop;
end $d$;
-- columns a person may write; everything else is the server's
grant select on ofc_vc_voices to authenticated;
grant insert (id, minutes_id, kind, name, told, inside, shared) on ofc_vc_records to authenticated;
grant update (name, state, ms, inside, shared) on ofc_vc_records to authenticated;
grant insert (id, record_id, minutes_id, n, from_ms, ms, path, mime, bytes, sha256) on ofc_vc_parts to authenticated;
grant insert (id, minutes_id, n, person_id, name, how, sure, why) on ofc_vc_speakers to authenticated;
grant update (person_id, name, how, sure, why) on ofc_vc_speakers to authenticated;
grant insert (part_id, voice, minutes_id, vector, seconds, speaker_id), update (speaker_id) on ofc_vc_voices to authenticated;
grant insert (id, minutes_id, record_id, part_id, voice, from_ms, to_ms, ord, speaker_id, sure, text, note, typed) on ofc_vc_segments to authenticated;
grant update (speaker_id, by_hand, text, note) on ofc_vc_segments to authenticated;
grant update (state, final_title, final_body, resolution_id, topic_id) on ofc_vc_items to authenticated;
-- a line written by hand may be taken out again; what came from the sound may not
drop policy if exists ofc_vc_segments_del on ofc_vc_segments;
create policy ofc_vc_segments_del on ofc_vc_segments for delete to authenticated using (typed and minutes_id in (select ofc_vc_mine(true)));
grant delete on ofc_vc_segments to authenticated;

-- ── rows
create or replace function ofc_vc_rules() returns trigger language plpgsql security definer set search_path = public, extensions as $f$
begin
  if tg_table_name = 'ofc_vc_records' then
    if tg_op = 'INSERT' then
      if not coalesce((select voice_on from ofc_mn_settings where id = 1), true) then raise exception 'ضبط صدا برای صورت‌جلسات خاموش است'; end if;
      new.told_by := auth.uid(); new.told_at := now(); new.created_by := auth.uid();
    elsif auth.uid() is not null and old.inside and not new.inside and exists (select 1 from ofc_vc_segments where record_id = old.id and state = 'work') then new.inside := true; end if;
  elsif tg_table_name = 'ofc_vc_parts' then
    if new.minutes_id is distinct from (select minutes_id from ofc_vc_records where id = new.record_id) or new.path not like new.minutes_id::text || '/' || new.record_id::text || '/%' then raise exception 'bad_part'; end if;
  elsif tg_table_name = 'ofc_vc_speakers' then
    if new.person_id is not null and not exists (select 1 from ofc_minutes_people where id = new.person_id and minutes_id = new.minutes_id) then raise exception 'این شخص در فهرست شرکت‌کنندگان این صورت‌جلسه نیست'; end if;
    if tg_op = 'UPDATE' and auth.uid() is not null and new.how = 'hand' then new.confirmed_by := auth.uid(); new.confirmed_at := now(); new.sure := 1;
    elsif tg_op = 'UPDATE' and new.how <> 'hand' and new.person_id is distinct from old.person_id then new.confirmed_by := null; new.confirmed_at := null; end if;
  elsif tg_table_name = 'ofc_vc_segments' then
    if new.speaker_id is not null and not exists (select 1 from ofc_vc_speakers where id = new.speaker_id and minutes_id = new.minutes_id) then raise exception 'bad_speaker'; end if;
    if tg_op = 'INSERT' then
      if auth.uid() is not null and new.record_id is not null and new.minutes_id is distinct from (select minutes_id from ofc_vc_records where id = new.record_id) then raise exception 'bad_segment'; end if;
      if auth.uid() is not null then new.raw := null; new.state := case when new.typed then 'done' else 'new' end; if not new.typed then new.text := ''; end if; end if;
    else
      -- what the engine wrote is evidence: it is written once
      if old.raw is not null and new.raw is distinct from old.raw then new.raw := old.raw; end if;
      if auth.uid() is not null and (new.text is distinct from old.text or new.speaker_id is distinct from old.speaker_id and new.by_hand) then
        new.edited_by := auth.uid(); new.edited_at := now();
        if new.text is distinct from old.text then insert into ofc_log (tbl, record_id, action, changed, by_user) values ('ofc_vc_segments', new.id, 'update', jsonb_build_object('text', jsonb_build_array(old.text, new.text)), auth.uid()); end if;
      end if;
    end if;
  elsif tg_table_name = 'ofc_vc_items' then
    if auth.uid() is not null and new.state is distinct from old.state then new.decided_by := case when new.state = 'new' then null else auth.uid() end; new.decided_at := case when new.state = 'new' then null else now() end; end if;
  end if;
  return new;
end $f$;
do $d$ declare t text; begin
  foreach t in array array['ofc_vc_records', 'ofc_vc_parts', 'ofc_vc_speakers', 'ofc_vc_segments', 'ofc_vc_items'] loop
    execute format('drop trigger if exists %I on %I', t || '_rules', t); execute format('create trigger %I before insert or update on %I for each row execute function ofc_vc_rules()', t || '_rules', t);
  end loop; end $d$;
create or replace function ofc_vc_new_key() returns trigger language plpgsql security definer set search_path = public, extensions as $f$
begin insert into ofc_vc_keys (record_id, key) values (new.id, encode(gen_random_bytes(32), 'base64')) on conflict do nothing; return null; end $f$;
drop trigger if exists ofc_vc_records_key on ofc_vc_records; create trigger ofc_vc_records_key after insert on ofc_vc_records for each row execute function ofc_vc_new_key();
-- a removed part leaves its file to be removed from the store (the server's tick does it)
create or replace function ofc_vc_part_gone() returns trigger language plpgsql security definer set search_path = public as $f$ begin insert into ofc_vc_trash (path) values (old.path) on conflict do nothing; return null; end $f$;
drop trigger if exists ofc_vc_parts_gone on ofc_vc_parts; create trigger ofc_vc_parts_gone after delete on ofc_vc_parts for each row execute function ofc_vc_part_gone();

-- ── the sound: its key, and taking it away
create or replace function ofc_vc_key(p_record uuid) returns text language plpgsql stable security definer set search_path = public as $f$
begin if not ofc_vc_can_hear(p_record) then raise exception 'not_allowed' using errcode = '42501'; end if; return (select key from ofc_vc_keys where record_id = p_record); end $f$;
/* the writer may take back a whole recording of a draft that nothing in the minutes rests on; removing only the sound is the executive's or the admin's */
create or replace function ofc_vc_drop(p_record uuid, p_sound_only boolean, p_why text) returns void language plpgsql security definer set search_path = public as $f$
declare r ofc_vc_records;
begin
  select * into r from ofc_vc_records where id = p_record for update; if not found then raise exception 'not_found'; end if;
  if length(btrim(coalesce(p_why, ''))) < 3 then raise exception 'دلیل حذف را بنویسید'; end if;
  if p_sound_only then
    if not ofc_mn_is_boss() then raise exception 'حذف فایل صوتی فقط با مجری طرح یا مدیر سامانه است' using errcode = '42501'; end if;
    insert into ofc_vc_trash (path) select path from ofc_vc_parts where record_id = r.id on conflict do nothing;
    delete from ofc_vc_keys where record_id = r.id; update ofc_vc_records set sound_gone_at = now(), sound_gone_by = auth.uid(), sound_gone_why = left(btrim(p_why), 300) where id = r.id;
  else
    if r.minutes_id not in (select ofc_vc_mine(true)) then raise exception 'not_allowed' using errcode = '42501'; end if;
    if exists (select 1 from ofc_vc_items i where i.minutes_id = r.minutes_id and i.state = 'accepted' and exists (select 1 from ofc_vc_segments s where s.record_id = r.id and s.id = any (i.segments))) then raise exception 'مصوبه‌ای بر این صدا تکیه دارد؛ ضبط آن حذف نمی‌شود'; end if;
    delete from ofc_vc_records where id = r.id;
  end if;
  insert into ofc_log (tbl, record_id, action, changed, by_user) values ('ofc_vc_records', p_record, 'delete', jsonb_build_object('minutes_id', r.minutes_id, 'sound_only', p_sound_only, 'why', left(btrim(p_why), 300), 'ms', r.ms), auth.uid());
end $f$;

-- ── voices and people
/* two voices that are one person: everything of the first goes to the second */
create or replace function ofc_vc_join(p_from uuid, p_into uuid) returns void language plpgsql security definer set search_path = public as $f$
declare m uuid;
begin
  select minutes_id into m from ofc_vc_speakers where id = p_into; if m is null or p_from = p_into or m is distinct from (select minutes_id from ofc_vc_speakers where id = p_from) then raise exception 'bad_speaker'; end if;
  if m not in (select ofc_vc_mine(true)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  update ofc_vc_segments set speaker_id = p_into where speaker_id = p_from; update ofc_vc_voices set speaker_id = p_into where speaker_id = p_from; delete from ofc_vc_speakers where id = p_from;
end $f$;
create or replace function ofc_vc_alike(a real[], b real[]) returns real language sql immutable as $f$ select (sum(x * y) / nullif(sqrt(sum(x * x)) * sqrt(sum(y * y)), 0))::real from unnest(a, b) t(x, y) $f$;
/* the people present whose kept sample is close to a voice of this meeting: a name and how close, never the sample */
create or replace function ofc_vc_known(p_minutes uuid) returns table (speaker_id uuid, person_id uuid, alike real) language plpgsql stable security definer set search_path = public as $f$
begin
  if p_minutes not in (select ofc_vc_mine(true)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query select distinct on (v.speaker_id) v.speaker_id, p.id, ofc_vc_alike(v.vector, k.vector) s from ofc_vc_voices v
    join ofc_minutes_people p on p.minutes_id = v.minutes_id and p.attendance in ('present', 'online') join ofc_vc_prints k on k.user_id = p.user_id and cardinality(k.vector) = cardinality(v.vector)
   where v.minutes_id = p_minutes and v.speaker_id is not null and v.seconds >= 3 order by v.speaker_id, s desc nulls last;
end $f$;
create or replace function ofc_vc_print(p_vector real[], p_seconds real, p_consent text) returns void language plpgsql security definer set search_path = public as $f$
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_vector is null then delete from ofc_vc_prints where user_id = auth.uid(); return; end if;
  if cardinality(p_vector) not between 16 and 1024 or coalesce(p_seconds, 0) < 8 or length(btrim(coalesce(p_consent, ''))) < 20 then raise exception 'bad_print'; end if;
  insert into ofc_vc_prints (user_id, vector, seconds, consent) values (auth.uid(), p_vector, p_seconds, left(p_consent, 600)) on conflict (user_id) do update set vector = excluded.vector, seconds = excluded.seconds, consent = excluded.consent, at = now();
end $f$;
create or replace function ofc_vc_my_print() returns timestamptz language sql stable security definer set search_path = public as $f$ select at from ofc_vc_prints where user_id = auth.uid() $f$;

-- ── writing the words down: asked by a person, done by the server's function a few turns at a time
create or replace function ofc_vc_ask(p_minutes uuid, p_again boolean default false) returns int language plpgsql security definer set search_path = public as $f$
declare n int;
begin
  if p_minutes not in (select ofc_vc_mine(true)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  update ofc_vc_segments s set state = 'wait', asked_by = auth.uid(), at = now(), tries = 0, error = '' from ofc_vc_records r
   where s.minutes_id = p_minutes and r.id = s.record_id and not r.inside and r.sound_gone_at is null and (s.state = 'new' or p_again and s.state = 'failed');
  get diagnostics n = row_count; return n;
end $f$;
create or replace function ofc_vc_take(p_n int, p_minutes uuid default null) returns table (id uuid, minutes_id uuid, record_id uuid, part_id uuid, from_ms int, to_ms int, part_from int, path text, mime text, key text, asked_by uuid, tries int)
language sql security definer set search_path = public as $f$
  with pick as (select s.id from ofc_vc_segments s where (s.state = 'wait' or s.state = 'work' and s.taken_at < now() - interval '3 minutes') and (p_minutes is null or s.minutes_id = p_minutes) order by s.at, s.ord limit greatest(1, least(p_n, 60)) for update skip locked),
  got as (update ofc_vc_segments s set state = 'work', taken_at = now(), tries = s.tries + 1 from pick where s.id = pick.id returning s.*)
  select g.id, g.minutes_id, g.record_id, g.part_id, g.from_ms, g.to_ms, p.from_ms, p.path, p.mime, k.key, g.asked_by, g.tries from got g join ofc_vc_parts p on p.id = g.part_id join ofc_vc_keys k on k.record_id = g.record_id order by p.path, g.from_ms
$f$;
/* the sound of minutes that became final so many days ago (the rule of the settings), for the server's tick */
create or replace function ofc_vc_sweep() returns int language plpgsql security definer set search_path = public as $f$
declare d int; n int := 0; r record;
begin
  select voice_keep_days into d from ofc_mn_settings where id = 1; if coalesce(d, 0) = 0 then return 0; end if;
  for r in select v.id from ofc_vc_records v join ofc_minutes m on m.id = v.minutes_id where v.sound_gone_at is null and m.status = 'final' and m.finalized_at < now() - make_interval(days => d) limit 50 loop
    insert into ofc_vc_trash (path) select path from ofc_vc_parts where record_id = r.id on conflict do nothing; delete from ofc_vc_keys where record_id = r.id;
    update ofc_vc_records set sound_gone_at = now(), sound_gone_why = 'پایان مهلت نگهداری' where id = r.id; n := n + 1;
  end loop; return n;
end $f$;

do $d$ declare f text; begin
  foreach f in array array['ofc_vc_mine(boolean)', 'ofc_vc_opened()', 'ofc_vc_can_hear(uuid)', 'ofc_vc_key(uuid)', 'ofc_vc_drop(uuid, boolean, text)', 'ofc_vc_join(uuid, uuid)', 'ofc_vc_known(uuid)', 'ofc_vc_print(real[], real, text)', 'ofc_vc_my_print()', 'ofc_vc_ask(uuid, boolean)'] loop
    execute 'revoke all on function ' || f || ' from public, anon'; execute 'grant execute on function ' || f || ' to authenticated, service_role'; end loop;
  foreach f in array array['ofc_vc_take(int, uuid)', 'ofc_vc_sweep()', 'ofc_vc_rules()', 'ofc_vc_new_key()', 'ofc_vc_part_gone()'] loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated'; execute 'grant execute on function ' || f || ' to service_role'; end loop;
end $d$;

-- ── the store: private, encrypted before it is sent; written by whoever may edit the draft, read by whoever may hear
insert into storage.buckets (id, name, public, file_size_limit) values ('office-audio', 'office-audio', false, 26214400) on conflict (id) do nothing;
create or replace function ofc_vc_path(p_name text, p_i int) returns uuid language plpgsql immutable as $f$ begin return split_part(p_name, '/', p_i)::uuid; exception when others then return null; end $f$;
drop policy if exists office_audio_read on storage.objects;
create policy office_audio_read on storage.objects for select to authenticated using (bucket_id = 'office-audio' and (select sec_session_ok()) and ofc_vc_can_hear(ofc_vc_path(name, 2)));
drop policy if exists office_audio_write on storage.objects;
-- (objects.name, spelled out: a recording has a name too, and inside the subquery a bare one would be the recording's)
create policy office_audio_write on storage.objects for insert to authenticated with check (bucket_id = 'office-audio' and (select sec_session_ok()) and ofc_vc_path(objects.name, 1) in (select ofc_vc_mine(true))
  and exists (select 1 from ofc_vc_records r where r.id = ofc_vc_path(objects.name, 2) and r.minutes_id = ofc_vc_path(objects.name, 1)));

-- the assistant is a part of its own in «هوش مصنوعی»: the admin chooses its model, or turns it off
do $d$ begin
  if to_regclass('public.ai_choice') is not null then
    alter table ai_choice drop constraint if exists ai_choice_part_check;
    alter table ai_choice add constraint ai_choice_part_check check (part in ('letters', 'review', 'films', 'issues', 'missions', 'reports', 'execution', 'competency', 'minutes'));
  end if;
end $d$;
-- the company's terms (correspondence/008) help here too
do $d$ begin
  if to_regclass('public.cor_terms') is not null then
    create or replace function ofc_vc_terms() returns table (term text, wrong text[], en text) language sql stable security definer set search_path = public as $f$ select t.term, t.wrong, t.en from cor_terms t where auth.uid() is not null and ofc_mn_can_create() order by t.term $f$;
  else
    create or replace function ofc_vc_terms() returns table (term text, wrong text[], en text) language sql stable security definer set search_path = public as $f$ select ''::text, '{}'::text[], ''::text where false $f$;
  end if;
  revoke all on function ofc_vc_terms() from public, anon; grant execute on function ofc_vc_terms() to authenticated;
end $d$;
notify pgrst, 'reload schema';
