-- 026 — the live file of each piece of goods: its approved ITP, the stations in their order, inspection, waiver, NCR, release note and Final Book.
-- Undo: rollback/026_goods_dossier.sql. Needs 019-025, execution/022, usermgmt/010.
--  A dossier belongs to one line of an order (or to one serial number of it). Once its ITP is approved the goods are controlled:
--   * a stage opens only when every station of the client or the inspector in the earlier stages is passed or waived; no written reason opens a Hold
--   * a Hold is passed by the visit of the assigned inspector and the consultant's confirmation, or by a waiver signed by the consultant AND the
--     project manager of the employer, two people, neither of them the one who asked
--   * a rejected station gives an NCR in the one register of the project (ex_ncr); it is passed by an accepted re-inspection or by a waiver
--   * the release note is issued by the inspector and counts after the consultant's confirmation; no more goods are released, shipped or received than that
--  Every write goes through the functions below; the tables cannot be written or read directly, by anybody. The administrator has no way round.

-- ═════════════ 1. tables
create table if not exists mtl_itp_templates (
  id uuid primary key default gen_random_uuid(), code text not null default '', title text not null, discipline text not null default '', maker text not null default '', -- the factory whose own plan it is; empty: any
  standard text not null default '', rev text not null default '0',
  points jsonb not null default '[]', status text not null default 'draft' check (status in ('draft','approved','retired')),
  approval_ref text not null default '', approved_on date, approved_by uuid, source_name text not null default '', source_path text not null default '', note text not null default '',
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create table if not exists mtl_dossiers (
  id uuid primary key default gen_random_uuid(), master_project_id uuid not null references master_projects (id) on delete cascade, seq int not null, code text not null,
  po_id uuid not null references mtl_purchase_orders (id) on delete cascade, material_id uuid not null references mtl_materials (id) on delete cascade,
  title text not null, qty numeric not null check (qty > 0), unit text not null default '', serial text not null default '', heat_no text not null default '', manufacturer text not null default '', place text not null default '',
  status text not null default 'open' check (status in ('open','cancelled')), controlled boolean not null default false, -- true from the first approved ITP on
  book_rev int not null default 0, book_locked boolean not null default false, book_closed_by uuid, book_closed_at timestamptz, book_note text not null default '',
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), unique (master_project_id, seq));
create index if not exists mtl_dossiers_goods on mtl_dossiers (po_id, material_id);
create unique index if not exists mtl_dossiers_serial on mtl_dossiers (po_id, material_id, serial) where status = 'open' and serial <> '';

create table if not exists mtl_itps (
  id uuid primary key default gen_random_uuid(), dossier_id uuid not null references mtl_dossiers (id) on delete cascade, rev int not null, kind text not null default 'ITP' check (kind in ('ITP','QCP')), doc_no text not null default '', title text not null default '', standard text not null default '',
  template_id uuid references mtl_itp_templates (id) on delete set null, files jsonb not null default '[]', change_note text not null default '', notice_days int not null default 3 check (notice_days between 0 and 90),
  status text not null default 'draft' check (status in ('draft','submitted','reviewed','returned','approved','superseded')),
  prepared_by uuid default auth.uid(), submitted_at timestamptz, reviewed_by uuid, reviewed_at timestamptz, review_note text not null default '',
  approved_by uuid, approved_at timestamptz, authority text not null default '', approval_ref text not null default '', created_at timestamptz not null default now(), unique (dossier_id, rev));
create unique index if not exists mtl_itps_one_open on mtl_itps (dossier_id) where status in ('draft','submitted','reviewed','returned');
create unique index if not exists mtl_itps_one_approved on mtl_itps (dossier_id) where status = 'approved';

create table if not exists mtl_itp_points (
  id uuid primary key default gen_random_uuid(), itp_id uuid not null references mtl_itps (id) on delete cascade, sort int not null, stage text not null, stage_title text not null default '', item_no text not null, title text not null,
  procedure text not null default '', reference text not null default '', criteria text not null default '', frequency text not null default '', remarks text not null default '',
  m text not null default '', c text not null default '', t text not null default '', papers jsonb not null default '[]', is_release boolean not null default false,
  rule text not null default '' check (rule in ('','H','W','A','R')), -- the strictest of what the client and the inspector ask
  status text not null default 'open' check (status in ('open','passed','rejected','waived')), done_at timestamptz, done_by uuid, done_via uuid, unique (itp_id, item_no));

create table if not exists mtl_inspectors (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references master_projects (id) on delete cascade, user_id uuid not null, name text not null default '', agency text not null default '',
  active boolean not null default true, valid_until date, created_by uuid default auth.uid(), created_at timestamptz not null default now(), unique (project_id, user_id));

alter table mtl_inspections add column if not exists dossier_id uuid references mtl_dossiers (id) on delete cascade, add column if not exists point_ids uuid[] not null default '{}', add column if not exists inspector_id uuid references mtl_inspectors (id),
  add column if not exists mode text not null default 'visit' check (mode in ('visit','docs')), add column if not exists results jsonb not null default '[]', -- [{point, result, note}] of the inspector
  add column if not exists advice text not null default '', add column if not exists cover_files jsonb not null default '[]', add column if not exists referred boolean not null default false;
create index if not exists mtl_inspections_dossier on mtl_inspections (dossier_id) where dossier_id is not null;

create table if not exists mtl_waivers (
  id uuid primary key default gen_random_uuid(), dossier_id uuid not null references mtl_dossiers (id) on delete cascade, point_id uuid not null references mtl_itp_points (id) on delete cascade,
  reason text not null, files jsonb not null default '[]', status text not null default 'requested' check (status in ('requested','supported','approved','refused','cancelled')),
  requested_by uuid default auth.uid(), requested_at timestamptz not null default now(), handling text not null default '' check (handling in ('','accept_deviation','keep')),
  consultant_by uuid, consultant_at timestamptz, consultant_ok boolean, consultant_note text not null default '', manager_by uuid, manager_at timestamptz, manager_ok boolean, manager_note text not null default '');
create unique index if not exists mtl_waivers_one on mtl_waivers (point_id) where status in ('requested','supported');

-- comments of the inspector and the consultant, and nonconformities (each with its number in ex_ncr)
create table if not exists mtl_remarks (
  id uuid primary key default gen_random_uuid(), dossier_id uuid not null references mtl_dossiers (id) on delete cascade, point_id uuid references mtl_itp_points (id) on delete set null, inspection_id uuid references mtl_inspections (id) on delete set null,
  kind text not null check (kind in ('comment','ncr')), ncr_id uuid, body text not null, action text not null default '', files jsonb not null default '[]',
  status text not null default 'open' check (status in ('open','answered','closed')), made_by uuid default auth.uid(), made_at timestamptz not null default now(), due_on date,
  answer text not null default '', answer_files jsonb not null default '[]', answered_by uuid, answered_at timestamptz, close_note text not null default '', closed_by uuid, closed_at timestamptz);
create index if not exists mtl_remarks_dossier on mtl_remarks (dossier_id);
alter table mtl_release_notes add column if not exists dossier_id uuid references mtl_dossiers (id) on delete set null; -- the note came out of this file
alter table ex_ncr add column if not exists source text not null default 'execution', add column if not exists dossier_id uuid, add column if not exists point_id uuid;

create table if not exists mtl_dossier_releases (
  id uuid primary key default gen_random_uuid(), dossier_id uuid not null references mtl_dossiers (id) on delete cascade, seq int not null, note_no text not null, qty numeric not null check (qty > 0), note text not null default '', files jsonb not null default '[]',
  status text not null default 'issued' check (status in ('issued','confirmed','returned')), inspector_id uuid references mtl_inspectors (id), issued_by uuid default auth.uid(), issued_at timestamptz not null default now(),
  decided_by uuid, decided_at timestamptz, decide_note text not null default '', release_id uuid references mtl_release_notes (id) on delete set null, unique (dossier_id, seq));

create table if not exists mtl_dossier_docs (
  id uuid primary key default gen_random_uuid(), dossier_id uuid not null references mtl_dossiers (id) on delete cascade, chapter int not null check (chapter between 1 and 12), sort int not null default 0, title text not null,
  need text not null default 'required' check (need in ('required','optional','na')), na_reason text not null default '', before_ship boolean not null default false,
  files jsonb not null default '[]', -- every version stays: [{path, name, rev, at, by}], the last one counts
  link jsonb, -- an approved document of the engineering module, not stored twice: {kind, id, no, title, rev, path, name}
  status text not null default 'missing' check (status in ('missing','submitted','approved','returned')), expires_on date, note text not null default '', submitted_by uuid, submitted_at timestamptz, decided_by uuid, decided_at timestamptz);
create index if not exists mtl_dossier_docs_dossier on mtl_dossier_docs (dossier_id);

create table if not exists mtl_dossier_log (
  id bigint generated always as identity primary key, dossier_id uuid not null references mtl_dossiers (id) on delete cascade, at timestamptz not null default now(), by uuid default auth.uid(), step text not null, point_id uuid, note text not null default '', data jsonb not null default '{}');
create index if not exists mtl_dossier_log_dossier on mtl_dossier_log (dossier_id);

