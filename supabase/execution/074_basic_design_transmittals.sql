-- execution/074: «مدیریت طراحی پایه» — two parties (the design consultant and the employer), an approved document list,
-- transmittals, and two review modes.
--   list         the designer sends the register with its weights, the employer approves it (Rev 0, Rev 1 …); an approved
--                list is locked and its weights (ex_eng_docs.list_weight) are the ones progress and payment use
--   transmittal  the designer issues a package of listed documents; each one is a row of ex_eng_doc_cycles
--   review       the employer confirms receipt (from then the submission earns its credit, dated the issue day) and sets each
--                document's status. ex_settings.bdMode: 'status' (statuses only; the designer may enter them, the employer
--                confirms) or 'comments' (files are required, the employer comments and the designer answers)
-- The contract and each approved statement are posted to the project's budget as a contract of their own (type
-- «basic_design»), apart from the EPC contract. Needs 072 and 073. Idempotent. Rollback: rollback/execution_074_rollback.sql

-- ── the role «مشاور طراح»: its rights are only in this module (ex_bd_can_write), none in the execution module
alter table ex_project_roles drop constraint if exists ex_project_roles_role_check;
alter table ex_project_roles add constraint ex_project_roles_role_check check (role in
  ('contractor', 'supervision', 'consultant', 'employer', 'manager', 'site_head', 'planner', 'claims', 'payment', 'viewer', 'approver', 'designer'));
insert into um_positions (key, title, side, tier, sort, description, sign_level, active, is_system)
  values ('design_consultant', 'مشاور طراح (طراحی پایه)', 'consultant', 'senior', 84, 'تهیه و ارسال مدارک طراحی پایه با ترانسمیتال و ارائهٔ صورت‌وضعیت', 2, true, true) on conflict (key) do nothing;
insert into um_position_module_roles (position_key, module, module_role) values ('design_consultant', 'execution', 'designer') on conflict do nothing;
insert into um_position_access (position_key, module_key, level)
  select 'design_consultant', m.key, case when m.key = 'basicdesign' then 'submit' else 'none' end from rasta_modules m on conflict do nothing;
-- the EPC contractor and the supervision consultant have no part in basic design (a level an admin has set stays)
update um_position_access set level = 'none' where module_key = 'basicdesign' and updated_by is null and level <> 'none'
  and position_key in ('contractor_pm', 'contractor_rep', 'consultant_pm', 'supervision_head', 'site_supervisor', 'senior_supervisor');

create or replace function public.ex_bd_can_write(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(ex_can_configure(p) or ex_has_role(p, array['designer']), false)
$f$;
create or replace function public.ex_bd_can_approve(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(ex_can_configure(p) or ex_has_role(p, array['employer', 'approver']), false)
$f$;
create or replace function public.ex_bd_mode(p uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select case when (select values_json->>'bdMode' from ex_settings where project_id = p) = 'comments' then 'comments' else 'status' end
$f$;

-- ── the approved list
alter table ex_eng_docs add column if not exists list_weight numeric; -- the weight in the approved list; null = not in it
create table if not exists ex_bd_lists (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references master_projects(id) on delete cascade,
  rev int not null, status text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'returned')),
  items jsonb not null default '[]', note text not null default '', reason text not null default '',
  submitted_by uuid, submitted_at timestamptz, decided_by uuid, decided_at timestamptz,
  log jsonb not null default '[]', created_at timestamptz not null default now(),
  unique (project_id, rev)
);
-- ── transmittals; their documents are the cycles that point to them
create table if not exists ex_bd_transmittals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references master_projects(id) on delete cascade,
  no int not null, code text not null, subject text not null default '', note text not null default '',
  mode text not null default 'status' check (mode in ('status', 'comments')),
  status text not null default 'issued' check (status in ('issued', 'received', 'refused', 'withdrawn')),
  issued_on date not null, issued_by uuid default auth.uid(), issued_at timestamptz not null default now(),
  received_on date, received_by uuid, reason text not null default '', log jsonb not null default '[]',
  unique (project_id, no)
);
alter table ex_eng_doc_cycles add column if not exists transmittal_id uuid references ex_bd_transmittals(id) on delete cascade;
alter table ex_eng_doc_cycles add column if not exists received_on date;
alter table ex_eng_doc_cycles add column if not exists proposed_result text check (proposed_result in ('commented', 'rejected', 'approved_as_noted', 'approved'));
alter table ex_eng_doc_cycles add column if not exists proposed_on date;
alter table ex_eng_doc_cycles add column if not exists proposed_by uuid;
alter table ex_eng_doc_cycles add column if not exists file_path text;
alter table ex_eng_doc_cycles add column if not exists file_name text;
create index if not exists ex_eng_doc_cycles_transmittal on ex_eng_doc_cycles (transmittal_id);
-- ── comments on a submission (mode «comments»): the employer's comment and the answers under it
create table if not exists ex_bd_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references master_projects(id) on delete cascade,
  cycle_id uuid not null references ex_eng_doc_cycles(id) on delete cascade,
  parent_id uuid references ex_bd_comments(id) on delete cascade,
  side text not null check (side in ('employer', 'designer')),
  body text not null default '', file_path text, file_name text,
  author uuid default auth.uid(), author_name text not null default '', created_at timestamptz not null default now()
);
create index if not exists ex_bd_comments_cycle on ex_bd_comments (cycle_id, created_at);
create index if not exists ex_bd_comments_project on ex_bd_comments (project_id);

