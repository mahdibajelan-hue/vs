-- execution/090: the way out for the stamped documents. After the freeze, the head of engineering makes a numbered package of
-- the stamped (AFD / AFC) copies for one receiver — an annex of a contract, the supervision consultant, the contractor — and
-- the system keeps who got which revision of what, by its fingerprint.
--   ex_bd_releases         one row per package; its documents are written down as they were that day and never change
--   ex_bd_release_open     makes it: only documents of the certificate in force, and only with a stamped copy of the frozen revision
--   ex_bd_release_files    the files of a package, for whoever makes the download; every download is noted
--   ex_bd_release_void     withdraws one, with a reason
--   ex_release_look(code)  public: the QR code of the package's list says which of its documents still count today
-- ex_bd_freeze_data also returns the packages and the stamped copies. Needs 084–089. Idempotent.
-- Rollback: rollback/execution_090_rollback.sql
create table if not exists ex_bd_releases (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references master_projects(id) on delete cascade, freeze_id uuid not null references ex_bd_freezes(id) on delete cascade,
  no int not null, code text not null, check_code text not null unique, kind text not null check (kind in ('contract', 'supervision', 'builder', 'operator', 'archive', 'other')),
  recipient text not null, subject text not null default '', letter_no text not null default '', letter_date date, note text not null default '', docs jsonb not null,
  replaces uuid references ex_bd_releases(id) on delete set null, status text not null default 'issued' check (status in ('issued', 'void')), reason text not null default '',
  created_by uuid default auth.uid(), created_name text not null default '', created_at timestamptz not null default now(), log jsonb not null default '[]', unique (project_id, no)
);
create index if not exists ex_bd_releases_freeze on ex_bd_releases (freeze_id);
create index if not exists ex_bd_releases_replaces on ex_bd_releases (replaces) where replaces is not null;
alter table ex_bd_releases enable row level security;
revoke all on ex_bd_releases from anon, authenticated; -- through the functions below only

/* the stamped copy of one very revision: made by the system for that round, or uploaded with the same revision */
create or replace function public.ex_bd_copy_of(p_doc uuid, p_cycle uuid) returns uuid language sql stable security definer set search_path to 'public' as $f$
  select a.id from ex_eng_afd a join ex_eng_doc_cycles c on c.id = p_cycle where a.doc_id = p_doc and a.voided_at is null and (a.cycle_id = p_cycle or (a.cycle_id is null and a.rev = c.rev)) order by a.uploaded_at desc limit 1 $f$;
/* what a copy given out is worth today: ok · review (a newer revision is on its way) · old · void */
create or replace function public.ex_bd_release_state(p_doc uuid, p_cycle uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select case when d.id is null or d.status = 'superseded' or c.result is distinct from 'approved' or ex_bd_copy_of(p_doc, p_cycle) is null then 'void'
    when exists (select 1 from ex_eng_doc_cycles y where y.doc_id = p_doc and y.seq > c.seq and y.result = 'approved') then 'old'
    when ex_bd_change_of(p_doc) is not null or exists (select 1 from ex_eng_doc_cycles y where y.doc_id = p_doc and y.seq > c.seq and y.result <> 'withdrawn') then 'review' else 'ok' end
  from (select 1) o left join ex_eng_docs d on d.id = p_doc left join ex_eng_doc_cycles c on c.id = p_cycle $f$;

create or replace function public.ex_bd_release_open(p_project uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare f ex_bd_freezes; ids uuid[]; v uuid; n int; bad text; r uuid := nullif(p->>'replaces', '')::uuid; j jsonb; h bytea;
begin
  perform ex_bd_begin(p_project); perform ex_bd_need_head(p_project);
  select * into f from ex_bd_freezes where project_id = p_project and status = 'frozen';
  if f.id is null then raise exception 'خروج مدارک پس از صدور گواهی تثبیت ممکن است.'; end if;
  if length(btrim(coalesce(p->>'recipient', ''))) < 2 then raise exception 'گیرندهٔ مدارک را بنویسید.'; end if;
  select array_agg(distinct z::uuid) into ids from jsonb_array_elements_text(coalesce(p->'docs', '[]')) z;
  if coalesce(cardinality(ids), 0) = 0 then raise exception 'دست‌کم یک مدرک را انتخاب کنید.'; end if;
  if exists (select 1 from unnest(ids) i where not exists (select 1 from ex_bd_freeze_docs x where x.freeze_id = f.id and x.doc_id = i)) then raise exception 'فقط مدارک گواهی تثبیت جاری خارج می‌شوند.'; end if;
  select string_agg(q.doc_no, '، ') into bad from (select x.doc_no from ex_bd_freeze_docs x where x.freeze_id = f.id and x.doc_id = any (ids) and ex_bd_copy_of(x.doc_id, x.cycle_id) is null order by x.pos limit 8) q;
  if bad is not null then raise exception 'این مدارک هنوز نسخهٔ مهرشده ندارند: %', bad; end if;
  if r is not null and not exists (select 1 from ex_bd_releases where id = r and project_id = p_project and status = 'issued') then raise exception 'بستهٔ پیشین پیدا نشد.'; end if;
  select jsonb_agg(jsonb_build_object('doc', x.doc_id, 'cycle', x.cycle_id, 'copy', a.id, 'no', x.doc_no, 'title', x.title, 'disc', x.discipline, 'rev', x.rev, 'approved_on', x.approved_on, 'stamp', a.stamps->0->>'code', 'path', a.file_path, 'size', a.size_bytes, 'sha', lower(a.sha256)) order by x.pos)
    into j from ex_bd_freeze_docs x join ex_eng_afd a on a.id = ex_bd_copy_of(x.doc_id, x.cycle_id) where x.freeze_id = f.id and x.doc_id = any (ids);
  select coalesce(max(no), 0) + 1 into n from ex_bd_releases where project_id = p_project;
  h := decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex');
  insert into ex_bd_releases (project_id, freeze_id, no, code, check_code, kind, recipient, subject, letter_no, letter_date, note, docs, replaces, created_name, log)
    values (p_project, f.id, n, ex_project_tag(p_project) || '-BD-REL-' || lpad(n::text, 3, '0'),
      -- 50 random bits; bytes 6–8 of a uuid are not random
      'RL-' || (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(h, i) % 32 + 1, 1), '' order by i) from unnest(array[0, 1, 2, 3, 4, 5, 9, 10, 11, 12]) i),
      coalesce(nullif(p->>'kind', ''), 'other'), btrim(p->>'recipient'), btrim(coalesce(p->>'subject', '')), btrim(coalesce(p->>'letter_no', '')), nullif(p->>'letter_date', '')::date, btrim(coalesce(p->>'note', '')), j, r, ex_bd_me(), ex_bd_log('open', '')) returning id into v;
  return v;