do $$ declare t text; begin
  foreach t in array array['mtl_itp_templates','mtl_dossiers','mtl_itps','mtl_itp_points','mtl_inspectors','mtl_waivers','mtl_remarks','mtl_dossier_releases','mtl_dossier_docs','mtl_dossier_log'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from public, anon, authenticated', t);
  end loop;
end $$;

-- ═════════════ 2. who is who. Strict sides: a role of the project, never the administrator's right
create or replace function mtl_side(p_project uuid, p_side text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and case p_side
    when 'contractor' then exists (select 1 from mtl_project_roles where project_id = p_project and user_id = auth.uid() and active and role in ('contractor','controller'))
    when 'consultant' then exists (select 1 from mtl_project_roles where project_id = p_project and user_id = auth.uid() and active and role = 'consultant')
    when 'manager' then exists (select 1 from master_project_team where project_id = p_project and user_id = auth.uid() and position_key = 'project_manager')
      and not exists (select 1 from mtl_project_roles where project_id = p_project and user_id = auth.uid() and active and role in ('contractor','consultant'))
    when 'employer' then mtl_side(p_project, 'manager') or exists (select 1 from mtl_project_roles where project_id = p_project and user_id = auth.uid() and active and role = 'employer')
    else false end
$f$;
create or replace function mtl_need_side(p_project uuid, variadic p_sides text[]) returns void language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not exists (select 1 from unnest(p_sides) s where mtl_side(p_project, s)) then raise exception 'side_%', p_sides[1] using errcode = '42501'; end if;
end $f$;
/* the active inspector row of the person in this project */
create or replace function mtl_inspector_of(p_project uuid) returns uuid language sql stable security definer set search_path to 'public' as $f$
  select id from mtl_inspectors where project_id = p_project and user_id = auth.uid() and active and (valid_until is null or valid_until >= current_date) $f$;
create or replace function mtl_dossier_sees(p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and app_module_open('material') and (is_admin_user() or rasta_user_can_access_master_project(p_project)) $f$;
create or replace function mtl_dossier_note(p_dossier uuid, p_step text, p_point uuid default null, p_note text default '', p_data jsonb default '{}') returns void language sql security definer set search_path to 'public' as $f$
  insert into mtl_dossier_log (dossier_id, step, point_id, note, data) values (p_dossier, p_step, p_point, coalesce(p_note, ''), coalesce(p_data, '{}')) $f$;
create or replace function mtl_log_kept() returns trigger language plpgsql set search_path to 'public' as $f$
begin
  if pg_trigger_depth() > 1 then return old; end if;
  raise exception 'log_kept';
end $f$;
create or replace trigger trg_mtl_log_kept before update or delete on mtl_dossier_log for each row execute function mtl_log_kept();

/* the dossier, locked for a change; refuses a cancelled one and, for the papers, a closed book */
create or replace function mtl_dossier_open_row(p_id uuid) returns mtl_dossiers language plpgsql security definer set search_path to 'public' as $f$
declare d mtl_dossiers;
begin
  select * into d from mtl_dossiers where id = p_id for update;
  if d.id is null then raise exception 'not_found'; end if;
  if d.status <> 'open' then raise exception 'dossier_closed'; end if;
  return d;
end $f$;
/* every file belongs to the project and has a name */
create or replace function mtl_files_ok(p_project uuid, p_files jsonb) returns jsonb language plpgsql immutable set search_path to 'public' as $f$
begin
  if p_files is null or jsonb_typeof(p_files) = 'null' then return '[]'; end if;
  if jsonb_typeof(p_files) <> 'array' or exists (select 1 from jsonb_array_elements(p_files) f where mtl_file_project(f->>'path') is distinct from p_project or btrim(coalesce(f->>'name', '')) = '') then raise exception 'file_invalid'; end if;
  return p_files;
end $f$;
create or replace function mtl_who(p uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select nullif(full_name, '') from profiles where id = p), (select nullif(name, '') from mtl_inspectors where user_id = p limit 1), '') $f$;

-- ═════════════ 3. the library of ITPs
create or replace function mtl_itp_rule(p_c text, p_t text) returns text language sql immutable set search_path to 'public' as $f$
  select case when 'H' = any (x) then 'H' when 'W' = any (x) or 'SW' = any (x) then 'W' when 'A' = any (x) then 'A' when 'R' = any (x) then 'R' else '' end
  from (select string_to_array(upper(coalesce(p_c, '')) || '/' || upper(coalesce(p_t, '')), '/') x) z $f$;
/* the rows of a plan as they are stored; refuses what cannot be a plan */
create or replace function mtl_itp_clean(p jsonb) returns jsonb language plpgsql immutable set search_path to 'public' as $f$
declare v jsonb;
begin
  if jsonb_typeof(coalesce(p, 'null')) <> 'array' or jsonb_array_length(p) = 0 then raise exception 'itp_empty'; end if;
  if jsonb_array_length(p) > 500 then raise exception 'itp_too_long'; end if;
  if exists (select 1 from jsonb_array_elements(p) x where btrim(coalesce(x->>'title', '')) = '' or btrim(coalesce(x->>'no', '')) = '' or btrim(coalesce(x->>'stage', '')) = ''
    or exists (select 1 from unnest(array[x->>'m', x->>'c', x->>'t']) k where coalesce(k, '') !~ '^((H|W|SW|A|R|M)(/(H|W|SW|A|R|M))*)?$')) then raise exception 'itp_row_invalid'; end if;
  if (select count(distinct btrim(x->>'no')) from jsonb_array_elements(p) x) <> jsonb_array_length(p) then raise exception 'itp_no_twice'; end if;
  select jsonb_agg(jsonb_build_object('stage', btrim(x->>'stage'), 'stageTitle', coalesce(x->>'stageTitle', ''), 'no', btrim(x->>'no'), 'title', btrim(x->>'title'), 'procedure', coalesce(x->>'procedure', ''), 'reference', coalesce(x->>'reference', ''),
    'criteria', coalesce(x->>'criteria', ''), 'frequency', coalesce(x->>'frequency', ''), 'remarks', coalesce(x->>'remarks', ''), 'm', coalesce(x->>'m', ''), 'c', coalesce(x->>'c', ''), 't', coalesce(x->>'t', ''),
    'papers', case when jsonb_typeof(x->'papers') = 'array' then x->'papers' else '[]' end, 'release', coalesce((x->>'release')::boolean, false)) order by n) into v from jsonb_array_elements(p) with ordinality y(x, n);
  return v;
end $f$;
create or replace function mtl_template_editor() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and app_module_open('material') and (mtl_can_configure() or exists (select 1 from mtl_project_roles where user_id = auth.uid() and active and role in ('contractor','controller','consultant','employer'))) $f$;
create or replace function mtl_itp_templates_list() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not mtl_template_editor() then return '[]'; end if;
  return coalesce((select jsonb_agg(to_jsonb(t) - 'points' || jsonb_build_object('count', jsonb_array_length(points), 'holds', (select count(*) from jsonb_array_elements(points) x where mtl_itp_rule(x->>'c', x->>'t') = 'H'),
    'by_name', mtl_who(created_by), 'approver', mtl_who(approved_by)) order by (status = 'retired'), code, title) from mtl_itp_templates t), '[]');
end $f$;
create or replace function mtl_itp_template_get(p_id uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not mtl_template_editor() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return (select to_jsonb(t) from mtl_itp_templates t where id = p_id);
end $f$;
/* an approved template does not change: a change is a new revision, kept as a draft beside it */
create or replace function mtl_itp_template_save(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare t mtl_itp_templates; v_id uuid := p_id; v jsonb := mtl_itp_clean(p->'points');
begin
  if not mtl_template_editor() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if btrim(coalesce(p->>'title', '')) = '' then raise exception 'itp_incomplete'; end if;
  if p_id is not null then
    select * into t from mtl_itp_templates where id = p_id for update;
    if t.id is null then raise exception 'not_found'; end if;
    if t.status <> 'draft' then raise exception 'itp_locked'; end if;
    if t.created_by is distinct from auth.uid() and not mtl_can_configure() then raise exception 'not_allowed' using errcode = '42501'; end if;
  else insert into mtl_itp_templates (title) values (btrim(p->>'title')) returning id into v_id; end if;
  update mtl_itp_templates set title = btrim(p->>'title'), code = btrim(coalesce(p->>'code', '')), discipline = coalesce(p->>'discipline', ''), maker = btrim(coalesce(p->>'maker', '')), standard = coalesce(p->>'standard', ''), rev = coalesce(nullif(btrim(p->>'rev'), ''), '0'), note = coalesce(p->>'note', ''),
    source_name = coalesce(p->>'source_name', source_name), source_path = coalesce(p->>'source_path', source_path), points = v, updated_at = now() where id = v_id;
  return v_id;
end $f$;
create or replace function mtl_itp_template_step(p_id uuid, p_step text, p jsonb default '{}') returns void language plpgsql security definer set search_path to 'public' as $f$
declare t mtl_itp_templates;
begin
  select * into t from mtl_itp_templates where id = p_id for update;
  if t.id is null then raise exception 'not_found'; end if;
  if p_step = 'delete' then
    if t.status <> 'draft' then raise exception 'itp_locked'; end if;
    if t.created_by is distinct from auth.uid() and not mtl_can_configure() then raise exception 'not_allowed' using errcode = '42501'; end if;
    delete from mtl_itp_templates where id = p_id; return;
  end if;
  if not mtl_can_configure() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_step = 'approve' then
    if t.status <> 'draft' then raise exception 'not_pending'; end if;
    if btrim(coalesce(p->>'ref', '')) = '' then raise exception 'approval_ref_required'; end if;
    -- the earlier revision of the same document steps aside
    if t.code <> '' then update mtl_itp_templates set status = 'retired', updated_at = now() where code = t.code and status = 'approved' and id <> p_id and lower(title) = lower(t.title) and maker = t.maker; end if;
    update mtl_itp_templates set status = 'approved', approval_ref = btrim(p->>'ref'), approved_on = coalesce(nullif(p->>'on', '')::date, current_date), approved_by = auth.uid(), updated_at = now() where id = p_id;
  elsif p_step = 'retire' then update mtl_itp_templates set status = 'retired', updated_at = now() where id = p_id;
  else raise exception 'invalid_kind'; end if;
end $f$;

-- ═════════════ 4. the dossier and its ITP
create or replace function mtl_book_seed(p_dossier uuid) returns void language sql security definer set search_path to 'public' as $f$
  insert into mtl_dossier_docs (dossier_id, chapter, sort, title, need, before_ship) select p_dossier, c, s, t, n, b from (values
    (2, 1, 'سفارش خرید و Indent', 'required', false), (2, 2, 'دیتاشیت و مشخصات فنی مصوب', 'required', true), (2, 3, 'نقشهٔ مصوب و اصلاحیه‌ها', 'required', true), (2, 4, 'مدرک As-Built (برابر VPIS نهایی)', 'required', false),
    (4, 1, 'گواهی مواد اولیه', 'required', true), (4, 2, 'WPS، PQR و گواهی جوشکاران', 'optional', false), (4, 3, 'گزارش آزمون‌های غیرمخرب', 'optional', false), (4, 4, 'گزارش آزمون‌های کارخانه‌ای سازنده', 'required', true), (4, 5, 'گواهی کالیبراسیون', 'optional', false), (4, 6, 'گواهی انطباق سازنده', 'required', true),
    (9, 1, 'فهرست بسته‌بندی (Packing List)', 'required', true), (9, 2, 'مدارک حمل', 'required', false),
    (10, 1, 'دستورالعمل نصب', 'required', false), (10, 2, 'دستورالعمل بهره‌برداری', 'required', false), (10, 3, 'دستورالعمل نگهداری و تعمیر', 'required', false), (10, 4, 'فهرست قطعات یدکی', 'optional', false),
    (11, 1, 'دستورالعمل انبارش و محافظت (Preservation)', 'required', false)) v(c, s, t, n, b) $f$;

create or replace function mtl_itp_put_points(p_itp uuid, p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare v jsonb := mtl_itp_clean(p);
begin
  delete from mtl_itp_points where itp_id = p_itp;
  insert into mtl_itp_points (itp_id, sort, stage, stage_title, item_no, title, procedure, reference, criteria, frequency, remarks, m, c, t, papers, is_release, rule)
  select p_itp, n, x->>'stage', x->>'stageTitle', x->>'no', x->>'title', x->>'procedure', x->>'reference', x->>'criteria', x->>'frequency', x->>'remarks', x->>'m', x->>'c', x->>'t', x->'papers', (x->>'release')::boolean, mtl_itp_rule(x->>'c', x->>'t')
  from jsonb_array_elements(v) with ordinality y(x, n);
end $f$;

/* p: {po_id, material_id, qty, serials: [..], title, manufacturer, place, heat_no, template_id}. One dossier, or one for each serial number */
create or replace function mtl_dossier_open(p_project uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare v_po mtl_purchase_orders; m mtl_materials; v_ordered numeric; v_used numeric; v_seq int; v_id uuid; v_first uuid; v_serials text[]; s text; v_qty numeric; tpl mtl_itp_templates; v_itp uuid;
begin
  perform mtl_need_side(p_project, 'contractor', 'consultant');
  select * into v_po from mtl_purchase_orders where id = (p->>'po_id')::uuid and master_project_id = p_project;
  select * into m from mtl_materials where id = (p->>'material_id')::uuid and master_project_id = p_project;
  if v_po.id is null or m.id is null then raise exception 'not_found'; end if;
  perform pg_advisory_xact_lock(hashtext('mtl_dossier' || p_project::text));
  select coalesce(sum(quantity_ordered), 0) into v_ordered from mtl_po_lines where po_id = v_po.id and material_id = m.id;
  select coalesce(sum(qty), 0) into v_used from mtl_dossiers where po_id = v_po.id and material_id = m.id and status = 'open';
  select array_agg(distinct btrim(x)) into v_serials from jsonb_array_elements_text(coalesce(p->'serials', '[]')) x where btrim(x) <> '';
  v_qty := case when v_serials is null then coalesce(nullif(p->>'qty', '')::numeric, v_ordered - v_used) else 1 end;
  if v_qty <= 0 or v_used + v_qty * coalesce(array_length(v_serials, 1), 1) > v_ordered + 0.000001 then raise exception 'dossier_qty'; end if;
  if nullif(p->>'template_id', '') is not null then
    select * into tpl from mtl_itp_templates where id = (p->>'template_id')::uuid and status = 'approved';
    if tpl.id is null then raise exception 'template_not_approved'; end if;
  end if;
  select coalesce(max(seq), 0) into v_seq from mtl_dossiers where master_project_id = p_project;
  foreach s in array coalesce(v_serials, array['']) loop
    if s <> '' and exists (select 1 from mtl_dossiers where po_id = v_po.id and material_id = m.id and serial = s and status = 'open') then raise exception 'serial_used'; end if;
    v_seq := v_seq + 1;
    insert into mtl_dossiers (master_project_id, seq, code, po_id, material_id, title, qty, unit, serial, heat_no, manufacturer, place)
    values (p_project, v_seq, 'QD-' || lpad(v_seq::text, 4, '0'), v_po.id, m.id, coalesce(nullif(btrim(p->>'title'), ''), m.description), v_qty, coalesce(to_jsonb(m)->>'unit', ''), s, coalesce(p->>'heat_no', ''), coalesce(p->>'manufacturer', ''), coalesce(p->>'place', '')) returning id into v_id;
    v_first := coalesce(v_first, v_id);
    perform mtl_book_seed(v_id);
    perform mtl_dossier_note(v_id, 'open');
    if tpl.id is not null then
      insert into mtl_itps (dossier_id, rev, title, doc_no, standard, template_id, files) values (v_id, 0, tpl.title, tpl.code, tpl.standard, tpl.id, case when tpl.source_path <> '' then jsonb_build_array(jsonb_build_object('path', tpl.source_path, 'name', tpl.source_name, 'template', true)) else '[]' end) returning id into v_itp;
      perform mtl_itp_put_points(v_itp, tpl.points);
      perform mtl_dossier_note(v_id, 'itp_draft', null, 'از الگوی ' || tpl.code || ' ویرایش ' || tpl.rev);
    end if;
  end loop;
  return v_first;
end $f$;

create or replace function mtl_dossier_edit(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare d mtl_dossiers := mtl_dossier_open_row(p_id);
begin
  perform mtl_need_side(d.master_project_id, 'contractor', 'consultant');
  if d.book_locked then raise exception 'book_locked'; end if;
  update mtl_dossiers set title = coalesce(nullif(btrim(p->>'title'), ''), title), heat_no = coalesce(p->>'heat_no', heat_no), manufacturer = coalesce(p->>'manufacturer', manufacturer), place = coalesce(p->>'place', place) where id = p_id;
  perform mtl_dossier_note(p_id, 'edit', null, '', jsonb_build_object('from', jsonb_build_object('title', d.title, 'heat_no', d.heat_no, 'manufacturer', d.manufacturer, 'place', d.place)));
end $f$;
/* a dossier opened by mistake: only by the consultant, with a reason, and never once a station has a result */
create or replace function mtl_dossier_cancel(p_id uuid, p_reason text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare d mtl_dossiers := mtl_dossier_open_row(p_id);
begin
  perform mtl_need_side(d.master_project_id, 'consultant');
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'reason_required'; end if;
  if exists (select 1 from mtl_inspections where dossier_id = p_id and status not in ('cancelled')) or exists (select 1 from mtl_waivers where dossier_id = p_id) or exists (select 1 from mtl_remarks where dossier_id = p_id) then raise exception 'dossier_has_records'; end if;
  update mtl_dossiers set status = 'cancelled' where id = p_id;
  perform mtl_dossier_note(p_id, 'cancel', null, btrim(p_reason));
end $f$;

/* a draft of the plan: the first one, or a new revision that starts from the approved one */
create or replace function mtl_itp_save(p_dossier uuid, p_itp uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare d mtl_dossiers := mtl_dossier_open_row(p_dossier); i mtl_itps; v_id uuid := p_itp; v_rev int;
begin
  perform mtl_need_side(d.master_project_id, 'contractor', 'consultant');
  if d.book_locked then raise exception 'book_locked'; end if;
  if p_itp is not null then
    select * into i from mtl_itps where id = p_itp and dossier_id = p_dossier for update;
    if i.id is null then raise exception 'not_found'; end if;
    if i.status not in ('draft','returned') then raise exception 'itp_locked'; end if;
  else
    if exists (select 1 from mtl_itps where dossier_id = p_dossier and status in ('draft','submitted','reviewed','returned')) then raise exception 'itp_open'; end if;
    select coalesce(max(rev), -1) + 1 into v_rev from mtl_itps where dossier_id = p_dossier;
    if v_rev > 0 and btrim(coalesce(p->>'change_note', '')) = '' then raise exception 'reason_required'; end if;
    insert into mtl_itps (dossier_id, rev) values (p_dossier, v_rev) returning id into v_id;
  end if;
  update mtl_itps set kind = coalesce(nullif(p->>'kind', ''), 'ITP'), doc_no = coalesce(p->>'doc_no', ''), title = coalesce(p->>'title', ''), standard = coalesce(p->>'standard', ''), change_note = coalesce(p->>'change_note', ''), notice_days = coalesce(nullif(p->>'notice_days', '')::int, 3),
    files = case when p ? 'files' then (select coalesce(jsonb_agg(f), '[]') from jsonb_array_elements(p->'files') f where (coalesce((f->>'template')::boolean, false) and exists (select 1 from jsonb_array_elements(mtl_itps.files) o where o = f)) or mtl_files_ok(d.master_project_id, jsonb_build_array(f)) is not null) else files end,
    prepared_by = auth.uid(), status = 'draft' where id = v_id;
  perform mtl_itp_put_points(v_id, p->'points');
  if p_itp is null then perform mtl_dossier_note(p_dossier, 'itp_draft', null, coalesce(p->>'change_note', '')); end if;
  return v_id;
end $f$;
create or replace function mtl_itp_step(p_itp uuid, p_step text, p_note text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare i mtl_itps; d mtl_dossiers; v_note text := btrim(coalesce(p_note, ''));
begin
  select * into i from mtl_itps where id = p_itp;
  if i.id is null then raise exception 'not_found'; end if;
  d := mtl_dossier_open_row(i.dossier_id);
  select * into i from mtl_itps where id = p_itp for update;
  if p_step = 'submit' then
    perform mtl_need_side(d.master_project_id, 'contractor', 'consultant');
    if i.status not in ('draft','returned') then raise exception 'not_pending'; end if;
    if not exists (select 1 from mtl_itp_points where itp_id = p_itp and rule <> '' and not is_release) then raise exception 'itp_no_control'; end if;
    update mtl_itps set status = 'submitted', submitted_at = now(), reviewed_by = null, reviewed_at = null where id = p_itp;
  elsif p_step = 'review' then
    perform mtl_need_side(d.master_project_id, 'consultant');
    if i.status <> 'submitted' then raise exception 'not_pending'; end if;
    update mtl_itps set status = 'reviewed', reviewed_by = auth.uid(), reviewed_at = now(), review_note = v_note where id = p_itp;
  elsif p_step = 'return' then
    perform mtl_need_side(d.master_project_id, 'consultant', 'employer');
    if i.status not in ('submitted','reviewed') then raise exception 'not_pending'; end if;
    if v_note = '' then raise exception 'reason_required'; end if;
    update mtl_itps set status = 'returned', review_note = v_note where id = p_itp;
  elsif p_step = 'delete' then
    -- a draft that was never sent; the numbers of the revisions do not jump
    perform mtl_need_side(d.master_project_id, 'contractor', 'consultant');
    if i.status <> 'draft' or i.submitted_at is not null then raise exception 'itp_locked'; end if;
    delete from mtl_itps where id = p_itp;
  else raise exception 'invalid_kind'; end if;
  perform mtl_dossier_note(d.id, 'itp_' || p_step, null, v_note, jsonb_build_object('rev', i.rev));
end $f$;
/* the employer's approval (one-time code). What is done stays done where the new revision asks the same of the same station; a changed one opens again, a waiver ends */
create or replace function mtl_itp_approve(p_itp uuid, p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare i mtl_itps; o mtl_itps; d mtl_dossiers; r record; n int := 0;
begin
  select * into i from mtl_itps where id = p_itp;
  if i.id is null then raise exception 'not_found'; end if;
  d := mtl_dossier_open_row(i.dossier_id);
  select * into i from mtl_itps where id = p_itp for update;
  perform mtl_need_side(d.master_project_id, 'employer');
  if i.status <> 'reviewed' then raise exception 'not_pending'; end if;
  if auth.uid() in (i.prepared_by, i.reviewed_by) then raise exception 'separation_of_duties'; end if;
  if btrim(coalesce(p->>'authority', '')) = '' then raise exception 'itp_incomplete'; end if;
  perform mtl_sign_code();
  if exists (select 1 from mtl_inspections where dossier_id = d.id and status in ('requested','returned','assigned','reported','analysed')) or exists (select 1 from mtl_waivers where dossier_id = d.id and status in ('requested','supported')) then raise exception 'inspection_open'; end if;
  select * into o from mtl_itps where dossier_id = d.id and status = 'approved' for update;
  if o.id is not null then
    for r in select a.id as old_id, a.status, a.done_at, a.done_by, a.done_via, b.id as new_id from mtl_itp_points a join mtl_itp_points b on b.itp_id = p_itp and b.item_no = a.item_no and lower(btrim(b.title)) = lower(btrim(a.title)) and (b.c, b.t, b.criteria, b.reference) = (a.c, a.t, a.criteria, a.reference)
      where a.itp_id = o.id and a.status in ('passed','rejected') loop
      update mtl_itp_points set status = r.status, done_at = r.done_at, done_by = r.done_by, done_via = r.done_via where id = r.new_id;
      n := n + 1;
    end loop;
    -- what is still open follows its station, also when the station changed
    update mtl_remarks x set point_id = b.id from mtl_itp_points a join mtl_itp_points b on b.itp_id = p_itp and b.item_no = a.item_no where a.itp_id = o.id and x.point_id = a.id and x.status <> 'closed';
    update mtl_itps set status = 'superseded' where id = o.id;
  end if;
  update mtl_itps set status = 'approved', approved_by = auth.uid(), approved_at = now(), authority = btrim(p->>'authority'), approval_ref = coalesce(p->>'ref', '') where id = p_itp;
  update mtl_dossiers set controlled = true where id = d.id;
  perform mtl_dossier_note(d.id, 'itp_approve', null, btrim(p->>'authority'), jsonb_build_object('rev', i.rev, 'kept', n));
end $f$;

-- ═════════════ 5. the order of the stations
/* the earlier stations that still hold this one back; p_with: the ones asked for together with it */
create or replace function mtl_point_blockers(p_point uuid, p_with uuid[] default '{}') returns table (id uuid, item_no text, title text, rule text) language sql stable security definer set search_path to 'public' as $f$
  with me as (select p.itp_id, p.stage, (select min(sort) from mtl_itp_points q where q.itp_id = p.itp_id and q.stage = p.stage) as at from mtl_itp_points p where p.id = p_point),
  st as (select q.stage, min(q.sort) as at from mtl_itp_points q join me on me.itp_id = q.itp_id group by q.stage)
  select q.id, q.item_no, q.title, q.rule from mtl_itp_points q join me on me.itp_id = q.itp_id join st on st.stage = q.stage
  where st.at < me.at and q.rule <> '' and not q.is_release and q.status not in ('passed','waived') and q.id <> all (coalesce(p_with, '{}')) order by q.sort $f$;

/* the contractor asks for one or more stations. p: {points: [uuid], wanted_on, wanted_time, place, contact, note, files: [{path, name, paper, point}]} */
create or replace function mtl_dossier_request(p_dossier uuid, p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare d mtl_dossiers := mtl_dossier_open_row(p_dossier); itp mtl_itps; i mtl_inspections; v_pts uuid[]; pt mtl_itp_points; b record; v_mode text := 'docs'; v_rule text := 'R'; v_id uuid := p_id; v_n int; v_files jsonb; v_paper text; v_names text;
begin
  perform mtl_need_side(d.master_project_id, 'contractor');
  if d.book_locked then raise exception 'book_locked'; end if;
  select * into itp from mtl_itps where dossier_id = p_dossier and status = 'approved';
  if itp.id is null then raise exception 'itp_not_approved'; end if;
  select array_agg(distinct x::uuid) into v_pts from jsonb_array_elements_text(coalesce(p->'points', '[]')) x;
  if v_pts is null then raise exception 'inspection_incomplete'; end if;
  if p_id is not null then
    select * into i from mtl_inspections where id = p_id and dossier_id = p_dossier for update;
    if i.id is null then raise exception 'not_found'; end if;
    if i.status not in ('requested','returned') then raise exception 'not_pending'; end if;
  end if;
  v_files := mtl_files_ok(d.master_project_id, p->'files');
  if (select count(*) from mtl_itp_points where itp_id = itp.id and id = any (v_pts)) <> array_length(v_pts, 1) then raise exception 'not_found'; end if;
  v_pts := (select array_agg(id order by sort) from mtl_itp_points where id = any (v_pts));
  for pt in select * from mtl_itp_points where id = any (v_pts) order by sort loop
    if pt.rule = '' or pt.is_release then raise exception 'point_not_asked'; end if;
    if pt.status in ('passed','waived') then raise exception 'point_done'; end if;
    if exists (select 1 from mtl_inspections where dossier_id = p_dossier and id is distinct from p_id and status in ('requested','returned','assigned','reported','analysed') and pt.id = any (point_ids)) then raise exception 'point_busy'; end if;
    if exists (select 1 from mtl_waivers where point_id = pt.id and status in ('requested','supported')) then raise exception 'point_busy'; end if;
    -- after a rejection the contractor first says what was corrected
    if exists (select 1 from mtl_remarks where point_id = pt.id and kind = 'ncr' and status = 'open') then raise exception 'ncr_not_answered'; end if;
    select * into b from mtl_point_blockers(pt.id, v_pts) limit 1;
    if found then raise exception 'station_locked:%', b.item_no; end if;
    for v_paper in select jsonb_array_elements_text(pt.papers) loop
      if not exists (select 1 from jsonb_array_elements(v_files) f where f->>'paper' = v_paper and coalesce(nullif(f->>'point', ''), pt.id::text) = pt.id::text) then raise exception 'paper_missing:% — %', pt.item_no, v_paper; end if;
    end loop;
    if pt.rule in ('H','W') then v_mode := 'visit'; end if;
    v_rule := case when pt.rule = 'H' or v_rule = 'H' then 'H' when pt.rule = 'W' or v_rule = 'W' then 'W' else 'R' end;
    v_names := concat_ws('، ', v_names, pt.item_no || ' ' || pt.title);
  end loop;
  if v_mode = 'visit' and (nullif(p->>'wanted_on', '') is null or btrim(coalesce(p->>'place', '')) = '') then raise exception 'inspection_incomplete'; end if;
  if v_mode = 'docs' and jsonb_array_length(v_files) = 0 then raise exception 'evidence_required'; end if;
  if v_mode = 'visit' and (p->>'wanted_on')::date < (now() at time zone 'Asia/Tehran')::date then raise exception 'date_past'; end if;
  perform set_config('mtl.dos', '1', true);
  if p_id is null then
    select count(*) + 1 into v_n from mtl_inspections where dossier_id = p_dossier;
    insert into mtl_inspections (master_project_id, dossier_id, po_id, req_no) values (d.master_project_id, d.id, d.po_id, d.code || '-R' || lpad(v_n::text, 2, '0')) returning id into v_id;
  end if;
  update mtl_inspections set status = 'requested', point_ids = v_pts, mode = v_mode, items = jsonb_build_array(jsonb_build_object('material_id', d.material_id, 'title', d.title, 'specs', d.serial, 'qty', d.qty, 'unit', d.unit)),
    itp_ref = concat_ws(' ', nullif(itp.doc_no, ''), 'Rev.' || itp.rev), itp_clause = (select string_agg(item_no, '، ' order by sort) from mtl_itp_points where id = any (v_pts)), point = case v_rule when 'H' then 'hold' when 'W' then 'witness' else 'review' end,
    scope = left(v_names, 1500), manufacturer = d.manufacturer, place = coalesce(p->>'place', ''), contact = coalesce(p->>'contact', ''), wanted_on = nullif(p->>'wanted_on', '')::date, wanted_time = coalesce(p->>'wanted_time', ''), standards = itp.standard, ready_note = coalesce(p->>'note', ''), attachments = v_files,
    requested_by = auth.uid(), requested_at = now(), log = log || jsonb_build_object('at', now(), 'by', auth.uid(), 'step', case when p_id is null then 'request' else 'resubmit' end, 'note', '') where id = v_id;
  perform set_config('mtl.dos', '', true);
  perform mtl_dossier_note(p_dossier, case when p_id is null then 'request' else 'resubmit' end, null, coalesce(p->>'note', ''), jsonb_build_object('inspection', v_id, 'points', to_jsonb(v_pts)));
  return v_id;
end $f$;

/* an NCR in the register of the project, tied to the goods and the station */
create or replace function mtl_goods_ncr(p_dossier uuid, p_point uuid, p_inspection uuid, p_text text, p_action text, p_files jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare d mtl_dossiers; v_seq int; v_ncr uuid; v_id uuid;
begin
  select * into d from mtl_dossiers where id = p_dossier;
  perform pg_advisory_xact_lock(hashtext('ex_ncr' || d.master_project_id::text));
  select coalesce(max(seq), 0) + 1 into v_seq from ex_ncr where project_id = d.master_project_id;
  insert into ex_ncr (project_id, seq, code, kind, severity, description, source, dossier_id, point_id) values (d.master_project_id, v_seq, 'NCR-' || lpad(v_seq::text, 4, '0'), 'nonconformity', 'medium', d.code || ' · ' || d.title || ': ' || p_text, 'goods', p_dossier, p_point) returning id into v_ncr;
  perform ex_ncr_log(v_ncr, 'created', null, 'open', p_text);
  insert into mtl_remarks (dossier_id, point_id, inspection_id, kind, ncr_id, body, action, files) values (p_dossier, p_point, p_inspection, 'ncr', v_ncr, p_text, coalesce(p_action, ''), coalesce(p_files, '[]')) returning id into v_id;
  perform mtl_dossier_note(p_dossier, 'ncr', p_point, p_text, jsonb_build_object('ncr', v_ncr));
  return v_id;
end $f$;
create or replace function mtl_ncr_move(p_ncr uuid, p_to text, p_disposition text, p_note text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare v_from text;
begin
  if p_ncr is null then return; end if;
  select status into v_from from ex_ncr where id = p_ncr for update;
  perform set_config('mtl.dos', '1', true);
  update ex_ncr set status = p_to, disposition = coalesce(p_disposition, disposition), closed_at = case when p_to = 'closed' then now() end where id = p_ncr;
  perform ex_ncr_log(p_ncr, 'transition', v_from, p_to, p_note);
  perform set_config('mtl.dos', '', true);
end $f$;
/* the register of the site shows these too, but they move only in the file of the goods */
create or replace function mtl_ncr_guard() returns trigger language plpgsql set search_path to 'public' as $f$
begin
  if old.dossier_id is null or coalesce(current_setting('mtl.dos', true), '') = '1' or pg_trigger_depth() > 1 then return coalesce(new, old); end if;
  raise exception 'ncr_goods';
end $f$;
create or replace trigger trg_mtl_ncr_guard before update or delete on ex_ncr for each row execute function mtl_ncr_guard();

/* closes a visit: accepted stations are passed, accepted re-inspections close their answered NCRs. Only called after the decision was checked */
create or replace function mtl_visit_close(p_id uuid, p_decision text, p_note text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare i mtl_inspections; r record; x record; v_ok boolean := p_decision in ('release','conditional');
begin
  select * into i from mtl_inspections where id = p_id;
  for r in select (e->>'point')::uuid as point, e->>'result' as result from jsonb_array_elements(i.results) e loop
    if v_ok and r.result in ('accepted','comments') then
      update mtl_itp_points set status = 'passed', done_at = now(), done_by = auth.uid(), done_via = p_id where id = r.point;
      for x in select * from mtl_remarks where point_id = r.point and kind = 'ncr' and status = 'answered' loop
        update mtl_remarks set status = 'closed', closed_by = auth.uid(), closed_at = now(), close_note = 'بازرسی مجدد ' || i.req_no || ' قبول شد' where id = x.id;
        perform mtl_ncr_move(x.ncr_id, 'closed', 'repair', 'بازرسی مجدد ' || i.req_no || ' قبول شد');
      end loop;
      perform mtl_dossier_note(i.dossier_id, 'passed', r.point, '', jsonb_build_object('inspection', p_id));
    end if;
  end loop;
  perform set_config('mtl.dos', '1', true);
  update mtl_inspections set status = 'closed', decision = p_decision, decision_note = coalesce(p_note, ''), decided_by = auth.uid(), decided_at = now() where id = p_id;
  perform set_config('mtl.dos', '', true);
end $f$;

/* the consultant and the employer on a visit. p_step:
   assign {inspector, agreed_on, note, payer} · return {note} · cancel {note} · review {results, note, files}: papers settled without a visit, or a Witness the inspector did not come to ·
   back {note}: the report goes back to the inspector · analyse {analysis: {summary, findings, risks, advice, verdict}, no, file, cover, refer} · decide {decision, note} (employer) */
create or replace function mtl_visit_step(p_id uuid, p_step text, p jsonb default '{}') returns void language plpgsql security definer set search_path to 'public' as $f$
declare i mtl_inspections; d mtl_dossiers; s mtl_inspectors; itp mtl_itps; v_note text := btrim(coalesce(p->>'note', '')); v_to text; r record; pt mtl_itp_points; v_bad boolean; v_verdict text; v_soft boolean;
begin
  select * into i from mtl_inspections where id = p_id;
  if i.id is null or i.dossier_id is null then raise exception 'not_found'; end if;
  d := mtl_dossier_open_row(i.dossier_id);
  select * into i from mtl_inspections where id = p_id for update;
  if p_step = 'decide' then perform mtl_need_side(d.master_project_id, 'employer');
  elsif p_step = 'cancel' then perform mtl_need_side(d.master_project_id, 'contractor', 'consultant');
  else perform mtl_need_side(d.master_project_id, 'consultant'); end if;

  if p_step = 'assign' then
    if i.status not in ('requested','assigned') then raise exception 'not_pending'; end if;
    select * into s from mtl_inspectors where id = nullif(p->>'inspector', '')::uuid and project_id = d.master_project_id;
    if s.id is null then raise exception 'inspection_incomplete'; end if;
    if not s.active or s.valid_until < current_date then raise exception 'inspector_expired'; end if;
    if i.mode = 'visit' and nullif(p->>'agreed_on', '') is null then raise exception 'inspection_incomplete'; end if;
    perform set_config('mtl.dos', '1', true);
    update mtl_inspections set status = 'assigned', inspector_id = s.id, agency = s.agency, inspector = s.name, agreed_on = coalesce(nullif(p->>'agreed_on', '')::date, current_date), call_note = v_note, payer = coalesce(nullif(p->>'payer', ''), 'contractor') where id = p_id;
  elsif p_step in ('return','cancel') then
    if i.status not in ('requested','returned','assigned') or (p_step = 'return' and i.status = 'returned') then raise exception 'not_pending'; end if;
    if v_note = '' then raise exception 'reason_required'; end if;
    if p_step = 'cancel' and i.status = 'assigned' and not mtl_side(d.master_project_id, 'consultant') then raise exception 'not_pending'; end if;
    perform set_config('mtl.dos', '1', true);
    update mtl_inspections set status = case p_step when 'return' then 'returned' else 'cancelled' end, inspector_id = null where id = p_id;
  elsif p_step = 'review' then
    if i.status not in ('requested','assigned') then raise exception 'not_pending'; end if;
    if v_note = '' then raise exception 'reason_required'; end if;
    select * into itp from mtl_itps where dossier_id = d.id and status = 'approved';
    for pt in select * from mtl_itp_points where id = any (i.point_ids) loop
      if pt.rule = 'H' then raise exception 'hold_needs_visit'; end if;
      -- a Witness is settled on the maker's own report only when the invitation was in time and the day has passed
      if pt.rule = 'W' and (i.wanted_on >= (now() at time zone 'Asia/Tehran')::date or i.wanted_on - (i.requested_at at time zone 'Asia/Tehran')::date < itp.notice_days or jsonb_array_length(mtl_files_ok(d.master_project_id, p->'files')) = 0) then raise exception 'witness_not_due'; end if;
      if not exists (select 1 from jsonb_array_elements(p->'results') e where e->>'point' = pt.id::text and e->>'result' in ('accepted','comments','rejected')) then raise exception 'inspection_incomplete'; end if;
    end loop;
    perform set_config('mtl.dos', '1', true);
    update mtl_inspections set results = p->'results', result = case when exists (select 1 from jsonb_array_elements(p->'results') e where e->>'result' = 'rejected') then 'rejected' when exists (select 1 from jsonb_array_elements(p->'results') e where e->>'result' = 'comments') then 'conditional' else 'accepted' end,
      report_note = v_note, report_files = coalesce(p->'files', '[]'), visited_on = null, report_on = current_date, reported_by = auth.uid(), analysed_by = auth.uid(), analysis_on = current_date,
      analysis = jsonb_build_object('summary', v_note, 'verdict', case when exists (select 1 from jsonb_array_elements(p->'results') e where e->>'result' = 'rejected') then 'hold' else 'release' end) where id = p_id;
  elsif p_step = 'back' then
    if i.status <> 'reported' then raise exception 'not_pending'; end if;
    if v_note = '' then raise exception 'reason_required'; end if;
    perform set_config('mtl.dos', '1', true);
    update mtl_inspections set status = 'assigned' where id = p_id;
  elsif p_step = 'analyse' then
    if i.status <> 'reported' then raise exception 'not_pending'; end if;
    v_verdict := coalesce(p->'analysis'->>'verdict', '');
    if btrim(coalesce(p->'analysis'->>'summary', '')) = '' or v_verdict not in ('release','conditional','hold','reinspect') then raise exception 'inspection_incomplete'; end if;
    v_bad := exists (select 1 from jsonb_array_elements(i.results) e where e->>'result' in ('rejected','reinspect','not_done'));
    if v_verdict = 'release' and i.result = 'rejected' then raise exception 'verdict_rejected'; end if;
    perform mtl_files_ok(d.master_project_id, p->'cover');
    perform set_config('mtl.dos', '1', true);
    update mtl_inspections set status = 'analysed', analysis = p->'analysis', analysis_no = coalesce(p->>'no', ''), analysis_on = current_date, cover_files = coalesce(p->'cover', '[]'), analysed_by = auth.uid(), referred = coalesce((p->>'refer')::boolean, false) where id = p_id;
  elsif p_step = 'decide' then
    if i.status <> 'analysed' then raise exception 'not_pending'; end if;
    if i.analysed_by = auth.uid() then raise exception 'separation_of_duties'; end if;
    if coalesce(p->>'decision', '') not in ('release','conditional','hold','reinspect') then raise exception 'decision_invalid'; end if;
    if p->>'decision' = 'release' and i.result = 'rejected' then raise exception 'verdict_rejected'; end if;
    if p->>'decision' <> 'release' and v_note = '' then raise exception 'reason_required'; end if;
    perform mtl_visit_close(p_id, p->>'decision', v_note);
  else raise exception 'invalid_kind'; end if;
  perform set_config('mtl.dos', '1', true);
  update mtl_inspections set log = log || jsonb_build_object('at', now(), 'by', auth.uid(), 'step', p_step, 'note', v_note) where id = p_id;
  perform set_config('mtl.dos', '', true);
  perform mtl_dossier_note(d.id, 'visit_' || p_step, null, v_note, jsonb_build_object('inspection', p_id) || case when p_step = 'decide' then jsonb_build_object('decision', p->>'decision') else '{}' end);

  if p_step in ('analyse','review') then
    select * into i from mtl_inspections where id = p_id;
    -- a rejected station gets its NCR now, so that the contractor can start; comments stay open until they are answered and accepted
    for r in select (e->>'point')::uuid as point, e->>'result' as result, btrim(coalesce(e->>'note', '')) as note, coalesce(e->>'action', '') as action from jsonb_array_elements(i.results) e loop
      if r.result = 'rejected' then
        update mtl_itp_points set status = 'rejected' where id = r.point;
        if not exists (select 1 from mtl_remarks where point_id = r.point and kind = 'ncr' and status <> 'closed') then perform mtl_goods_ncr(d.id, r.point, p_id, coalesce(nullif(r.note, ''), 'مردود در بازرسی ' || i.req_no), r.action, i.report_files);
        else
          -- rejected again: the same NCR goes back to the contractor
          update mtl_remarks set status = 'open', body = body || E'\n' || i.req_no || ': ' || coalesce(nullif(r.note, ''), 'دوباره مردود شد') where point_id = r.point and kind = 'ncr' and status = 'answered';
          perform mtl_ncr_move(x.ncr_id, 'open', null, i.req_no || ': ' || r.note) from mtl_remarks x where x.point_id = r.point and x.kind = 'ncr' and x.status = 'open';
        end if;
      elsif r.result = 'comments' then
        insert into mtl_remarks (dossier_id, point_id, inspection_id, kind, body, action, made_by) values (d.id, r.point, p_id, 'comment', coalesce(nullif(r.note, ''), 'کامنت بازرسی ' || i.req_no), r.action, i.reported_by);
      end if;
    end loop;
    -- a plain acceptance ends here; the employer decides on a rejection, an acceptance with comments, a re-inspection and what the consultant refers
    v_soft := i.result = 'accepted' and not i.referred and i.analysis->>'verdict' = 'release' and not coalesce(v_bad, false);
    if v_soft then perform mtl_visit_close(p_id, 'release', '');
    elsif p_step = 'review' then
      perform set_config('mtl.dos', '1', true);
      update mtl_inspections set status = 'analysed' where id = p_id;
      perform set_config('mtl.dos', '', true);
    end if;
  end if;
end $f$;

/* the assigned inspector, in person. p: {visited_on, report_no, note, advice, files, results: [{point, result, note, action}]} */
create or replace function mtl_insp_report(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare i mtl_inspections; d mtl_dossiers; v uuid; k uuid; v_res text;
begin
  select * into i from mtl_inspections where id = p_id;
  if i.id is null or i.dossier_id is null then raise exception 'not_found'; end if;
  d := mtl_dossier_open_row(i.dossier_id);
  select * into i from mtl_inspections where id = p_id for update;
  v := mtl_inspector_of(d.master_project_id);
  if v is null or i.inspector_id is distinct from v then raise exception 'not_your_visit' using errcode = '42501'; end if;
  if i.status not in ('assigned','reported') then raise exception 'not_pending'; end if;
  if btrim(coalesce(p->>'report_no', '')) = '' or btrim(coalesce(p->>'note', '')) = '' or (i.mode = 'visit' and nullif(p->>'visited_on', '') is null) then raise exception 'inspection_incomplete'; end if;
  if (p->>'visited_on')::date > (now() at time zone 'Asia/Tehran')::date then raise exception 'date_future'; end if;
  if jsonb_array_length(mtl_files_ok(d.master_project_id, p->'files')) = 0 then raise exception 'evidence_required'; end if;
  foreach k in array i.point_ids loop
    select e->>'result' into v_res from jsonb_array_elements(p->'results') e where e->>'point' = k::text;
    if coalesce(v_res, '') not in ('accepted','comments','rejected','reinspect','not_done') then raise exception 'inspection_incomplete'; end if;
    if v_res <> 'accepted' and exists (select 1 from jsonb_array_elements(p->'results') e where e->>'point' = k::text and btrim(coalesce(e->>'note', '')) = '') then raise exception 'result_note_required'; end if;
  end loop;
  perform set_config('mtl.dos', '1', true);
  update mtl_inspections set status = 'reported', report_no = btrim(p->>'report_no'), visited_on = nullif(p->>'visited_on', '')::date, report_on = current_date, report_note = btrim(p->>'note'), advice = coalesce(p->>'advice', ''), report_files = p->'files', reported_by = auth.uid(),
    results = (select jsonb_agg(jsonb_build_object('point', e->>'point', 'result', e->>'result', 'note', coalesce(e->>'note', ''), 'action', coalesce(e->>'action', ''))) from jsonb_array_elements(p->'results') e where (e->>'point')::uuid = any (i.point_ids)),
    result = (select case when bool_or(e->>'result' = 'rejected') then 'rejected' when bool_and(e->>'result' = 'not_done') then 'not_done' when bool_or(e->>'result' <> 'accepted') then 'conditional' else 'accepted' end from jsonb_array_elements(p->'results') e where (e->>'point')::uuid = any (i.point_ids)),
    log = log || jsonb_build_object('at', now(), 'by', auth.uid(), 'step', 'report', 'note', '') where id = p_id;
  perform set_config('mtl.dos', '', true);
  perform mtl_dossier_note(d.id, 'visit_report', null, btrim(p->>'note'), jsonb_build_object('inspection', p_id));
end $f$;

/* the old functions do not touch a visit that belongs to a dossier, except its cost; goods under control are not inspected outside their plan */
create or replace function mtl_visit_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null or coalesce(current_setting('mtl.dos', true), '') = '1' then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and old.dossier_id is not null then
    if to_jsonb(new) - '{payer,man_days,day_rate,expenses,invoice_no,paid_on,log}'::text[] <> to_jsonb(old) - '{payer,man_days,day_rate,expenses,invoice_no,paid_on,log}'::text[] then raise exception 'visit_of_dossier'; end if;
    return new;
  end if;
  if new.po_id is not null and (tg_op = 'INSERT' or old.po_id is distinct from new.po_id or old.items is distinct from new.items) and exists (select 1 from mtl_dossiers d join jsonb_array_elements(new.items) g on g->>'material_id' = d.material_id::text where d.po_id = new.po_id and d.status = 'open' and d.controlled) then raise exception 'use_dossier'; end if;
  return new;
end $f$;
create or replace trigger trg_mtl_visit_guard before insert or update on mtl_inspections for each row execute function mtl_visit_guard();

-- ═════════════ 6. passing a Hold without its inspection
create or replace function mtl_waiver_request(p_point uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare pt mtl_itp_points; itp mtl_itps; d mtl_dossiers; v_id uuid; b record;
begin
  select * into pt from mtl_itp_points where id = p_point;
  select * into itp from mtl_itps where id = pt.itp_id;
  if itp.id is null then raise exception 'not_found'; end if;
  d := mtl_dossier_open_row(itp.dossier_id);
  perform mtl_need_side(d.master_project_id, 'contractor');
  if itp.status <> 'approved' then raise exception 'itp_not_approved'; end if;
  select * into pt from mtl_itp_points where id = p_point;
  if pt.rule = '' or pt.is_release then raise exception 'point_not_asked'; end if;
  if pt.status in ('passed','waived') then raise exception 'point_done'; end if;
  if length(btrim(coalesce(p->>'reason', ''))) < 20 then raise exception 'waiver_reason'; end if;
  if jsonb_array_length(mtl_files_ok(d.master_project_id, p->'files')) = 0 then raise exception 'evidence_required'; end if;
  if exists (select 1 from mtl_inspections where dossier_id = d.id and status in ('requested','returned','assigned','reported','analysed') and p_point = any (point_ids)) or exists (select 1 from mtl_waivers where point_id = p_point and status in ('requested','supported')) then raise exception 'point_busy'; end if;
  select * into b from mtl_point_blockers(p_point) limit 1;
  if found then raise exception 'station_locked:%', b.item_no; end if;
  insert into mtl_waivers (dossier_id, point_id, reason, files) values (d.id, p_point, btrim(p->>'reason'), p->'files') returning id into v_id;
  perform mtl_dossier_note(d.id, 'waiver_request', p_point, btrim(p->>'reason'), jsonb_build_object('waiver', v_id));
  return v_id;
end $f$;
create or replace function mtl_waiver_cancel(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare w mtl_waivers;
begin
  select * into w from mtl_waivers where id = p_id for update;
  if w.id is null then raise exception 'not_found'; end if;
  if w.requested_by is distinct from auth.uid() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if w.status not in ('requested','supported') then raise exception 'not_pending'; end if;
  update mtl_waivers set status = 'cancelled' where id = p_id;
  perform mtl_dossier_note(w.dossier_id, 'waiver_cancel', w.point_id);
end $f$;
/* first the consultant, then the project manager of the employer; each with a one-time code. Both must agree */
create or replace function mtl_waiver_sign(p_id uuid, p jsonb) returns text language plpgsql security definer set search_path to 'public' as $f$
declare w mtl_waivers; d mtl_dossiers; v_ok boolean := (p->>'ok')::boolean; v_note text := btrim(coalesce(p->>'note', '')); r record;
begin
  select * into w from mtl_waivers where id = p_id;
  if w.id is null then raise exception 'not_found'; end if;
  d := mtl_dossier_open_row(w.dossier_id);
  select * into w from mtl_waivers where id = p_id for update;
  if v_ok is null or v_note = '' then raise exception 'reason_required'; end if;
  if w.status = 'requested' then
    perform mtl_need_side(d.master_project_id, 'consultant');
    if w.requested_by = auth.uid() then raise exception 'separation_of_duties'; end if;
    if v_ok and coalesce(p->>'handling', '') not in ('accept_deviation','keep') and exists (select 1 from mtl_remarks where point_id = w.point_id and status <> 'closed') then raise exception 'waiver_handling'; end if;
    perform mtl_sign_code();
    update mtl_waivers set status = case when v_ok then 'supported' else 'refused' end, consultant_by = auth.uid(), consultant_at = now(), consultant_ok = v_ok, consultant_note = v_note, handling = case when v_ok then coalesce(p->>'handling', '') else '' end where id = p_id;
    perform mtl_dossier_note(d.id, case when v_ok then 'waiver_support' else 'waiver_refuse' end, w.point_id, v_note, jsonb_build_object('waiver', p_id));
    return case when v_ok then 'supported' else 'refused' end;
  elsif w.status = 'supported' then
    perform mtl_need_side(d.master_project_id, 'manager');
    if auth.uid() in (w.requested_by, w.consultant_by) then raise exception 'separation_of_duties'; end if;
    perform mtl_sign_code();
    update mtl_waivers set status = case when v_ok then 'approved' else 'refused' end, manager_by = auth.uid(), manager_at = now(), manager_ok = v_ok, manager_note = v_note where id = p_id;
    if v_ok then
      update mtl_itp_points set status = 'waived', done_at = now(), done_by = auth.uid(), done_via = p_id where id = w.point_id;
      if w.handling = 'accept_deviation' then
        for r in select * from mtl_remarks where point_id = w.point_id and status <> 'closed' loop
          update mtl_remarks set status = 'closed', closed_by = auth.uid(), closed_at = now(), close_note = 'پذیرش با انحراف در Waiver' where id = r.id;
          perform mtl_ncr_move(r.ncr_id, 'closed', 'accept_deviation', 'پذیرش با انحراف: ' || v_note);
        end loop;
      end if;
    end if;
    perform mtl_dossier_note(d.id, case when v_ok then 'waiver_approve' else 'waiver_refuse' end, w.point_id, v_note, jsonb_build_object('waiver', p_id));
    return case when v_ok then 'approved' else 'refused' end;
  end if;
  raise exception 'not_pending';
end $f$;

-- ═════════════ 7. comments and nonconformities
/* the consultant writes one outside a visit too; point may be empty */
create or replace function mtl_remark_add(p_dossier uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare d mtl_dossiers := mtl_dossier_open_row(p_dossier); v_pt uuid := nullif(p->>'point', '')::uuid; v_id uuid;
begin
  perform mtl_need_side(d.master_project_id, 'consultant');
  if btrim(coalesce(p->>'text', '')) = '' then raise exception 'reason_required'; end if;
  if v_pt is not null and not exists (select 1 from mtl_itp_points x join mtl_itps i on i.id = x.itp_id where x.id = v_pt and i.dossier_id = p_dossier and i.status = 'approved') then raise exception 'not_found'; end if;
  perform mtl_files_ok(d.master_project_id, p->'files');
  if p->>'kind' = 'ncr' then
    v_id := mtl_goods_ncr(p_dossier, v_pt, null, btrim(p->>'text'), p->>'action', p->'files');
  else
    insert into mtl_remarks (dossier_id, point_id, kind, body, action, files) values (p_dossier, v_pt, 'comment', btrim(p->>'text'), coalesce(p->>'action', ''), coalesce(p->'files', '[]')) returning id into v_id;
    perform mtl_dossier_note(p_dossier, 'comment', v_pt, btrim(p->>'text'));
  end if;
  if nullif(p->>'due_on', '') is not null then update mtl_remarks set due_on = (p->>'due_on')::date where id = v_id; end if;
  return v_id;
end $f$;
create or replace function mtl_remark_step(p_id uuid, p_step text, p jsonb default '{}') returns void language plpgsql security definer set search_path to 'public' as $f$
declare r mtl_remarks; d mtl_dossiers; v_note text := btrim(coalesce(p->>'note', ''));
begin
  select * into r from mtl_remarks where id = p_id;
  if r.id is null then raise exception 'not_found'; end if;
  d := mtl_dossier_open_row(r.dossier_id);
  select * into r from mtl_remarks where id = p_id for update;
  if v_note = '' then raise exception 'reason_required'; end if;
  if p_step = 'answer' then
    perform mtl_need_side(d.master_project_id, 'contractor');
    if r.status = 'closed' then raise exception 'not_pending'; end if;
    if jsonb_array_length(mtl_files_ok(d.master_project_id, p->'files')) = 0 and r.kind = 'ncr' then raise exception 'evidence_required'; end if;
    update mtl_remarks set status = 'answered', answer = v_note, answer_files = coalesce(p->'files', '[]'), answered_by = auth.uid(), answered_at = now() where id = p_id;
    perform mtl_ncr_move(r.ncr_id, 'capa', null, v_note);
  elsif p_step in ('close','reopen') then
    perform mtl_need_side(d.master_project_id, 'consultant');
    if r.status <> 'answered' then raise exception 'not_pending'; end if;
    -- a rejected station is not settled on paper: its NCR closes with the accepted re-inspection or the waiver
    if p_step = 'close' and exists (select 1 from mtl_itp_points where id = r.point_id and status = 'rejected') then raise exception 'ncr_needs_visit'; end if;
    update mtl_remarks set status = case p_step when 'close' then 'closed' else 'open' end, close_note = v_note, closed_by = case when p_step = 'close' then auth.uid() end, closed_at = case when p_step = 'close' then now() end where id = p_id;
    perform mtl_ncr_move(r.ncr_id, case p_step when 'close' then 'closed' else 'open' end, case when p_step = 'close' then 'repair' end, v_note);
  else raise exception 'invalid_kind'; end if;
  perform mtl_dossier_note(d.id, r.kind || '_' || p_step, r.point_id, v_note);
end $f$;

-- ═════════════ 8. release note
/* what is still missing before these goods may be released */
create or replace function mtl_release_gaps(p_dossier uuid) returns table (kind text, label text) language sql stable security definer set search_path to 'public' as $f$
  select 'itp', 'ITP مصوب' where not exists (select 1 from mtl_itps where dossier_id = p_dossier and status = 'approved')
  union all select 'point', p.item_no || ' ' || p.title from mtl_itp_points p join mtl_itps i on i.id = p.itp_id where i.dossier_id = p_dossier and i.status = 'approved' and p.rule <> '' and not p.is_release and p.status not in ('passed','waived')
  union all select r.kind, coalesce((select code from ex_ncr where id = r.ncr_id) || ': ', '') || left(r.body, 120) from mtl_remarks r where r.dossier_id = p_dossier and r.status <> 'closed'
  union all select 'visit', req_no from mtl_inspections where dossier_id = p_dossier and status in ('requested','returned','assigned','reported','analysed')
  union all select 'doc', title from mtl_dossier_docs where dossier_id = p_dossier and before_ship and need = 'required' and (status <> 'approved' or expires_on < current_date) $f$;
create or replace function mtl_dossier_released(p_dossier uuid, p_confirmed boolean default true) returns numeric language sql stable security definer set search_path to 'public' as $f$
  select coalesce(sum(qty), 0) from mtl_dossier_releases where dossier_id = p_dossier and (status = 'confirmed' or (not p_confirmed and status = 'issued')) $f$;

create or replace function mtl_release_issue(p_dossier uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare d mtl_dossiers := mtl_dossier_open_row(p_dossier); v uuid := mtl_inspector_of(d.master_project_id); g record; v_qty numeric; v_seq int; v_id uuid;
begin
  -- the inspector who saw these goods
  if v is null or not exists (select 1 from mtl_inspections where dossier_id = p_dossier and inspector_id = v and status = 'closed') then raise exception 'not_your_goods' using errcode = '42501'; end if;
  select * into g from mtl_release_gaps(p_dossier) limit 1;
  if found then raise exception 'release_gap:%', g.label; end if;
  v_qty := coalesce(nullif(p->>'qty', '')::numeric, d.qty - mtl_dossier_released(p_dossier, false));
  if v_qty <= 0 or mtl_dossier_released(p_dossier, false) + v_qty > d.qty + 0.000001 then raise exception 'release_qty'; end if;
  perform mtl_files_ok(d.master_project_id, p->'files');
  perform mtl_sign_code();
  select coalesce(max(seq), 0) + 1 into v_seq from mtl_dossier_releases where dossier_id = p_dossier;
  insert into mtl_dossier_releases (dossier_id, seq, note_no, qty, note, files, inspector_id) values (p_dossier, v_seq, coalesce(nullif(btrim(p->>'no'), ''), d.code || '-RN' || lpad(v_seq::text, 2, '0')), v_qty, coalesce(p->>'note', ''), coalesce(p->'files', '[]'), v) returning id into v_id;
  perform mtl_dossier_note(p_dossier, 'release_issue', null, coalesce(p->>'note', ''), jsonb_build_object('release', v_id, 'qty', v_qty));
  return v_id;
end $f$;
create or replace function mtl_release_decide(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare r mtl_dossier_releases; d mtl_dossiers; g record; v_note uuid; v_ok boolean := (p->>'ok')::boolean; v_text text := btrim(coalesce(p->>'note', ''));
begin
  select * into r from mtl_dossier_releases where id = p_id;
  if r.id is null then raise exception 'not_found'; end if;
  d := mtl_dossier_open_row(r.dossier_id);
  select * into r from mtl_dossier_releases where id = p_id for update;
  perform mtl_need_side(d.master_project_id, 'consultant');
  if r.status <> 'issued' then raise exception 'not_pending'; end if;
  if r.issued_by = auth.uid() then raise exception 'separation_of_duties'; end if;
  if v_ok is distinct from true then
    if v_text = '' then raise exception 'reason_required'; end if;
    update mtl_dossier_releases set status = 'returned', decided_by = auth.uid(), decided_at = now(), decide_note = v_text where id = p_id;
    perform mtl_dossier_note(d.id, 'release_return', null, v_text, jsonb_build_object('release', p_id));
    return;
  end if;
  select * into g from mtl_release_gaps(d.id) limit 1;
  if found then raise exception 'release_gap:%', g.label; end if;
  perform mtl_sign_code();
  update mtl_dossier_releases set status = 'confirmed', decided_by = auth.uid(), decided_at = now(), decide_note = v_text where id = p_id;
  update mtl_itp_points set status = 'passed', done_at = now(), done_by = auth.uid(), done_via = p_id where is_release and status = 'open' and itp_id = (select id from mtl_itps where dossier_id = d.id and status = 'approved') and mtl_dossier_released(d.id) >= d.qty - 0.000001;
  -- the one register of release notes, which the stages and the shipments read
  perform set_config('mtl.dos', '1', true);
  insert into mtl_release_notes (dossier_id, master_project_id, release_number, release_date, po_id, notes, doc) values (d.id, d.master_project_id, r.note_no, (now() at time zone 'Asia/Tehran')::date, d.po_id, concat_ws(' · ', 'پروندهٔ کالا ' || d.code, nullif(d.serial, ''), nullif(r.note, '')), coalesce(r.files->0->>'path', '')) returning id into v_note;
  insert into mtl_release_lines (release_id, material_id, quantity_released) values (v_note, d.material_id, r.qty);
  update mtl_dossier_releases set release_id = v_note where id = p_id;
  perform set_config('mtl.dos', '', true);
  perform mtl_track_feed(d.material_id, '{inspection,release}');
  perform mtl_dossier_note(d.id, 'release_confirm', null, v_text, jsonb_build_object('release', p_id, 'qty', r.qty));
end $f$;

/* goods under control leave the factory only in the quantity released; the rest of the order goes on as before */
create or replace function mtl_dossier_gate() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare j jsonb := to_jsonb(new); v_po uuid; v_ship uuid; v_proj uuid; v_held numeric; v_ordered numeric; v_moved numeric; v_qty numeric;
begin
  if auth.uid() is null or coalesce(current_setting('mtl.dos', true), '') = '1' or j->>'employer_item_id' is not null then return new; end if;
  if tg_table_name = 'mtl_release_lines' then v_qty := new.quantity_released; select po_id, master_project_id into v_po, v_proj from mtl_release_notes where id = new.release_id;
  elsif tg_table_name = 'mtl_shipment_lines' then v_qty := new.quantity_shipped; v_po := new.po_id; select master_project_id into v_proj from mtl_shipments where id = new.shipment_id;
  else
    if new.condition = 'shortage' then return new; end if;
    -- a line the entry inspection split off is not a new arrival
    if tg_op = 'INSERT' and new.inspection_status <> 'pending' then return new; end if;
    v_qty := new.quantity_received; select po_id, shipment_id, master_project_id into v_po, v_ship, v_proj from mtl_warehouse_receipts where id = new.receipt_id;
    if v_ship is not null then return new; end if;
  end if;
  if tg_op = 'UPDATE' then
    if to_jsonb(new)->>'material_id' = to_jsonb(old)->>'material_id' and j->>'po_id' is not distinct from to_jsonb(old)->>'po_id'
      and v_qty <= coalesce((to_jsonb(old)->>'quantity_released')::numeric, (to_jsonb(old)->>'quantity_shipped')::numeric, (to_jsonb(old)->>'quantity_received')::numeric, 0) then return new; end if;
  end if;
  select coalesce(sum(d.qty - mtl_dossier_released(d.id)), 0) into v_held from mtl_dossiers d where d.material_id = new.material_id and d.master_project_id = v_proj and (v_po is null or d.po_id = v_po) and d.status = 'open' and d.controlled;
  if v_held <= 0.000001 and tg_table_name <> 'mtl_release_lines' then return new; end if;
  if not exists (select 1 from mtl_dossiers d where d.material_id = new.material_id and d.master_project_id = v_proj and (v_po is null or d.po_id = v_po) and d.status = 'open' and d.controlled) then return new; end if;
  if v_po is null then raise exception 'dossier_name_order'; end if;
  select coalesce(sum(quantity_ordered), 0) into v_ordered from mtl_po_lines where po_id = v_po and material_id = new.material_id;
  if tg_table_name = 'mtl_release_lines' then
    -- by hand only for the part of the order that has no dossier
    select coalesce(sum(l.quantity_released), 0) into v_moved from mtl_release_lines l join mtl_release_notes r on r.id = l.release_id where r.po_id = v_po and l.material_id = new.material_id and l.id <> new.id and not exists (select 1 from mtl_dossier_releases x where x.release_id = r.id);
    select v_ordered - coalesce(sum(qty), 0) into v_ordered from mtl_dossiers where po_id = v_po and material_id = new.material_id and status = 'open' and controlled;
    if v_moved + v_qty > v_ordered + 0.000001 then raise exception 'dossier_release_only'; end if;
    return new;
  end if;
  if tg_table_name = 'mtl_shipment_lines' then select coalesce(sum(quantity_shipped), 0) into v_moved from mtl_shipment_lines where po_id = v_po and material_id = new.material_id and id <> new.id;
  else select coalesce(sum(l.quantity_received), 0) into v_moved from mtl_warehouse_lines l join mtl_warehouse_receipts r on r.id = l.receipt_id where r.po_id = v_po and l.material_id = new.material_id and l.condition <> 'shortage' and l.id <> new.id; end if;
  if v_moved + v_qty > v_ordered - v_held + 0.000001 then raise exception 'dossier_not_released'; end if;
  return new;
end $f$;
do $$ declare t text; begin
  foreach t in array array['mtl_release_lines','mtl_shipment_lines','mtl_warehouse_lines'] loop
    execute format('create or replace trigger trg_mtl_dossier_gate before insert or update on %I for each row execute function mtl_dossier_gate()', t);
  end loop;
end $$;
/* the order under a dossier: its line does not fall below the dossiers, and the order is not deleted */
create or replace function mtl_dossier_order_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare v_left numeric; v_need numeric;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then return coalesce(new, old); end if;
  if tg_table_name = 'mtl_purchase_orders' then
    if not old.is_demo and exists (select 1 from mtl_dossiers where po_id = old.id and status = 'open') then raise exception 'order_has_records'; end if;
    return old;
  end if;
  select coalesce(sum(qty), 0) into v_need from mtl_dossiers where po_id = old.po_id and material_id = old.material_id and status = 'open';
  if v_need > 0 then
    select coalesce(sum(quantity_ordered), 0) into v_left from mtl_po_lines where po_id = old.po_id and material_id = old.material_id and id <> old.id;
    if tg_op = 'UPDATE' and new.po_id = old.po_id and new.material_id = old.material_id then v_left := v_left + new.quantity_ordered; end if;
    if v_left < v_need - 0.000001 then raise exception 'dossier_qty'; end if;
  end if;
  return coalesce(new, old);
end $f$;
create or replace trigger trg_mtl_dossier_order before update or delete on mtl_po_lines for each row execute function mtl_dossier_order_guard();
create or replace trigger trg_mtl_dossier_order before delete on mtl_purchase_orders for each row execute function mtl_dossier_order_guard();
/* a release note that came from a dossier is not edited or deleted by hand */
create or replace function mtl_dossier_note_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare v uuid := case tg_table_name when 'mtl_release_notes' then (to_jsonb(old)->>'id')::uuid else (to_jsonb(old)->>'release_id')::uuid end;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 or coalesce(current_setting('mtl.dos', true), '') = '1' then return coalesce(new, old); end if;
  if exists (select 1 from mtl_dossier_releases where release_id = v) then raise exception 'dossier_release_only'; end if;
  return coalesce(new, old);
end $f$;
create or replace trigger trg_mtl_dossier_note before update or delete on mtl_release_notes for each row execute function mtl_dossier_note_guard();
create or replace trigger trg_mtl_dossier_note before update or delete on mtl_release_lines for each row execute function mtl_dossier_note_guard();

/* what was done for an item, by order and step: as in 023; the visits of a dossier are many for the same goods, so its inspection counts once, with its release */
create or replace function mtl_track_records(p_material uuid) returns table (po uuid, step text, qty numeric, grp text, on_date date, label text, doc text, by_user uuid) language sql stable security definer set search_path to 'public' as $f$
  with po as (select l.id as line_id, l.quantity_ordered as ordered, o.* from mtl_po_lines l join mtl_purchase_orders o on o.id = l.po_id where l.material_id = p_material and o.status in ('issued','active','completed')),
  wh as (select w.*, r.receipt_number, r.receipt_date, r.created_by as made_by, coalesce(r.po_id, (select s.po_id from mtl_shipment_lines s where s.shipment_id = r.shipment_id and s.material_id = w.material_id and s.po_id is not null order by s.id limit 1)) as order_id
    from mtl_warehouse_lines w join mtl_warehouse_receipts r on r.id = w.receipt_id where w.material_id = p_material and w.condition <> 'shortage' and w.employer_item_id is null)
  select po.id, 'po_issue', po.ordered, '', po.po_date, 'سفارش ' || po.po_number, '', po.created_by from po
  union all
  select po.id, 'manufacturing', least(po.ordered, case when f.status in ('fat_passed','ready_for_shipment') then coalesce(f.ready_qty, po.ordered) when f.status = 'fat_failed' then 0 else coalesce(f.ready_qty, 0) end), '',
    coalesce(f.actual_ready_date, f.fat_date, f.updated_at::date), 'ساخت و FAT سفارش ' || po.po_number, f.doc, coalesce(f.updated_by, f.created_by) from po join mtl_manufacturing f on f.po_line_id = po.line_id
  union all
  select i.po_id, 'inspection', (g->>'qty')::numeric, i.point, i.decided_at::date, 'بازرسی ' || i.req_no || ' · گزارش ' || i.report_no, coalesce(i.analysis_file, i.report_files->0->>'path', ''), i.requested_by
    from mtl_inspections i cross join lateral jsonb_array_elements(i.items) g where g->>'material_id' = p_material::text and i.dossier_id is null and i.status = 'closed' and i.decision in ('release','conditional')
  union all
  select d.po_id, 'inspection', x.qty, 'dossier', x.decided_at::date, 'پروندهٔ کالا ' || d.code, coalesce(x.files->0->>'path', ''), x.issued_by from mtl_dossiers d join mtl_dossier_releases x on x.dossier_id = d.id and x.status = 'confirmed' where d.material_id = p_material and d.status = 'open'
  union all
  select r.po_id, 'release', l.quantity_released, '', r.release_date, 'گواهی ترخیص ' || r.release_number, r.doc, r.created_by from mtl_release_lines l join mtl_release_notes r on r.id = l.release_id where l.material_id = p_material
  union all
  select l.po_id, 'shipping', l.quantity_shipped, '', s.shipment_date, 'محموله ' || s.shipment_number, s.doc, s.created_by from mtl_shipment_lines l join mtl_shipments s on s.id = l.shipment_id
    where l.material_id = p_material and l.employer_item_id is null and s.status <> 'planned'
  union all
  select wh.order_id, 'site_receipt', wh.quantity_received, '', wh.receipt_date, 'رسید ' || wh.receipt_number, '', wh.made_by from wh
  union all
  select wh.order_id, 'entry_inspection', wh.quantity_received, '', coalesce(wh.inspected_at::date, wh.receipt_date), 'بازرسی ورودی رسید ' || wh.receipt_number, wh.inspect_report, wh.made_by from wh where wh.condition = 'ok' and wh.inspection_status = 'accepted'
$f$;
revoke all on function mtl_track_records(uuid) from public, anon, authenticated;

-- ═════════════ 9. Final Book
/* the lines of the checklist: what the file proves by itself, and the papers that are handed in */
create or replace function mtl_book_lines(p_dossier uuid) returns table (chapter int, sort int, key text, title text, need text, done boolean, state text) language sql stable security definer set search_path to 'public' as $f$
  select 1, 0, 'identity', 'شناسنامهٔ کالا، سازنده و سفارش', 'required', d.manufacturer <> '' and d.title <> '', case when d.manufacturer = '' then 'نام سازنده وارد نشده است' else '' end from mtl_dossiers d where d.id = p_dossier
  union all select 3, 0, 'itp', 'ITP / QCP مصوب و سوابق ویرایش', 'required', exists (select 1 from mtl_itps where dossier_id = p_dossier and status = 'approved'), ''
  union all select 5, 0, 'points', 'درخواست‌ها و گزارش‌های بازرسی همهٔ ایستگاه‌ها', 'required', count(*) > 0 and count(*) filter (where p.status not in ('passed','waived')) = 0, (count(*) filter (where p.status in ('passed','waived')))::text || ' از ' || count(*)::text
    from mtl_itp_points p join mtl_itps i on i.id = p.itp_id where i.dossier_id = p_dossier and i.status = 'approved' and p.rule <> '' and not p.is_release
  union all select 6, 0, 'analysis', 'تحلیل مشاور و تصمیم کارفرما', 'required', count(*) filter (where status = 'closed') > 0 and count(*) filter (where status in ('requested','returned','assigned','reported','analysed')) = 0, '' from mtl_inspections where dossier_id = p_dossier
  union all select 7, 0, 'ncr', 'کامنت‌ها، NCR، اقدام اصلاحی و Waiver', 'required', bool_and(open = 0), coalesce(nullif(max(open), 0)::text || ' مورد باز', '') from (select count(*) as open from mtl_remarks where dossier_id = p_dossier and status <> 'closed') z
  union all select 8, 0, 'release', 'Release Note', 'required', mtl_dossier_released(p_dossier) >= d.qty - 0.000001, mtl_dossier_released(p_dossier)::text || ' از ' || d.qty::text from mtl_dossiers d where d.id = p_dossier
  union all select x.chapter, x.sort, x.id::text, x.title, x.need, x.status = 'approved' and (x.expires_on is null or x.expires_on >= current_date), case when x.expires_on < current_date then 'منقضی' else x.status end from mtl_dossier_docs x where x.dossier_id = p_dossier $f$;
create or replace function mtl_book_percent(p_dossier uuid) returns int language sql stable security definer set search_path to 'public' as $f$
  select coalesce(floor(100.0 * count(*) filter (where done) / nullif(count(*), 0)), 0)::int from mtl_book_lines(p_dossier) where need = 'required' $f$;

/* p_step: add {chapter, title, need, before_ship} · attach {files|link, expires_on} (contractor, consultant) · approve · return {note} · need {need, reason, before_ship} (consultant) · delete (a line added by mistake, without a file) */
create or replace function mtl_book_doc(p_dossier uuid, p_doc uuid, p_step text, p jsonb default '{}') returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare d mtl_dossiers := mtl_dossier_open_row(p_dossier); x mtl_dossier_docs; v_id uuid := p_doc; v_note text := btrim(coalesce(p->>'note', '')); v_new jsonb;
begin
  if d.book_locked then raise exception 'book_locked'; end if;
  if p_step in ('approve','return','need') then perform mtl_need_side(d.master_project_id, 'consultant'); else perform mtl_need_side(d.master_project_id, 'contractor', 'consultant'); end if;
  if p_step = 'add' then
    if btrim(coalesce(p->>'title', '')) = '' or coalesce((p->>'chapter')::int, 0) not in (2, 4, 9, 10, 11, 12) then raise exception 'itp_incomplete'; end if;
    insert into mtl_dossier_docs (dossier_id, chapter, sort, title, need, before_ship) values (p_dossier, (p->>'chapter')::int, (select coalesce(max(sort), 0) + 1 from mtl_dossier_docs where dossier_id = p_dossier and chapter = (p->>'chapter')::int), btrim(p->>'title'), case when p->>'need' = 'optional' then 'optional' else 'required' end, coalesce((p->>'before_ship')::boolean, false)) returning id into v_id;
    x.title := btrim(p->>'title');
  else
    select * into x from mtl_dossier_docs where id = p_doc and dossier_id = p_dossier for update;
    if x.id is null then raise exception 'not_found'; end if;
    if p_step = 'attach' then
      v_new := mtl_files_ok(d.master_project_id, p->'files');
      if jsonb_array_length(v_new) = 0 and p->'link' is null then raise exception 'evidence_required'; end if;
      if p->'link' is not null and (jsonb_typeof(p->'link') <> 'object' or btrim(coalesce(p->'link'->>'title', '')) = '' or mtl_file_project(p->'link'->>'path') is distinct from d.master_project_id) then raise exception 'file_invalid'; end if;
      update mtl_dossier_docs set files = files || (select coalesce(jsonb_agg(jsonb_build_object('path', f->>'path', 'name', f->>'name', 'rev', coalesce(p->>'rev', ''), 'at', now(), 'by', auth.uid())), '[]') from jsonb_array_elements(v_new) f), link = coalesce(p->'link', link),
        expires_on = case when p ? 'expires_on' then nullif(p->>'expires_on', '')::date else expires_on end, need = case when need = 'na' then 'required' else need end, status = 'submitted', submitted_by = auth.uid(), submitted_at = now(), note = v_note, decided_by = null, decided_at = null where id = p_doc;
    elsif p_step = 'approve' then
      if x.status <> 'submitted' then raise exception 'not_pending'; end if;
      if x.submitted_by = auth.uid() then raise exception 'separation_of_duties'; end if;
      if x.expires_on < current_date then raise exception 'doc_expired'; end if;
      update mtl_dossier_docs set status = 'approved', decided_by = auth.uid(), decided_at = now(), note = v_note where id = p_doc;
    elsif p_step = 'return' then
      if x.status not in ('submitted','approved') then raise exception 'not_pending'; end if;
      if v_note = '' then raise exception 'reason_required'; end if;
      update mtl_dossier_docs set status = 'returned', decided_by = auth.uid(), decided_at = now(), note = v_note where id = p_doc;
    elsif p_step = 'need' then
      if p->>'need' not in ('required','optional','na') then raise exception 'invalid_kind'; end if;
      if p->>'need' = 'na' and v_note = '' then raise exception 'reason_required'; end if;
      update mtl_dossier_docs set need = p->>'need', na_reason = case when p->>'need' = 'na' then v_note else '' end, before_ship = coalesce((p->>'before_ship')::boolean, before_ship) where id = p_doc;
    elsif p_step = 'delete' then
      if x.files <> '[]' or x.link is not null or x.status <> 'missing' or exists (select 1 from mtl_dossier_log where dossier_id = p_dossier and step = 'doc_need' and data->>'doc' = p_doc::text) then raise exception 'doc_has_files'; end if;
      if x.need = 'required' then perform mtl_need_side(d.master_project_id, 'consultant'); end if;
      delete from mtl_dossier_docs where id = p_doc;
    else raise exception 'invalid_kind'; end if;
  end if;
  perform mtl_dossier_note(p_dossier, 'doc_' || p_step, null, concat_ws(': ', x.title, nullif(v_note, '')), jsonb_build_object('doc', v_id));
  return v_id;
end $f$;
/* the employer takes the book over (one-time code): it is locked; a later paper means a new revision */
create or replace function mtl_book_close(p_dossier uuid, p_note text) returns int language plpgsql security definer set search_path to 'public' as $f$
declare d mtl_dossiers := mtl_dossier_open_row(p_dossier);
begin
  perform mtl_need_side(d.master_project_id, 'employer');
  if d.book_locked then raise exception 'book_locked'; end if;
  if exists (select 1 from mtl_book_lines(p_dossier) where need = 'required' and not done) then raise exception 'book_not_complete'; end if;
  if exists (select 1 from mtl_itps where dossier_id = p_dossier and status in ('draft','submitted','reviewed','returned')) then raise exception 'itp_open'; end if;
  perform mtl_sign_code();
  update mtl_dossiers set book_locked = true, book_rev = book_rev + 1, book_closed_by = auth.uid(), book_closed_at = now(), book_note = coalesce(p_note, '') where id = p_dossier;
  perform mtl_dossier_note(p_dossier, 'book_close', null, coalesce(p_note, ''), jsonb_build_object('rev', d.book_rev + 1));
  return d.book_rev + 1;
end $f$;
create or replace function mtl_book_reopen(p_dossier uuid, p_reason text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare d mtl_dossiers := mtl_dossier_open_row(p_dossier);
begin
  perform mtl_need_side(d.master_project_id, 'employer', 'consultant');
  if not d.book_locked then raise exception 'not_pending'; end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'reason_required'; end if;
  update mtl_dossiers set book_locked = false where id = p_dossier;
  perform mtl_dossier_note(p_dossier, 'book_reopen', null, btrim(p_reason), jsonb_build_object('rev', d.book_rev));
end $f$;

-- ═════════════ 10. inspectors
create or replace function mtl_inspector_save(p_project uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare v_user uuid := nullif(p->>'user_id', '')::uuid; v_id uuid;
begin
  if not (mtl_side(p_project, 'consultant') or mtl_can_configure()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v_user is null or btrim(coalesce(p->>'agency', '')) = '' or not exists (select 1 from profiles where id = v_user) then raise exception 'inspection_incomplete'; end if;
  -- the third party is a third party
  if coalesce((p->>'active')::boolean, true) and (exists (select 1 from mtl_project_roles where project_id = p_project and user_id = v_user and active and role <> 'inspector') or exists (select 1 from master_project_team where project_id = p_project and user_id = v_user)) then raise exception 'inspector_conflict'; end if;
  insert into mtl_inspectors (project_id, user_id, name, agency, active, valid_until) values (p_project, v_user, coalesce(nullif(btrim(p->>'name'), ''), mtl_who(v_user)), btrim(p->>'agency'), coalesce((p->>'active')::boolean, true), nullif(p->>'valid_until', '')::date)
  on conflict (project_id, user_id) do update set name = excluded.name, agency = excluded.agency, active = excluded.active, valid_until = excluded.valid_until returning id into v_id;
  return v_id;
end $f$;
create or replace function mtl_inspectors_list(p_project uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not mtl_dossier_sees(p_project) then return '[]'; end if;
  return coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('open', (select count(*) from mtl_inspections where inspector_id = s.id and status = 'assigned'), 'total', (select count(*) from mtl_inspections where inspector_id = s.id and status in ('reported','analysed','closed'))) order by s.active desc, s.name) from mtl_inspectors s where project_id = p_project), '[]');
end $f$;
/* people who may be named an inspector: accounts with no part in this project */
create or replace function mtl_inspector_people(p_project uuid, p_q text) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not (mtl_side(p_project, 'consultant') or mtl_can_configure()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_q, ''))) < 3 then return '[]'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', full_name)) from (select f.id, f.full_name from profiles f where f.full_name ilike '%' || replace(replace(btrim(p_q), '%', ''), '_', '') || '%'
    and not exists (select 1 from master_project_team t where t.project_id = p_project and t.user_id = f.id) and not exists (select 1 from mtl_project_roles r where r.project_id = p_project and r.user_id = f.id and r.active and r.role <> 'inspector') order by f.full_name limit 12) z), '[]');
end $f$;

-- ═════════════ 11. reading
create or replace function mtl_dossier_list(p_project uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not mtl_dossier_sees(p_project) then return '[]'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'code', d.code, 'title', d.title, 'qty', d.qty, 'unit', d.unit, 'serial', d.serial, 'heat_no', d.heat_no, 'manufacturer', d.manufacturer, 'po_id', d.po_id, 'material_id', d.material_id, 'po_number', o.po_number, 'status', d.status, 'controlled', d.controlled,
      'itp', (select jsonb_build_object('rev', i.rev, 'status', i.status) from mtl_itps i where i.dossier_id = d.id and i.status <> 'superseded' order by (i.status = 'approved') desc, i.rev desc limit 1), 'itp_wait', (select status from mtl_itps where dossier_id = d.id and status in ('draft','submitted','reviewed','returned')),
      'stations', coalesce(p.n, 0), 'passed', coalesce(p.done, 0), 'current', p.cur, 'visit', (select jsonb_build_object('no', v.req_no, 'status', v.status, 'on', coalesce(v.agreed_on, v.wanted_on)) from mtl_inspections v where v.dossier_id = d.id and v.status in ('requested','returned','assigned','reported','analysed') order by v.requested_at limit 1),
      'waiver', (select status from mtl_waivers where dossier_id = d.id and status in ('requested','supported') limit 1), 'ncr', (select count(*) from mtl_remarks where dossier_id = d.id and kind = 'ncr' and status <> 'closed'), 'comments', (select count(*) from mtl_remarks where dossier_id = d.id and kind = 'comment' and status <> 'closed'),
      'released', mtl_dossier_released(d.id), 'release_wait', exists (select 1 from mtl_dossier_releases where dossier_id = d.id and status = 'issued'), 'book', mtl_book_percent(d.id), 'book_rev', d.book_rev, 'book_locked', d.book_locked) order by d.seq desc)
    from mtl_dossiers d join mtl_purchase_orders o on o.id = d.po_id
    left join lateral (select count(*) as n, count(*) filter (where x.status in ('passed','waived')) as done, (array_agg(x.item_no || ' ' || x.title || case when x.rule = 'H' then ' (H)' else '' end order by x.sort) filter (where x.status not in ('passed','waived')))[1] as cur
      from mtl_itp_points x join mtl_itps i on i.id = x.itp_id where i.dossier_id = d.id and i.status = 'approved' and x.rule <> '' and not x.is_release) p on true
    where d.master_project_id = p_project), '[]');
end $f$;

create or replace function mtl_itp_json(p_itp uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select to_jsonb(i) || jsonb_build_object('prepared_name', mtl_who(i.prepared_by), 'reviewed_name', mtl_who(i.reviewed_by), 'approved_name', mtl_who(i.approved_by),
    'points', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'stage', p.stage, 'stageTitle', p.stage_title, 'no', p.item_no, 'title', p.title, 'procedure', p.procedure, 'reference', p.reference, 'criteria', p.criteria, 'frequency', p.frequency, 'remarks', p.remarks, 'm', p.m, 'c', p.c, 't', p.t, 'papers', p.papers, 'release', p.is_release,
      'rule', p.rule, 'status', p.status, 'done_at', p.done_at, 'done_name', mtl_who(p.done_by), 'blockers', case when i.status = 'approved' and p.status in ('open','rejected') then (select coalesce(jsonb_agg(b.item_no), '[]') from mtl_point_blockers(p.id) b) else '[]' end) order by p.sort) from mtl_itp_points p where p.itp_id = i.id), '[]'))
  from mtl_itps i where i.id = p_itp $f$;

create or replace function mtl_dossier_get(p_id uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare d mtl_dossiers; v_pr uuid; v_money boolean; v_analysis boolean;
begin
  select * into d from mtl_dossiers where id = p_id;
  if d.id is null or not mtl_dossier_sees(d.master_project_id) then raise exception 'not_found'; end if;
  v_pr := d.master_project_id;
  v_money := mtl_side(v_pr, 'consultant') or mtl_side(v_pr, 'employer') or is_admin_user();
  v_analysis := v_money or not mtl_side(v_pr, 'contractor');
  return to_jsonb(d) || jsonb_build_object('po_number', (select po_number from mtl_purchase_orders where id = d.po_id), 'project', (select coalesce(to_jsonb(m)->>'official_name', to_jsonb(m)->>'name') from master_projects m where id = v_pr), 'released', mtl_dossier_released(p_id), 'book_closed_name', mtl_who(d.book_closed_by),
    'sides', (select coalesce(jsonb_agg(s), '[]') from unnest(array['contractor','consultant','employer','manager']) s where mtl_side(v_pr, s)),
    'itps', (select coalesce(jsonb_agg(mtl_itp_json(i.id) order by i.rev desc), '[]') from mtl_itps i where i.dossier_id = p_id),
    'visits', (select coalesce(jsonb_agg(to_jsonb(v) - '{man_days,day_rate,expenses,invoice_no,paid_on,payer}'::text[] || jsonb_build_object('requested_name', mtl_who(v.requested_by), 'reported_name', mtl_who(v.reported_by), 'analysed_name', mtl_who(v.analysed_by), 'decided_name', mtl_who(v.decided_by))
      || case when v_analysis or v.status = 'closed' then '{}' else '{"analysis": {}, "cover_files": [], "analysis_no": ""}'::jsonb end || case when v_money then jsonb_build_object('payer', v.payer, 'man_days', v.man_days, 'day_rate', v.day_rate, 'expenses', v.expenses) else '{}' end order by v.requested_at desc), '[]') from mtl_inspections v where v.dossier_id = p_id),
    'waivers', (select coalesce(jsonb_agg(to_jsonb(w) || jsonb_build_object('requested_name', mtl_who(w.requested_by), 'consultant_name', mtl_who(w.consultant_by), 'manager_name', mtl_who(w.manager_by), 'item_no', p.item_no, 'point_title', p.title) order by w.requested_at desc), '[]') from mtl_waivers w join mtl_itp_points p on p.id = w.point_id where w.dossier_id = p_id),
    'remarks', (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('code', n.code, 'disposition', n.disposition, 'made_name', mtl_who(r.made_by), 'answered_name', mtl_who(r.answered_by), 'closed_name', mtl_who(r.closed_by), 'item_no', p.item_no) order by (r.status = 'closed'), r.made_at desc), '[]')
      from mtl_remarks r left join ex_ncr n on n.id = r.ncr_id left join mtl_itp_points p on p.id = r.point_id where r.dossier_id = p_id),
    'releases', (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('issued_name', mtl_who(r.issued_by), 'decided_name', mtl_who(r.decided_by)) order by r.seq), '[]') from mtl_dossier_releases r where r.dossier_id = p_id),
    'gaps', (select coalesce(jsonb_agg(jsonb_build_object('kind', g.kind, 'label', g.label)), '[]') from mtl_release_gaps(p_id) g),
    'docs', (select coalesce(jsonb_agg(to_jsonb(x) || jsonb_build_object('submitted_name', mtl_who(x.submitted_by), 'decided_name', mtl_who(x.decided_by)) order by x.chapter, x.sort), '[]') from mtl_dossier_docs x where x.dossier_id = p_id),
    'book', (select coalesce(jsonb_agg(to_jsonb(b) order by b.chapter, b.sort), '[]') from mtl_book_lines(p_id) b), 'percent', mtl_book_percent(p_id),
    'shipments', (select coalesce(jsonb_agg(jsonb_build_object('no', s.shipment_number, 'on', s.shipment_date, 'qty', l.quantity_shipped, 'doc', s.doc, 'status', s.status) order by s.shipment_date), '[]') from mtl_shipment_lines l join mtl_shipments s on s.id = l.shipment_id where l.po_id = d.po_id and l.material_id = d.material_id),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('at', g.at, 'name', mtl_who(g.by), 'step', g.step, 'note', g.note, 'item_no', p.item_no, 'data', g.data) order by g.id desc), '[]') from (select * from mtl_dossier_log where dossier_id = p_id order by id desc limit 400) g left join mtl_itp_points p on p.id = g.point_id));
end $f$;

/* the whole page of the inspector: the visits given to this person and the goods they belong to. No prices, no costs, no analysis, no letters */
create or replace function mtl_insp_desk() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare v_ids uuid[];
begin
  select array_agg(id) into v_ids from mtl_inspectors where user_id = auth.uid() and active and (valid_until is null or valid_until >= current_date);
  if v_ids is null then return jsonb_build_object('me', null, 'visits', '[]'::jsonb, 'goods', '[]'::jsonb); end if;
  return jsonb_build_object('me', (select jsonb_build_object('name', name, 'agency', agency, 'until', valid_until) from mtl_inspectors where id = any (v_ids) order by valid_until desc nulls first limit 1),
    'visits', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'dossier', v.dossier_id, 'no', v.req_no, 'status', v.status, 'mode', v.mode, 'points', v.point_ids, 'point', v.point, 'on', v.agreed_on, 'wanted_time', v.wanted_time, 'place', v.place, 'contact', v.contact, 'note', v.ready_note, 'call_note', v.call_note, 'files', v.attachments,
        'report_no', v.report_no, 'visited_on', v.visited_on, 'report_note', v.report_note, 'advice', v.advice, 'report_files', v.report_files, 'results', v.results, 'result', v.result, 'returned', (select l->>'note' from jsonb_array_elements(v.log) with ordinality z(l, n) where l->>'step' = 'back' order by n desc limit 1)) order by (v.status = 'assigned') desc, v.agreed_on), '[]')
      from mtl_inspections v where v.inspector_id = any (v_ids) and v.status in ('assigned','reported','analysed','closed')),
    'goods', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'code', d.code, 'title', d.title, 'qty', d.qty, 'unit', d.unit, 'serial', d.serial, 'heat_no', d.heat_no, 'manufacturer', d.manufacturer, 'place', d.place, 'project_id', d.master_project_id, 'project', (select coalesce(to_jsonb(m)->>'official_name', to_jsonb(m)->>'name') from master_projects m where m.id = d.master_project_id), 'released', mtl_dossier_released(d.id, false),
        'itp', (select mtl_itp_json(i.id) - '{prepared_by,reviewed_by,approved_by,review_note,template_id}'::text[] from mtl_itps i where i.dossier_id = d.id and i.status = 'approved'),
        'docs', (select coalesce(jsonb_agg(jsonb_build_object('chapter', x.chapter, 'title', x.title, 'files', case when x.files <> '[]' then jsonb_build_array(x.files->-1) else '[]' end, 'link', x.link) order by x.chapter, x.sort), '[]') from mtl_dossier_docs x where x.dossier_id = d.id and x.chapter in (2, 4) and x.status = 'approved'),
        'remarks', (select coalesce(jsonb_agg(jsonb_build_object('kind', r.kind, 'code', (select code from ex_ncr where id = r.ncr_id), 'point', r.point_id, 'text', r.body, 'action', r.action, 'status', r.status, 'answer', r.answer, 'files', r.files, 'answer_files', r.answer_files) order by (r.status = 'closed'), r.made_at desc), '[]')
          from mtl_remarks r where r.dossier_id = d.id and exists (select 1 from mtl_inspections v where v.inspector_id = any (v_ids) and v.dossier_id = d.id and (r.point_id = any (v.point_ids) or v.id = r.inspection_id))),
        'gaps', (select coalesce(jsonb_agg(jsonb_build_object('kind', g.kind, 'label', case when g.kind in ('ncr','comment') then split_part(g.label, ':', 1) else g.label end)), '[]') from mtl_release_gaps(d.id) g),
        'can_release', exists (select 1 from mtl_inspections v where v.dossier_id = d.id and v.inspector_id = any (v_ids) and v.status = 'closed'),
        'releases', (select coalesce(jsonb_agg(jsonb_build_object('no', r.note_no, 'qty', r.qty, 'status', r.status, 'at', r.issued_at, 'note', r.note, 'files', r.files, 'decide_note', r.decide_note) order by r.seq), '[]') from mtl_dossier_releases r where r.dossier_id = d.id and r.inspector_id = any (v_ids))) order by d.seq), '[]')
      from mtl_dossiers d where d.status = 'open' and exists (select 1 from mtl_inspections v where v.dossier_id = d.id and v.inspector_id = any (v_ids) and v.status in ('assigned','reported','analysed','closed'))));