alter table ex_bd_lists enable row level security;
alter table ex_bd_transmittals enable row level security;
alter table ex_bd_comments enable row level security;
do $$ declare t text; begin
  foreach t in array array['ex_bd_lists', 'ex_bd_transmittals', 'ex_bd_comments'] loop
    execute format('drop policy if exists app_module_gate on %I', t);
    execute format('create policy app_module_gate on %I as restrictive for all to authenticated using ((select public.app_module_open(''basicdesign''))) with check ((select public.app_module_open(''basicdesign'')))', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select on %I to authenticated', t);
  end loop;
  -- the register is shared: someone who has only this module (the design consultant) reads it too
  foreach t in array array['ex_eng_docs', 'ex_eng_doc_cycles', 'ex_eng_afd', 'ex_project_roles', 'ex_settings'] loop
    execute format('drop policy if exists app_module_gate on %I', t);
    execute format('create policy app_module_gate on %I as restrictive for all to authenticated using ((select public.app_module_open(''execution'') or public.app_module_open(''basicdesign''))) with check ((select public.app_module_open(''execution'') or public.app_module_open(''basicdesign'')))', t);
  end loop;
end $$;
drop policy if exists ex_bd_lists_read on ex_bd_lists;
create policy ex_bd_lists_read on ex_bd_lists for select to authenticated using (ex_can_view(project_id));
drop policy if exists ex_bd_transmittals_read on ex_bd_transmittals;
create policy ex_bd_transmittals_read on ex_bd_transmittals for select to authenticated using (ex_can_view(project_id));
-- the employer's comments are open to the designer once the document's status is set
drop policy if exists ex_bd_comments_read on ex_bd_comments;
create policy ex_bd_comments_read on ex_bd_comments for select to authenticated using (ex_can_view(project_id)
  and (ex_bd_can_approve(project_id) or exists (select 1 from ex_eng_doc_cycles c where c.id = cycle_id and c.result <> 'pending')));

-- who edits the register: basic design by its designer, detailed engineering as before
drop policy if exists merged_insert on ex_eng_docs;
create policy merged_insert on ex_eng_docs for insert to authenticated with check (case when stream = 'basic' then ex_bd_can_write(project_id) else ex_allows(project_id, 'edit_activities') or ex_can_configure(project_id) end);
drop policy if exists merged_update on ex_eng_docs;
create policy merged_update on ex_eng_docs for update to authenticated using (case when stream = 'basic' then ex_bd_can_write(project_id) else ex_allows(project_id, 'edit_activities') or ex_can_configure(project_id) end)
  with check (case when stream = 'basic' then ex_bd_can_write(project_id) else ex_allows(project_id, 'edit_activities') or ex_can_configure(project_id) end);
drop policy if exists merged_delete on ex_eng_docs;
create policy merged_delete on ex_eng_docs for delete to authenticated using (case when stream = 'basic' then ex_bd_can_write(project_id) else ex_allows(project_id, 'edit_activities') or ex_can_configure(project_id) end);
drop policy if exists ex_eng_afd_insert on ex_eng_afd;
create policy ex_eng_afd_insert on ex_eng_afd for insert to authenticated
  with check (exists (select 1 from ex_eng_docs d where d.id = doc_id and d.stream = 'basic' and (ex_bd_can_write(d.project_id) or ex_bd_can_approve(d.project_id))));
drop policy if exists eng_afd_obj_write on storage.objects;
create policy eng_afd_obj_write on storage.objects for insert to authenticated
  with check (bucket_id = 'eng-afd' and (ex_bd_can_write(ex_afd_path_project(name)) or ex_bd_can_approve(ex_afd_path_project(name))));

-- files of the transmittals and the comments: <project>/<…>; never changed or removed
insert into storage.buckets (id, name, public, file_size_limit) values ('bd-files', 'bd-files', false, 104857600) on conflict (id) do nothing;
drop policy if exists bd_files_read on storage.objects;
create policy bd_files_read on storage.objects for select to authenticated using (bucket_id = 'bd-files' and ex_can_view(ex_afd_path_project(name)));
drop policy if exists bd_files_write on storage.objects;
create policy bd_files_write on storage.objects for insert to authenticated
  with check (bucket_id = 'bd-files' and (ex_bd_can_write(ex_afd_path_project(name)) or ex_bd_can_approve(ex_afd_path_project(name))));
create or replace function public.ex_bd_file_ok(p_project uuid, p_path text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select ex_afd_path_project(p_path) = p_project and exists (select 1 from storage.objects where bucket_id = 'bd-files' and name = p_path)
$f$;

-- ── guards: the functions below set ex_bd.flow for their own transaction; nothing else moves a list or a submission
create or replace function public.ex_bd_list_status(p uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select case when status in ('draft', 'returned') then 'open' else status end from ex_bd_lists where project_id = p order by rev desc limit 1), 'open')
$f$;
create or replace function public.ex_bd_lock_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare p uuid := case when tg_op = 'DELETE' then old.project_id else new.project_id end; hit boolean; st text;
begin
  if auth.uid() is null or coalesce(current_setting('ex_bd.flow', true), '') = 'on'
     or not (case tg_op when 'INSERT' then new.stream = 'basic' when 'DELETE' then old.stream = 'basic' else old.stream = 'basic' or new.stream = 'basic' end)
     or not exists (select 1 from master_projects where id = p) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  hit := case tg_op when 'UPDATE' then (new.weight, new.stream, new.project_id, new.doc_no, new.title, new.discipline, new.status = 'superseded')
      is distinct from (old.weight, old.stream, old.project_id, old.doc_no, old.title, old.discipline, old.status = 'superseded') else true end;
  st := ex_bd_list_status(p);
  if hit and st <> 'open' then
    raise exception '%', case st when 'submitted' then 'فهرست مدارک در انتظار تأیید کارفرماست و تغییر نمی‌کند.' else 'فهرست مدارک تأیید و قفل شده است؛ برای تغییر مدارک یا وزن‌ها، بازنگری تازهٔ فهرست را شروع کنید.' end;
  end if;
  if tg_op = 'DELETE' then
    if old.list_weight is not null then raise exception 'مدرک % در فهرست تأییدشده است؛ به‌جای حذف، آن را «منسوخ» کنید تا در بازنگری تازه کنار گذاشته شود.', old.doc_no; end if;
    return old;
  end if;
  new.list_weight := case when tg_op = 'UPDATE' then old.list_weight end;
  if new.status in ('issued', 'pending_approval', 'approved', 'restricted') and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    raise exception 'وضعیت مدارک طراحی پایه فقط با ترانسمیتال و بررسی کارفرما تغییر می‌کند.';
  end if;
  return new;
end $f$;
drop trigger if exists ex_bd_lock_guard on ex_eng_docs;
create trigger ex_bd_lock_guard before insert or update or delete on ex_eng_docs for each row execute function ex_bd_lock_guard();
create or replace function public.ex_bd_cycle_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is not null and coalesce(current_setting('ex_bd.flow', true), '') <> 'on' and exists (select 1 from ex_eng_docs where id = new.doc_id and stream = 'basic') then
    raise exception 'ارسال و بررسی مدارک طراحی پایه فقط در بخش «ترانسمیتال» انجام می‌شود.';
  end if;
  return new;
end $f$;
drop trigger if exists ex_bd_cycle_guard on ex_eng_doc_cycles;
create trigger ex_bd_cycle_guard before insert or update on ex_eng_doc_cycles for each row execute function ex_bd_cycle_guard();
create or replace function public.ex_bd_begin(p_project uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null or not app_module_open('basicdesign') then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ex_bd:' || p_project, 0)); -- one step at a time per project
  perform set_config('ex_bd.flow', 'on', true);
end $f$;
create or replace function public.ex_bd_log(p_act text, p_note text) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_array(jsonb_build_object('at', now(), 'by', auth.uid(), 'name', coalesce((select nullif(full_name, '') from profiles where id = auth.uid()), ''), 'act', p_act, 'note', coalesce(btrim(p_note), '')))
$f$;

-- ── the document list: submit · withdraw · approve · return · revise (open the next revision) · cancel (an unchanged revision)
create or replace function public.ex_bd_list_items(p uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('doc_id', id, 'doc_no', doc_no, 'title', title, 'discipline', discipline, 'weight', weight) order by doc_no collate "C", id), '[]')
    from ex_eng_docs where project_id = p and stream = 'basic' and status <> 'superseded'
$f$;
create or replace function public.ex_bd_list_act(p_project uuid, p_act text, p_note text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare l ex_bd_lists; prev ex_bd_lists; it jsonb;
begin
  perform ex_bd_begin(p_project);
  if not (case when p_act in ('approve', 'return') then ex_bd_can_approve(p_project) else ex_bd_can_write(p_project) end) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into l from ex_bd_lists where project_id = p_project order by rev desc limit 1;
  if p_act = 'submit' and (l.id is null or l.status in ('draft', 'returned')) then
    it := ex_bd_list_items(p_project);
    if not exists (select 1 from jsonb_array_elements(it) x where (x->>'weight')::numeric > 0) then raise exception 'فهرست مدارک وزن‌داری ندارد؛ ابتدا مدارک را با وزن وارد کنید.'; end if;
    if l.id is null then insert into ex_bd_lists (project_id, rev) values (p_project, 0) returning * into l; end if;
    update ex_bd_lists set status = 'submitted', items = it, note = coalesce(btrim(p_note), ''), reason = '', submitted_by = auth.uid(), submitted_at = now(), decided_by = null, decided_at = null, log = log || ex_bd_log('submit', p_note) where id = l.id;
  elsif p_act = 'withdraw' and l.status = 'submitted' then
    update ex_bd_lists set status = 'draft', submitted_by = null, submitted_at = null, log = log || ex_bd_log('withdraw', p_note) where id = l.id;
  elsif p_act = 'approve' and l.status = 'submitted' then
    if l.submitted_by = auth.uid() and not is_admin_user() then raise exception 'فرستندهٔ فهرست نمی‌تواند خودش آن را تأیید کند.'; end if;
    if l.items is distinct from ex_bd_list_items(p_project) then raise exception 'فهرست پس از ارسال تغییر کرده است؛ آن را برگردانید تا دوباره ارسال شود.'; end if;
    update ex_eng_docs set list_weight = case when status <> 'superseded' then weight end where project_id = p_project and stream = 'basic' and list_weight is distinct from case when status <> 'superseded' then weight end;
    update ex_bd_lists set status = 'approved', decided_by = auth.uid(), decided_at = now(), log = log || ex_bd_log('approve', p_note) where id = l.id;
  elsif p_act = 'return' and l.status = 'submitted' then
    if coalesce(btrim(p_note), '') = '' then raise exception 'دلیل برگشت را بنویسید.'; end if;
    update ex_bd_lists set status = 'returned', reason = btrim(p_note), decided_by = auth.uid(), decided_at = now(), log = log || ex_bd_log('return', p_note) where id = l.id;
  elsif p_act = 'revise' and l.status = 'approved' then
    insert into ex_bd_lists (project_id, rev, note, log) values (p_project, l.rev + 1, coalesce(btrim(p_note), ''), ex_bd_log('revise', p_note));
  elsif p_act = 'cancel' and l.status in ('draft', 'returned') and l.rev > 0 then
    select * into prev from ex_bd_lists where project_id = p_project and status = 'approved' order by rev desc limit 1;
    if prev.items is distinct from ex_bd_list_items(p_project) then raise exception 'فهرست نسبت به نسخهٔ تأییدشده تغییر کرده است؛ یا تغییرها را برگردانید یا بازنگری را برای تأیید ارسال کنید.'; end if;
    delete from ex_bd_lists where id = l.id;
  else raise exception 'این کار در وضعیت فعلی فهرست ممکن نیست؛ صفحه را تازه کنید.';
  end if;
end $f$;

-- ── issue a transmittal: p_items = [{doc_id, rev, purpose, file_path, file_name}]
create or replace function public.ex_bd_transmittal_issue(p_project uuid, p_subject text, p_note text, p_date date, p_items jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare x record; d ex_eng_docs; v_last ex_eng_doc_cycles; v uuid; v_no int; v_mode text; today date := (now() at time zone 'Asia/Tehran')::date; pfx text; v_date date := coalesce(p_date, today);
begin
  perform ex_bd_begin(p_project);
  if not ex_bd_can_write(p_project) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if coalesce(jsonb_typeof(p_items), '') <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'دست‌کم یک مدرک را انتخاب کنید.'; end if;
  if v_date > today then raise exception 'تاریخ صدور نمی‌تواند پس از امروز باشد.'; end if;
  v_mode := ex_bd_mode(p_project);
  select coalesce(max(no), 0) + 1 into v_no from ex_bd_transmittals where project_id = p_project;
  select upper(coalesce(nullif(btrim(project_code), ''), 'PRJ')) into pfx from master_projects where id = p_project;
  insert into ex_bd_transmittals (project_id, no, code, subject, note, mode, issued_on, log)
    values (p_project, v_no, pfx || '-BD-TR-' || lpad(v_no::text, 4, '0'), coalesce(btrim(p_subject), ''), coalesce(btrim(p_note), ''), v_mode, v_date, ex_bd_log('issue', '')) returning id into v;
  for x in select * from jsonb_to_recordset(p_items) i(doc_id uuid, rev text, purpose text, file_path text, file_name text) loop
    select * into d from ex_eng_docs where id = x.doc_id and project_id = p_project and stream = 'basic';
    if d.id is null then raise exception 'یکی از مدارک در فهرست طراحی پایهٔ این پروژه نیست.'; end if;
    if d.list_weight is null or d.status = 'superseded' then raise exception 'مدرک % در فهرست تأییدشدهٔ کارفرما نیست.', d.doc_no; end if;
    if coalesce(btrim(x.rev), '') = '' then raise exception 'ویرایش (Rev) مدرک % را وارد کنید.', d.doc_no; end if;
    if x.purpose is null or x.purpose not in ('IFI', 'IFR', 'IFA', 'IFC') then raise exception 'هدف صدور مدرک % درست نیست.', d.doc_no; end if;
    select * into v_last from ex_eng_doc_cycles where doc_id = d.id and result <> 'withdrawn' order by seq desc limit 1;
    if v_last.result = 'pending' then raise exception 'مدرک % هنوز نزد کارفرما و منتظر نتیجهٔ ارسال قبلی است.', d.doc_no; end if;
    if v_last.result = 'approved' then raise exception 'مدرک % تأیید نهایی شده است.', d.doc_no; end if;
    if v_last.result_on > v_date then raise exception 'تاریخ صدور پیش از تاریخ پاسخ قبلی مدرک % است.', d.doc_no; end if;
    if x.file_path is not null and not ex_bd_file_ok(p_project, x.file_path) then raise exception 'فایل مدرک % بارگذاری نشده است.', d.doc_no; end if;
    if v_mode = 'comments' and x.file_path is null then raise exception 'در گردش با کامنت، فایل مدرک % لازم است.', d.doc_no; end if;
    insert into ex_eng_doc_cycles (project_id, doc_id, seq, rev, purpose, submitted_on, submitted_by, transmittal_id, file_path, file_name)
      values (p_project, d.id, (select coalesce(max(seq), 0) + 1 from ex_eng_doc_cycles where doc_id = d.id), left(btrim(x.rev), 10), x.purpose, v_date, auth.uid(), v, x.file_path, x.file_name);
  end loop;
  return v;
end $f$;

-- ── receive / refuse (employer) · withdraw (designer, before receipt)
create or replace function public.ex_bd_transmittal_act(p_id uuid, p_act text, p_note text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare t ex_bd_transmittals; today date := (now() at time zone 'Asia/Tehran')::date;
begin
  select * into t from ex_bd_transmittals where id = p_id;
  if t.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(t.project_id);
  select * into t from ex_bd_transmittals where id = p_id;
  if not (case when p_act = 'withdraw' then ex_bd_can_write(t.project_id) else ex_bd_can_approve(t.project_id) end) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if t.status <> 'issued' then raise exception 'این ترانسمیتال دیگر در انتظار دریافت نیست؛ صفحه را تازه کنید.'; end if;
  if p_act in ('receive', 'refuse') and t.issued_by = auth.uid() and not is_admin_user() then raise exception 'فرستندهٔ ترانسمیتال نمی‌تواند خودش آن را دریافت یا رد کند.'; end if;
  if p_act = 'receive' then
    update ex_bd_transmittals set status = 'received', received_on = today, received_by = auth.uid(), log = log || ex_bd_log('receive', p_note) where id = p_id;
    update ex_eng_doc_cycles set received_on = today where transmittal_id = p_id and result = 'pending';
  elsif p_act in ('refuse', 'withdraw') then
    if p_act = 'refuse' and coalesce(btrim(p_note), '') = '' then raise exception 'دلیل نپذیرفتن را بنویسید.'; end if;
    update ex_bd_transmittals set status = case p_act when 'refuse' then 'refused' else 'withdrawn' end, reason = coalesce(btrim(p_note), ''), log = log || ex_bd_log(p_act, p_note) where id = p_id;
    update ex_eng_doc_cycles set result = 'withdrawn', result_on = submitted_on, result_by = auth.uid() where transmittal_id = p_id and result = 'pending';
  else raise exception 'bad_act';
  end if;
end $f$;

-- ── statuses of a transmittal's documents: p_items = [{cycle_id, result, on}]; p_final = the employer's confirmation
create or replace function public.ex_bd_review(p_id uuid, p_items jsonb, p_final boolean) returns int language plpgsql security definer set search_path to 'public' as $f$
declare t ex_bd_transmittals; x record; c ex_eng_doc_cycles; today date := (now() at time zone 'Asia/Tehran')::date; n int := 0; v_no text; v_on date; appr boolean;
begin
  select * into t from ex_bd_transmittals where id = p_id;
  if t.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(t.project_id);
  select * into t from ex_bd_transmittals where id = p_id;
  appr := ex_bd_can_approve(t.project_id);
  if not (appr or (not p_final and t.mode = 'status' and ex_bd_can_write(t.project_id))) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_final and t.issued_by = auth.uid() and not is_admin_user() then raise exception 'فرستندهٔ ترانسمیتال نمی‌تواند خودش وضعیت مدارک آن را تأیید کند.'; end if;
  if t.status not in ('issued', 'received') then raise exception 'این ترانسمیتال پس گرفته یا پذیرفته نشده است.'; end if;
  if p_final and t.status = 'issued' then
    update ex_bd_transmittals set status = 'received', received_on = today, received_by = auth.uid(), log = log || ex_bd_log('receive', '') where id = p_id;
    update ex_eng_doc_cycles set received_on = today where transmittal_id = p_id and result = 'pending';
  end if;
  for x in select * from jsonb_to_recordset(p_items) i(cycle_id uuid, result text, "on" date) loop
    select * into c from ex_eng_doc_cycles where id = x.cycle_id and transmittal_id = p_id;
    select doc_no into v_no from ex_eng_docs where id = c.doc_id;
    if c.id is null then raise exception 'not_found'; end if;
    if c.result <> 'pending' then raise exception 'وضعیت مدرک % پیش‌تر ثبت شده است.', v_no; end if;
    if x.result is null and not p_final then -- an entered status is taken back
      update ex_eng_doc_cycles set proposed_result = null, proposed_on = null, proposed_by = null where id = c.id; n := n + 1; continue;
    end if;
    if x.result is null or x.result not in ('commented', 'rejected', 'approved_as_noted', 'approved') then raise exception 'وضعیت مدرک % را انتخاب کنید.', v_no; end if;
    v_on := coalesce(x."on", today);
    if v_on < c.submitted_on or v_on > today then raise exception 'تاریخ پاسخ مدرک % باید بین تاریخ صدور و امروز باشد.', v_no; end if;
    if p_final then
      if t.mode = 'comments' and x.result <> 'approved' and not exists (select 1 from ex_bd_comments where cycle_id = c.id and parent_id is null) then raise exception 'برای مدرک % با این وضعیت، دست‌کم یک کامنت لازم است.', v_no; end if;
      update ex_eng_doc_cycles set result = x.result, result_on = v_on, result_by = auth.uid() where id = c.id;
    else
      update ex_eng_doc_cycles set proposed_result = x.result, proposed_on = v_on, proposed_by = auth.uid() where id = c.id;
    end if;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'وضعیت هیچ مدرکی انتخاب نشده است.'; end if;
  update ex_bd_transmittals set log = log || ex_bd_log(case when p_final then 'review' else 'propose' end, n::text) where id = p_id;
  return n;
end $f$;
-- the employer takes back the last status (wrong entry), while nothing has been built on it
create or replace function public.ex_bd_review_undo(p_cycle uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare c ex_eng_doc_cycles;
begin
  select * into c from ex_eng_doc_cycles where id = p_cycle and transmittal_id is not null;
  if c.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(c.project_id);
  select * into c from ex_eng_doc_cycles where id = p_cycle;
  if not ex_bd_can_approve(c.project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if c.result in ('pending', 'withdrawn') or exists (select 1 from ex_eng_doc_cycles where doc_id = c.doc_id and seq > c.seq and result <> 'withdrawn') then raise exception 'فقط وضعیت آخرین ارسال مدرک برداشته می‌شود.'; end if;
  if exists (select 1 from ex_eng_afd where doc_id = c.doc_id and voided_at is null) then raise exception 'نسخهٔ AFD این مدرک بارگذاری شده است؛ وضعیت آن برداشته نمی‌شود.'; end if;
  update ex_eng_doc_cycles set result = 'pending', result_on = null, result_by = null where id = p_cycle;
  update ex_bd_transmittals set log = log || ex_bd_log('undo', (select doc_no from ex_eng_docs where id = c.doc_id)) where id = c.transmittal_id;
end $f$;

-- ── comments
create or replace function public.ex_bd_comment_add(p_cycle uuid, p_body text, p_parent uuid default null, p_file_path text default null, p_file_name text default null) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare c ex_eng_doc_cycles; t ex_bd_transmittals; v uuid; appr boolean; v_side text;
begin
  select * into c from ex_eng_doc_cycles where id = p_cycle;
  select * into t from ex_bd_transmittals where id = c.transmittal_id;
  if t.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(c.project_id);
  appr := ex_bd_can_approve(c.project_id);
  if coalesce(btrim(p_body), '') = '' and p_file_path is null then raise exception 'متن کامنت را بنویسید یا فایلی پیوست کنید.'; end if;
  if p_file_path is not null and not ex_bd_file_ok(c.project_id, p_file_path) then raise exception 'فایل کامنت بارگذاری نشده است.'; end if;
  if p_parent is null then
    if not appr then raise exception 'not_allowed' using errcode = '42501'; end if;
    if t.mode <> 'comments' then raise exception 'این ترانسمیتال در حالت «فقط ثبت وضعیت» صادر شده است.'; end if;
    if c.result <> 'pending' then raise exception 'وضعیت این مدرک ثبت شده است؛ کامنت تازه در ارسال بعدی ثبت می‌شود.'; end if;
    v_side := 'employer';
  else
    if not exists (select 1 from ex_bd_comments where id = p_parent and cycle_id = p_cycle and parent_id is null) then raise exception 'not_found'; end if;
    if c.result = 'pending' then raise exception 'پس از ثبت وضعیت مدرک می‌توان به کامنت پاسخ داد.'; end if;
    v_side := case when ex_has_role(c.project_id, array['designer']) then 'designer' when appr then 'employer' end;
    if v_side is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  end if;
  insert into ex_bd_comments (project_id, cycle_id, parent_id, side, body, file_path, file_name, author_name)
    values (c.project_id, p_cycle, p_parent, v_side, coalesce(btrim(p_body), ''), p_file_path, p_file_name, coalesce((select nullif(full_name, '') from profiles where id = auth.uid()), '')) returning id into v;
  return v;
end $f$;
create or replace function public.ex_bd_comment_del(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare k ex_bd_comments;
begin
  select * into k from ex_bd_comments where id = p_id;
  if k.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(k.project_id);
  if k.author is distinct from auth.uid() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not exists (select 1 from ex_eng_doc_cycles where id = k.cycle_id and result = 'pending') then raise exception 'پس از ثبت وضعیت مدرک، کامنت حذف نمی‌شود.'; end if;
  delete from ex_bd_comments where id = p_id;
end $f$;

-- ── the percent a document has earned: only from received submissions (a listed twin of engDocsOf + creditAt)
create or replace function public.ex_bd_credit(d ex_eng_docs, p_day date, c jsonb, out step text, out pct numeric) language plpgsql stable security definer set search_path to 'public' as $f$
declare x record; subs int := 0; ans boolean; s text;
begin
  step := 'none'; pct := 0;
  for x in select * from ex_eng_doc_cycles where doc_id = d.id order by seq loop
    if x.result = 'withdrawn' or x.submitted_on > p_day or (x.transmittal_id is not null and x.received_on is null) then continue; end if;
    ans := x.result_on is not null and x.result_on <= p_day;
    if not (ans and x.result = 'rejected') then
      subs := subs + 1; s := case when subs = 1 then 'first' else 'later' end;
      if (c->>s)::numeric > pct then step := s; pct := (c->>s)::numeric; end if;
    end if;
    if ans and x.result in ('approved_as_noted', 'approved') then
      s := case when x.result = 'approved' then 'approved' else 'noted' end;
      if (c->>s)::numeric >= pct then step := s; pct := (c->>s)::numeric; end if;
    end if;
  end loop;
  -- the final approval is paid only with the AFD copy in the register
  if step = 'approved' and not exists (select 1 from ex_eng_afd a where a.doc_id = d.id and a.voided_at is null and (a.uploaded_at at time zone 'Asia/Tehran')::date <= p_day) then
    step := 'no_afd'; pct := (c->>'noted')::numeric;
  end if;
end $f$;

-- a statement: the documents and weights of the approved list; a document the list has dropped gives back what it was paid
create or replace function public.ex_bd_compute(p_project uuid, p_cutoff date) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare c ex_bd_contracts; prev ex_bd_statements; lines jsonb; cum numeric; this numeric; adv numeric; ret numeric; ins numeric; tax numeric; vat numeric; adv_left numeric; n int;
begin
  select * into c from ex_bd_contracts where project_id = p_project;
  if c.project_id is null or c.amount <= 0 then raise exception 'ابتدا مبلغ قرارداد را در بخش «قرارداد» وارد کنید.'; end if;
  select * into prev from ex_bd_statements where project_id = p_project and status = 'approved' order by cutoff desc, no desc limit 1;
  with w as (
    select d as doc, d.id, sum(d.list_weight) over () tw, sum(d.list_weight) over (order by d.doc_no collate "C", d.id) cw, row_number() over (order by d.doc_no collate "C", d.id) pos
      from ex_eng_docs d where d.project_id = p_project and d.stream = 'basic' and d.list_weight > 0
  ), a as (
    -- cumulative rounding: the documents' amounts add up to the contract amount to the rial
    select w.*, round(c.amount * cw / tw) - round(c.amount * (cw - (doc).list_weight) / tw) amount, cr.step, cr.pct from w, lateral ex_bd_credit(w.doc, p_cutoff, c.credits) cr
  )
  select jsonb_agg(jsonb_build_object('doc_id', a.id, 'pos', a.pos, 'doc_no', (a.doc).doc_no, 'title', (a.doc).title, 'discipline', (a.doc).discipline, 'rev', (a.doc).rev,
           'weight', (a.doc).list_weight, 'share', round((a.doc).list_weight / a.tw * 100, 6), 'amount', a.amount, 'step', a.step, 'pct', a.pct,
           'cum_amount', round(a.amount * a.pct / 100), 'prev_amount', coalesce(l.cum_amount, 0)) order by a.pos),
         sum(round(a.amount * a.pct / 100)), count(*)
    into lines, cum, n from a left join ex_bd_statement_lines l on l.statement_id = prev.id and l.doc_id = a.id;
  if lines is null then raise exception 'فهرست تأییدشدهٔ مدارک وجود ندارد؛ ابتدا فهرست مدارک و وزن‌ها باید به تأیید کارفرما برسد.'; end if;
  lines := lines || coalesce((select jsonb_agg(jsonb_build_object('doc_id', l.doc_id, 'pos', n + l.pos, 'doc_no', l.doc_no, 'title', l.title, 'discipline', l.discipline, 'rev', l.rev, 'weight', 0, 'share', 0, 'amount', 0,
      'step', 'removed', 'pct', 0, 'cum_amount', 0, 'prev_amount', l.cum_amount) order by l.pos)
    from ex_bd_statement_lines l where l.statement_id = prev.id and l.cum_amount <> 0 and not exists (select 1 from ex_eng_docs d where d.id = l.doc_id and d.list_weight > 0)), '[]');
  this := cum - coalesce(prev.cum_amount, 0);
  select c.advance_amount - coalesce(sum((totals->>'advance')::numeric), 0) into adv_left from ex_bd_statements where project_id = p_project and status = 'approved';
  adv := round(least(greatest(this, 0) * c.adv_pct / 100, greatest(adv_left, 0)));
  ret := round(this * c.ret_pct / 100); ins := round(this * c.ins_pct / 100); tax := round(this * c.tax_pct / 100); vat := round(this * c.vat_pct / 100);
  return jsonb_build_object('cutoff', p_cutoff, 'prev_cutoff', prev.cutoff, 'prev_no', prev.no, 'contract', to_jsonb(c) - 'updated_by' - 'updated_at' - 'note' - 'fin_contract_id', 'lines', lines,
    'totals', jsonb_build_object('cum', cum, 'prev', coalesce(prev.cum_amount, 0), 'this', this, 'advance', adv, 'retention', ret, 'insurance', ins, 'tax', tax, 'vat', vat, 'payable', this - adv - ret - ins - tax + vat));
end $f$;

-- ── the project's budget: the contract and each approved statement in the finance module, apart from the EPC contract
insert into fin_config_items (kind, key, label, sort) select 'contract_type', 'basic_design', 'طراحی پایه (Basic Design)', 5
  where not exists (select 1 from fin_config_items where kind = 'contract_type' and key = 'basic_design');
alter table ex_bd_contracts add column if not exists fin_contract_id uuid references fin_contracts(id) on delete set null;
alter table ex_bd_statements add column if not exists fin_certificate_id uuid references fin_payment_certificates(id) on delete set null;
create or replace function public.ex_bd_fin_sync(p_project uuid) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare c ex_bd_contracts; v uuid; adv numeric;
begin
  select * into c from ex_bd_contracts where project_id = p_project;
  if c.project_id is null or c.amount <= 0 then return null; end if;
  adv := round(least(c.advance_amount / c.amount * 100, 100), 4);
  if c.fin_contract_id is null then
    insert into fin_contracts (master_project_id, contract_number, title, contract_role, contract_type, contract_value, advance_payment_percent, retention_percent, start_date, planned_completion_date, status, status_note)
      values (p_project, c.contract_no, coalesce(nullif(c.title, ''), 'قرارداد خدمات طراحی پایه'), 'other', 'basic_design', c.amount, adv, c.ret_pct, c.start_on, c.end_on, 'active',
        'از ماژول «مدیریت طراحی پایه»؛ جدا از قرارداد EPC') returning id into v;
    update ex_bd_contracts set fin_contract_id = v where project_id = p_project;
    return v;
  end if;
  update fin_contracts set contract_number = c.contract_no, title = coalesce(nullif(c.title, ''), 'قرارداد خدمات طراحی پایه'), contract_value = c.amount, advance_payment_percent = adv, retention_percent = c.ret_pct,
    start_date = c.start_on, planned_completion_date = c.end_on where id = c.fin_contract_id;
  return c.fin_contract_id;
end $f$;
create or replace function public.ex_bd_contract_fin() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if tg_op = 'INSERT' or (new.contract_no, new.title, new.amount, new.advance_amount, new.ret_pct, new.start_on, new.end_on) is distinct from (old.contract_no, old.title, old.amount, old.advance_amount, old.ret_pct, old.start_on, old.end_on) then
    perform ex_bd_fin_sync(new.project_id);
  end if;
  return null;
end $f$;
drop trigger if exists ex_bd_contract_fin on ex_bd_contracts;
create trigger ex_bd_contract_fin after insert or update on ex_bd_contracts for each row execute function ex_bd_contract_fin();
-- an approved statement = a certified payment certificate; the payable amount finance computes is the statement's
create or replace function public.ex_bd_fin_post(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare s ex_bd_statements; k uuid; v uuid; t jsonb;
begin
  select * into s from ex_bd_statements where id = p_id;
  if s.status is distinct from 'approved' or s.fin_certificate_id is not null then return; end if;
  k := ex_bd_fin_sync(s.project_id); t := s.totals;
  insert into fin_payment_certificates (contract_id, certificate_number, certificate_date, gross_amount, adjustments, retention_amount, advance_recovery_amount, tax_deduction, insurance_deduction,
      certified_amount, certified_by, certified_date, approved_by, approved_date, status, submitted_date, certificate_type, notes, created_by)
    values (k, 'BD-' || lpad(s.no::text, 2, '0'), s.cutoff, s.this_amount, (t->>'vat')::numeric, (t->>'retention')::numeric, (t->>'advance')::numeric, (t->>'tax')::numeric, (t->>'insurance')::numeric,
      s.this_amount - (t->>'retention')::numeric, s.approved_by, (s.approved_at at time zone 'Asia/Tehran')::date, s.approved_by, (s.approved_at at time zone 'Asia/Tehran')::date, 'certified',
      (s.submitted_at at time zone 'Asia/Tehran')::date, 'work', 'صورت‌وضعیت شمارهٔ ' || s.no || ' مشاور طراحی پایه (تأیید در ماژول «مدیریت طراحی پایه»)؛ ستون تعدیل، مالیات بر ارزش افزوده است.', s.approved_by) returning id into v;
  update ex_bd_statements set fin_certificate_id = v where id = p_id;
end $f$;
create or replace function public.ex_bd_statement_fin() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin perform ex_bd_fin_post(new.id); return null; end $f$;
drop trigger if exists ex_bd_statement_fin on ex_bd_statements;
create trigger ex_bd_statement_fin after update of status on ex_bd_statements for each row when (new.status = 'approved' and old.status is distinct from 'approved') execute function ex_bd_statement_fin();
do $$ declare r record; begin
  for r in select project_id from ex_bd_contracts where fin_contract_id is null loop perform ex_bd_fin_sync(r.project_id); end loop;
  for r in select id from ex_bd_statements where status = 'approved' and fin_certificate_id is null order by no loop perform ex_bd_fin_post(r.id); end loop;
end $$;

-- the stage percents for everyone who sees the project's progress (radar, lifecycle, finance), who may not open the contract
create or replace function public.ex_bd_rules() returns table (project_id uuid, credits jsonb) language sql stable security definer set search_path to 'public' as $f$
  select c.project_id, c.credits from ex_bd_contracts c where ex_can_view(c.project_id)
$f$;

do $$ declare f text; begin
  foreach f in array array['ex_bd_can_write(uuid)', 'ex_bd_can_approve(uuid)', 'ex_bd_mode(uuid)', 'ex_bd_list_act(uuid,text,text)', 'ex_bd_transmittal_issue(uuid,text,text,date,jsonb)', 'ex_bd_transmittal_act(uuid,text,text)',
      'ex_bd_review(uuid,jsonb,boolean)', 'ex_bd_review_undo(uuid)', 'ex_bd_comment_add(uuid,text,uuid,text,text)', 'ex_bd_comment_del(uuid)', 'ex_bd_rules()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['ex_bd_file_ok(uuid,text)', 'ex_bd_list_status(uuid)', 'ex_bd_begin(uuid)', 'ex_bd_log(text,text)', 'ex_bd_list_items(uuid)', 'ex_bd_credit(ex_eng_docs,date,jsonb)', 'ex_bd_compute(uuid,date)', 'ex_bd_fin_sync(uuid)', 'ex_bd_fin_post(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- ── the bell: detailed engineering per document as before; basic design by step, for the side whose turn it is
create or replace function public.my_engineering_notifications() returns jsonb language plpgsql stable set search_path to 'public' as $f$
declare v jsonb := '[]'::jsonb; r record; u uuid := auth.uid(); bd uuid[];
begin
  if u is null then return v; end if;
  for r in select d.id, d.doc_no, d.title, d.status, d.planned_prepared, d.critical from ex_eng_docs d
    where d.stream <> 'basic' and d.status in ('required', 'in_preparation', 'restricted') and d.weight > 0
      and (d.status <> 'required' or (d.planned_prepared is not null and d.planned_prepared <= current_date + 7))
      and (ex_allows(d.project_id, 'edit_activities') or ex_can_configure(d.project_id)) order by d.planned_prepared nulls last limit 25 loop
    v := v || jsonb_build_object('id', 'en-pr-' || r.id, 'source', 'engineering', 'module', 'engineering',
      'severity', case when r.status <> 'required' or r.planned_prepared < current_date then 'warn' else 'action' end,
      'title', r.doc_no || ' — ' || r.title,
      'body', case when r.status = 'restricted' then 'تأیید با ملاحظات؛ ویرایش نهایی را برای تأیید ارسال کنید'
                   when r.status = 'in_preparation' then 'برگشت از مشاور یا در حال تهیه؛ ارسال برای مشاور'
                   when r.planned_prepared < current_date then (current_date - r.planned_prepared) || ' روز از موعد ارسال گذشته'
                   else 'موعد ارسال تا ' || (r.planned_prepared - current_date) || ' روز دیگر' end || case when r.critical then ' (بحرانی)' else '' end,
      'at', now());
  end loop;
  for r in select d.id, d.doc_no, d.title, d.planned_approved, c.submitted_on, c.purpose from ex_eng_docs d join ex_eng_doc_cycles c on c.doc_id = d.id and c.result = 'pending'
    where d.stream <> 'basic' and ex_has_role(d.project_id, array['supervision', 'consultant']) order by c.submitted_on limit 25 loop
    v := v || jsonb_build_object('id', 'en-rv-' || r.id, 'source', 'engineering', 'module', 'engineering',
      'severity', case when r.submitted_on < current_date - 7 or (r.planned_approved is not null and r.planned_approved < current_date) then 'warn' else 'action' end,
      'title', r.doc_no || ' — ' || r.title, 'body', 'ارسال‌شده برای ' || r.purpose || '؛ منتظر نتیجهٔ بررسی مشاور', 'at', r.submitted_on);
  end loop;
  if not app_module_open('basicdesign') then return v; end if;
  -- the document list
  for r in select l.id, l.rev, l.status, l.reason, coalesce(l.decided_at, l.submitted_at, l.created_at) at, coalesce(p.short_name, p.official_name, '') pname from ex_bd_lists l left join master_projects p on p.id = l.project_id
    where (l.status = 'submitted' and ex_bd_can_approve(l.project_id)) or (l.status = 'returned' and ex_bd_can_write(l.project_id)) limit 25 loop
    v := v || jsonb_build_object('id', 'bd-ls-' || r.id || '-' || r.status, 'source', 'engineering', 'module', 'basicdesign', 'severity', case when r.status = 'returned' then 'warn' else 'action' end,
      'title', 'فهرست مدارک طراحی پایه Rev ' || r.rev || ' — ' || r.pname, 'body', case when r.status = 'returned' then 'برگشت از کارفرما: ' || r.reason else 'منتظر تأیید شماست' end, 'at', r.at);
  end loop;
  -- transmittals: to receive, to review (employer); refused in the last two weeks (designer)
  for r in select t.id, t.code, t.status, t.reason, t.issued_on, t.issued_at, coalesce(p.short_name, p.official_name, '') pname, (select count(*) from ex_eng_doc_cycles c where c.transmittal_id = t.id and c.result = 'pending') open
      from ex_bd_transmittals t left join master_projects p on p.id = t.project_id
    where (t.status in ('issued', 'received') and ex_bd_can_approve(t.project_id) and exists (select 1 from ex_eng_doc_cycles c where c.transmittal_id = t.id and c.result = 'pending'))
       or (t.status = 'refused' and t.issued_at > now() - interval '14 days' and ex_bd_can_write(t.project_id)) order by t.issued_on limit 25 loop
    v := v || jsonb_build_object('id', 'bd-tr-' || r.id || '-' || r.status, 'source', 'engineering', 'module', 'basicdesign', 'severity', case when r.status = 'refused' or r.issued_on < current_date - 7 then 'warn' else 'action' end,
      'title', 'ترانسمیتال ' || r.code || ' — ' || r.pname,
      'body', case r.status when 'refused' then 'کارفرما نپذیرفت: ' || r.reason when 'issued' then 'منتظر تأیید دریافت شماست' else translate(r.open::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹') || ' مدرک منتظر تعیین وضعیت شماست' end, 'at', r.issued_at);
  end loop;
  -- documents that are the designer's turn
  for r in select d.project_id, coalesce(p.short_name, p.official_name, '') pname, count(*) filter (where d.status in ('in_preparation', 'restricted') and d.actual_prepared is not null) back,
        count(*) filter (where d.status in ('required', 'in_preparation') and d.actual_prepared is null and d.planned_prepared < current_date) late, count(*) filter (where d.status = 'approved' and not exists (select 1 from ex_eng_afd a where a.doc_id = d.id and a.voided_at is null)) afd
      from ex_eng_docs d left join master_projects p on p.id = d.project_id where d.stream = 'basic' and d.list_weight > 0 and ex_has_role(d.project_id, array['designer']) group by 1, 2 loop
    if r.back + r.late + r.afd > 0 then
      v := v || jsonb_build_object('id', 'bd-dc-' || r.project_id || '-' || r.back || '-' || r.late || '-' || r.afd, 'source', 'engineering', 'module', 'basicdesign', 'severity', 'warn', 'title', 'مدارک طراحی پایه — ' || r.pname,
        'body', translate(concat_ws('؛ ', case when r.back > 0 then r.back || ' مدرک برگشتی برای ارسال دوباره' end, case when r.late > 0 then r.late || ' مدرک از موعد ارسال گذشته' end, case when r.afd > 0 then r.afd || ' مدرک تأییدشده بدون نسخهٔ AFD' end), '0123456789', '۰۱۲۳۴۵۶۷۸۹'), 'at', now());
    end if;
  end loop;
  for r in select s.id, s.no, s.status, s.reject_reason, s.submitted_at, s.created_at, coalesce(p.short_name, p.official_name, '') pname from ex_bd_statements s left join master_projects p on p.id = s.project_id
    where (s.status = 'submitted' and ex_bd_can_approve(s.project_id)) or (s.status = 'rejected' and ex_bd_can_write(s.project_id)) limit 25 loop
    v := v || jsonb_build_object('id', 'bd-st-' || r.id || '-' || r.status, 'source', 'engineering', 'module', 'basicdesign', 'severity', case when r.status = 'rejected' then 'warn' else 'action' end,
      'title', 'صورت‌وضعیت شمارهٔ ' || translate(r.no::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹') || ' طراحی پایه — ' || r.pname,
      'body', case when r.status = 'rejected' then 'برگشت برای اصلاح: ' || r.reject_reason else 'منتظر بررسی و تأیید شماست' end, 'at', coalesce(r.submitted_at, r.created_at));
  end loop;
  return v;
end $f$;
grant execute on function public.my_engineering_notifications() to authenticated;