end $f$;
/* who may have the files: anyone of the project except the operator's own person */
create or replace function public.ex_bd_release_files(p_id uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare r ex_bd_releases; f ex_bd_freezes;
begin
  select * into r from ex_bd_releases where id = p_id;
  if r.id is null or not app_module_open('basicdesign') or not coalesce(ex_can_view(r.project_id), false) or ex_bd_operator_only(r.project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if r.status <> 'issued' then raise exception 'این بسته باطل شده است.'; end if;
  select * into f from ex_bd_freezes where id = r.freeze_id;
  update ex_bd_releases set log = log || ex_bd_log('download', '') where id = r.id;
  return jsonb_build_object('docs', r.docs, 'check_code', r.check_code, 'freeze', jsonb_build_object('id', f.id, 'code', f.code, 'frozen_on', f.frozen_on, 'docs', (select count(*) from ex_bd_freeze_docs where freeze_id = f.id)), 'project', (select coalesce(nullif(official_name, ''), short_name) from master_projects where id = r.project_id));
end $f$;
create or replace function public.ex_bd_release_void(p_id uuid, p_reason text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare r ex_bd_releases;
begin
  select * into r from ex_bd_releases where id = p_id; if r.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(r.project_id); perform ex_bd_need_head(r.project_id);
  if r.status <> 'issued' then raise exception 'این بسته پیش‌تر باطل شده است.'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'دلیل ابطال را بنویسید.'; end if;
  update ex_bd_releases set status = 'void', reason = btrim(p_reason), log = log || ex_bd_log('void', p_reason) where id = r.id;
end $f$;
/* the packages with today's state of each document; «sent» = its newer revision has already gone out in a package that follows this one */
create or replace function public.ex_bd_release_list(p_project uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select case when not coalesce(ex_can_view(p_project), false) or ex_bd_operator_only(p_project) then '[]'::jsonb else (select coalesce(jsonb_agg((to_jsonb(r) - 'project_id' - 'created_by' - 'docs') || jsonb_build_object('freeze', f.code, 'size', (select coalesce(sum((x->>'size')::bigint), 0) from jsonb_array_elements(r.docs) x),
      'docs', (select jsonb_agg(jsonb_build_object('doc', x->>'doc', 'no', x->>'no', 'title', x->>'title', 'rev', x->>'rev', 'state', case when r.status = 'void' then 'void' else ex_bd_release_state((x->>'doc')::uuid, (x->>'cycle')::uuid) end,
        'sent', exists (select 1 from ex_bd_releases n, jsonb_array_elements(n.docs) y where n.replaces = r.id and n.status = 'issued' and y->>'doc' = x->>'doc' and y->>'cycle' <> x->>'cycle')) order by o) from jsonb_array_elements(r.docs) with ordinality z(x, o))) order by r.no desc), '[]')
    from ex_bd_releases r join ex_bd_freezes f on f.id = r.freeze_id where r.project_id = p_project) end $f$;
/* the stamped copy of every document of the certificate in force */
create or replace function public.ex_bd_release_copies(p_project uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select case when not coalesce(ex_can_view(p_project), false) or ex_bd_operator_only(p_project) then '[]'::jsonb else (select coalesce(jsonb_agg(jsonb_build_object('doc', x.doc_id, 'size', a.size_bytes, 'stamp', a.stamps->0->>'code', 'on', a.stamped_on, 'cr', (select r.cr_number from chg_change_requests r where r.id = ex_bd_change_of(x.doc_id))) order by x.pos), '[]')
    from ex_bd_freezes f join ex_bd_freeze_docs x on x.freeze_id = f.id join ex_eng_afd a on a.id = ex_bd_copy_of(x.doc_id, x.cycle_id) where f.project_id = p_project and f.status = 'frozen') end $f$;
do $$ declare d text; a text := '''changes'', (select coalesce(jsonb_agg((to_jsonb(c)'; begin
  d := pg_get_functiondef('public.ex_bd_freeze_data(uuid)'::regprocedure);
  if position('ex_bd_release_list' in d) = 0 then
    if position(a in d) = 0 then raise exception 'ex_bd_freeze_data is not the expected version'; end if;
    execute replace(d, a, '''releases'', ex_bd_release_list(p_project), ''copies'', ex_bd_release_copies(p_project), ' || a);
  end if;
end $$;
do $$ declare f record; begin
  for f in select oid::regprocedure p, proname n from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ex_bd_copy_of', 'ex_bd_release_state', 'ex_bd_release_open', 'ex_bd_release_files', 'ex_bd_release_void', 'ex_bd_release_list', 'ex_bd_release_copies') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
    if f.n in ('ex_bd_release_open', 'ex_bd_release_files', 'ex_bd_release_void') then execute format('grant execute on function %s to authenticated', f.p); end if;
  end loop;
end $$;
select ex_bd_mirror();

-- ── what the holder of a package may ask, without an account: its list, and what each document is worth today
create or replace function public.ex_release_look(p_code text) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare c text := upper(btrim(coalesce(p_code, ''))); v jsonb;
begin
  if c !~ '^RL-[A-Z2-9]{10}$' then return jsonb_build_object('found', false); end if;
  select q.j into v from (
    select jsonb_build_object('mark', 'AFD', 'code', r.code, 'recipient', r.recipient, 'on', r.created_at, 'status', r.status, 'freeze', f.code, 'next', (select n.code from ex_bd_releases n where n.replaces = r.id and n.status = 'issued' order by n.no desc limit 1),
      'docs', (select jsonb_agg(jsonb_build_object('no', x->>'no', 'title', x->>'title', 'rev', x->>'rev', 'stamp', x->>'stamp', 'sha', x->>'sha', 'state', case when r.status = 'void' then 'void' else ex_bd_release_state((x->>'doc')::uuid, (x->>'cycle')::uuid) end) order by o) from jsonb_array_elements(r.docs) with ordinality z(x, o))) j
      from ex_bd_releases r join ex_bd_freezes f on f.id = r.freeze_id where r.check_code = c
    union all
    select jsonb_build_object('mark', 'AFC', 'code', r.code, 'recipient', r.recipient, 'on', r.created_at, 'status', r.status, 'freeze', f.code, 'next', (select n.code from ex_dd_releases n where n.replaces = r.id and n.status = 'issued' order by n.no desc limit 1),
      'docs', (select jsonb_agg(jsonb_build_object('no', x->>'no', 'title', x->>'title', 'rev', x->>'rev', 'stamp', x->>'stamp', 'sha', x->>'sha', 'state', case when r.status = 'void' then 'void' else ex_dd_release_state((x->>'doc')::uuid, (x->>'cycle')::uuid) end) order by o) from jsonb_array_elements(r.docs) with ordinality z(x, o))) j
      from ex_dd_releases r join ex_dd_freezes f on f.id = r.freeze_id where r.check_code = c) q limit 1;
  perform esg_check_note('release', c, v is not null);
  return case when v is null then jsonb_build_object('found', false) else v || '{"found": true}' end;
end $f$;
revoke all on function public.ex_release_look(text) from public;
grant execute on function public.ex_release_look(text) to anon, authenticated;
notify pgrst, 'reload schema';