end $f$;

/* what waits for this person; p_project null: in every project. The bell and «my work» read the same list */
create or replace function mtl_dossier_tasks(p_project uuid default null) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare v_out jsonb := '[]'; pr uuid; is_c boolean; is_s boolean; is_e boolean; is_m boolean; g record;
begin
  if auth.uid() is null or not app_module_open('material') then return v_out; end if;
  for pr in select distinct master_project_id from mtl_dossiers where status = 'open' and (p_project is null or master_project_id = p_project) loop
    is_c := mtl_side(pr, 'contractor'); is_s := mtl_side(pr, 'consultant'); is_e := mtl_side(pr, 'employer'); is_m := mtl_side(pr, 'manager');
    if not (is_c or is_s or is_e or is_m) then continue; end if;
    for g in
      select d.id, d.code, d.title, x.* from mtl_dossiers d join lateral (
        select 'itp' as kind, 'i' || i.id as key, case i.status when 'submitted' then 'ITP ویرایش ' || i.rev || ' منتظر بررسی شماست' when 'reviewed' then 'ITP ویرایش ' || i.rev || ' منتظر تصویب کارفرماست' else 'ITP برگشت خورده؛ اصلاح و ارسال دوباره' end as body, coalesce(i.reviewed_at, i.submitted_at, i.created_at) as at
          from mtl_itps i where i.dossier_id = d.id and ((i.status = 'submitted' and is_s) or (i.status = 'reviewed' and is_e) or (i.status = 'returned' and is_c))
        union all select 'visit', 'v' || v.id, v.req_no || ': ' || case v.status when 'requested' then 'بررسی درخواست و تخصیص بازرس' when 'returned' then 'درخواست برگشت خورده؛ اصلاح کنید' when 'reported' then 'گزارش بازرس منتظر تحلیل شماست' else 'منتظر تصمیم کارفرما' end, coalesce(v.requested_at, now())
          from mtl_inspections v where v.dossier_id = d.id and ((v.status in ('requested','reported') and is_s) or (v.status = 'returned' and is_c) or (v.status = 'analysed' and is_e))
        union all select 'waiver', 'w' || w.id, 'درخواست عبور از ایستگاه ' || p.item_no || case w.status when 'requested' then ' منتظر نظر مشاور' else ' منتظر تصمیم مدیر پروژه' end, w.requested_at from mtl_waivers w join mtl_itp_points p on p.id = w.point_id where w.dossier_id = d.id and ((w.status = 'requested' and is_s) or (w.status = 'supported' and is_m))
        union all select r.kind, 'r' || r.id, case r.kind when 'ncr' then coalesce((select code from ex_ncr where id = r.ncr_id), 'NCR') else 'کامنت' end || case r.status when 'open' then ' منتظر پاسخ پیمانکار: ' else ' پاسخ داده شد؛ بررسی کنید: ' end || left(r.body, 80), coalesce(r.answered_at, r.made_at) from mtl_remarks r where r.dossier_id = d.id and ((r.status = 'open' and is_c) or (r.status = 'answered' and is_s and not exists (select 1 from mtl_itp_points p where p.id = r.point_id and p.status = 'rejected')))
        union all select 'release', 'n' || n.id, 'Release Note ' || n.note_no || ' منتظر تأیید مشاور', n.issued_at from mtl_dossier_releases n where n.dossier_id = d.id and n.status = 'issued' and is_s
        union all select 'doc', 'd' || d.id, count(*)::text || ' مدرک Final Book ' || case when is_s then 'منتظر تأیید شماست' else 'برگشت خورده است' end, min(coalesce(x.submitted_at, now())) from mtl_dossier_docs x where x.dossier_id = d.id and ((x.status = 'submitted' and is_s) or (x.status = 'returned' and is_c and not is_s)) having count(*) > 0
      ) x on true where d.master_project_id = pr and d.status = 'open' order by x.at limit 60 loop
      v_out := v_out || jsonb_build_object('id', 'mt-qd-' || g.key, 'source', 'material', 'module', 'material', 'severity', case when g.at < now() - interval '7 days' then 'warn' else 'action' end, 'title', g.code || ' — ' || g.title, 'body', g.body, 'at', g.at, 'dossier', g.id, 'kind', g.kind);
    end loop;
  end loop;
  return v_out;
end $f$;
do $$ declare v text; begin
  if to_regprocedure('my_material_notifications()') is null then return; end if;
  v := pg_get_functiondef('my_material_notifications()'::regprocedure);
  if position('mtl_dossier_tasks' in v) > 0 then return; end if;
  v := regexp_replace(v, 'return v;(\s*end\s*\$\w*\$\s*)$', 'return v || mtl_dossier_tasks();\1');
  if position('mtl_dossier_tasks' in v) = 0 then raise notice 'my_material_notifications: the last line was not found, the bell has no dossier items'; return; end if;
  execute v;
end $$;

-- ═════════════ 12. files of the inspector: only those of the goods given to them
create or replace function mtl_insp_file(p_name text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  with me as (select mtl_inspector_of(mtl_file_project(p_name)) as id), v as (select i.* from mtl_inspections i join me on me.id = i.inspector_id where i.status in ('assigned','reported','analysed','closed')), f as (select jsonb_build_array(jsonb_build_object('path', p_name)) as x)
  select exists (select 1 from v, f where v.attachments @> f.x or v.report_files @> f.x)
    or exists (select 1 from v join mtl_itps i on i.dossier_id = v.dossier_id and i.status = 'approved', f where i.files @> f.x)
    or exists (select 1 from v join mtl_dossier_docs x on x.dossier_id = v.dossier_id and x.status = 'approved' and x.chapter in (2, 4), f where x.files @> f.x)
    or exists (select 1 from v join mtl_remarks r on r.dossier_id = v.dossier_id and (r.point_id = any (v.point_ids) or r.inspection_id = v.id), f where r.files @> f.x or r.answer_files @> f.x)
    or exists (select 1 from mtl_dossier_releases r join me on me.id = r.inspector_id, f where r.files @> f.x) $f$;
create or replace function mtl_insp_eng_file(p_name text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from mtl_inspections i join mtl_dossier_docs x on x.dossier_id = i.dossier_id and x.status = 'approved' and x.chapter in (2, 4) and x.link->>'path' = p_name
    where i.inspector_id = mtl_inspector_of(mtl_file_project(p_name)) and i.status in ('assigned','reported','analysed','closed')) $f$;
create or replace function mtl_itp_source(p_name text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select mtl_template_editor() and exists (select 1 from mtl_itp_templates where source_path = p_name) $f$;
do $$ begin
  if to_regclass('storage.objects') is null then return; end if;
  drop policy if exists mtl_insp_read on storage.objects;
  create policy mtl_insp_read on storage.objects for select to authenticated using (bucket_id = 'mtl-docs' and mtl_insp_file(name));
  drop policy if exists mtl_insp_eng_read on storage.objects;
  create policy mtl_insp_eng_read on storage.objects for select to authenticated using (bucket_id = 'eng-afd' and mtl_insp_eng_file(name));
  drop policy if exists mtl_insp_insert on storage.objects;
  create policy mtl_insp_insert on storage.objects for insert to authenticated with check (bucket_id = 'mtl-docs' and mtl_inspector_of(mtl_file_project(name)) is not null);
  -- the source file of a template of the library is opened from every project
  drop policy if exists mtl_itp_source_read on storage.objects;
  create policy mtl_itp_source_read on storage.objects for select to authenticated using (bucket_id = 'mtl-docs' and mtl_itp_source(name));
end $$;

-- ═════════════ 13. an account that is only an inspector opens no module at all
create or replace function mtl_inspector_only() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and exists (select 1 from mtl_inspectors where user_id = auth.uid()) and not is_admin_user() and not exists (select 1 from master_project_team where user_id = auth.uid()) and not exists (select 1 from mtl_project_roles where user_id = auth.uid() and active) $f$;
do $$ declare v text; begin
  if to_regprocedure('app_module_open(text)') is not null then
    v := pg_get_functiondef('app_module_open(text)'::regprocedure);
    if position('mtl_inspector_only' in v) = 0 then
      -- usermgmt/014 asks um_module_open_for, usermgmt/010 the table itself
      v := replace(replace(v, 'or um_module_open_for(', 'or not mtl_inspector_only() and um_module_open_for('), 'is_admin_user() or not exists', 'is_admin_user() or not mtl_inspector_only() and not exists');
      if position('mtl_inspector_only' in v) = 0 then raise exception 'app_module_open has another form: the account of an inspector would not be closed'; end if;
      execute v;
    end if;
  end if;
  if to_regprocedure('rasta_my_accessible_modules()') is not null then
    v := pg_get_functiondef('rasta_my_accessible_modules()'::regprocedure);
    if position('mtl_inspector_only' in v) = 0 then
      if position('where m.is_active' in v) = 0 then raise exception 'rasta_my_accessible_modules has another form'; end if;
      execute replace(v, 'where m.is_active', 'where m.is_active and not mtl_inspector_only()');
    end if;
  end if;
end $$;

-- the shared lists every account may read: people (names, numbers, addresses), companies and the tree of projects
do $$ declare t text; begin
  foreach t in array array['profiles','organizations','programs','portfolios'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop policy if exists mtl_inspector_gate on %I', t);
    execute format('create policy mtl_inspector_gate on %I as restrictive for select to authenticated using (%s not (select mtl_inspector_only()))', t, case when t = 'profiles' then 'id = (select auth.uid()) or' else '' end);
  end loop;
end $$;

-- the light mark (QR code of authenticity) of an approved ITP, a confirmed release note and a Final Book that was handed over
do $$ declare d text; a text := E'  end if;\n  return o;'; begin
  if to_regprocedure('esg_light_now(text,uuid)') is null then return; end if;
  d := pg_get_functiondef('esg_light_now(text,uuid)'::regprocedure);
  if position('mtl_dossier_releases' in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'esg_light_now is not the expected version'; end if;
  execute replace(d, a, $x$  elsif p_table = 'mtl_itps' then
    select jsonb_build_object('title', i.kind || ' ویرایش ' || i.rev || ' · پروندهٔ ' || d.code, 'view', mtl_dossier_sees(d.master_project_id),
        'signed', jsonb_build_array(jsonb_build_object('role', 'مشاور', 'name', mtl_who(i.reviewed_by), 'at', i.reviewed_at), jsonb_build_object('role', 'کارفرما', 'name', mtl_who(i.approved_by), 'at', i.approved_at)),
        'sha256', esg_sha256(concat_ws('|', i.id, i.rev, i.doc_no, i.approved_by, i.approved_at, (select string_agg(concat_ws(':', p.stage, p.item_no, p.title, p.criteria, p.reference, p.m, p.c, p.t), ',' order by p.sort) from mtl_itp_points p where p.itp_id = i.id))))
      into o from mtl_itps i join mtl_dossiers d on d.id = i.dossier_id where i.id = p_id and i.status in ('approved','superseded') and i.approved_at is not null;
  elsif p_table = 'mtl_dossier_releases' then
    select jsonb_build_object('title', 'Release Note ' || r.note_no, 'view', mtl_dossier_sees(d.master_project_id),
        'signed', jsonb_build_array(jsonb_build_object('role', 'بازرس شخص ثالث', 'name', mtl_who(r.issued_by), 'at', r.issued_at), jsonb_build_object('role', 'مشاور', 'name', mtl_who(r.decided_by), 'at', r.decided_at)),
        'sha256', esg_sha256(concat_ws('|', r.id, d.code, r.note_no, r.qty, r.note, r.files, r.issued_by, r.issued_at, r.decided_by, r.decided_at)))
      into o from mtl_dossier_releases r join mtl_dossiers d on d.id = r.dossier_id where r.id = p_id and r.status = 'confirmed';
  elsif p_table = 'mtl_dossiers' then
    select jsonb_build_object('title', 'Final Book ' || d.code || ' ویرایش ' || d.book_rev, 'view', mtl_dossier_sees(d.master_project_id),
        'signed', jsonb_build_array(jsonb_build_object('role', 'کارفرما', 'name', mtl_who(d.book_closed_by), 'at', d.book_closed_at)),
        'sha256', esg_sha256(concat_ws('|', d.id, d.code, d.title, d.serial, d.qty, d.book_rev, d.book_closed_by, d.book_closed_at,
          (select string_agg(concat_ws(':', p.item_no, p.status, p.done_at), ',' order by p.sort) from mtl_itp_points p join mtl_itps i on i.id = p.itp_id where i.dossier_id = d.id and i.status = 'approved'),
          (select string_agg(concat_ws(':', x.title, x.need, x.status, x.files, x.link), ',' order by x.chapter, x.sort) from mtl_dossier_docs x where x.dossier_id = d.id),
          (select string_agg(concat_ws(':', v.req_no, v.result, v.decision, v.report_files), ',' order by v.requested_at) from mtl_inspections v where v.dossier_id = d.id),
          (select string_agg(concat_ws(':', r.note_no, r.qty, r.status), ',' order by r.seq) from mtl_dossier_releases r where r.dossier_id = d.id))))
      into o from mtl_dossiers d where d.id = p_id and d.book_locked;
$x$ || a);
end $$;

-- ═════════════ 14. who may call what
do $$ declare r record; begin
  for r in select p.oid::regprocedure as f, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (array['mtl_side','mtl_need_side','mtl_inspector_of','mtl_dossier_sees','mtl_dossier_note','mtl_log_kept','mtl_dossier_open_row','mtl_files_ok','mtl_who','mtl_itp_rule','mtl_itp_clean','mtl_template_editor',
    'mtl_book_seed','mtl_itp_put_points','mtl_point_blockers','mtl_goods_ncr','mtl_ncr_move','mtl_ncr_guard','mtl_visit_close','mtl_visit_guard','mtl_release_gaps','mtl_dossier_released','mtl_dossier_gate','mtl_dossier_order_guard','mtl_dossier_note_guard','mtl_book_lines','mtl_book_percent','mtl_itp_json','mtl_insp_file','mtl_insp_eng_file','mtl_itp_source','mtl_inspector_only',
    'mtl_itp_templates_list','mtl_itp_template_get','mtl_itp_template_save','mtl_itp_template_step','mtl_dossier_open','mtl_dossier_edit','mtl_dossier_cancel','mtl_itp_save','mtl_itp_step','mtl_itp_approve','mtl_dossier_request','mtl_visit_step','mtl_insp_report','mtl_waiver_request','mtl_waiver_cancel','mtl_waiver_sign','mtl_remark_add','mtl_remark_step',
    'mtl_release_issue','mtl_release_decide','mtl_book_doc','mtl_book_close','mtl_book_reopen','mtl_inspector_save','mtl_inspectors_list','mtl_inspector_people','mtl_dossier_list','mtl_dossier_get','mtl_insp_desk','mtl_dossier_tasks']) loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    -- the policies of the storage and the gate of the modules run with the reader's own rights
    if r.proname in ('mtl_inspector_of','mtl_insp_file','mtl_insp_eng_file','mtl_itp_source','mtl_inspector_only','mtl_side') or r.proname ~ '^mtl_(itp_(templates_list|template_|save|step|approve)|dossier_(open|edit|cancel|request|list|get|tasks)|visit_step|insp_(report|desk)|waiver_|remark_|release_(issue|decide)|book_(doc|close|reopen)|inspector_(save|people)|inspectors_list)' and r.proname <> 'mtl_dossier_open_row' then
      execute format('grant execute on function %s to authenticated', r.f);
    end if;
  end loop;
end $$;
