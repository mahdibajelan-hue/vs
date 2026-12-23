-- execution/076: review of design documents on the PDF itself. The comments of 074 (ex_bd_comments) become records that
-- are followed to their end; nothing else of the flow changes.
--   place      page + shape (normalised to the page) + quoted text; page null = a comment on the whole document
--   life       draft → (merged | internal | dropped) → open (sent with the document's status, gets its number) → answered
--              → closed | reopened; a mandatory comment not closed stops «Approved» unless an authorised person waives it
--   reviewers  experts asked to comment on one submission (a review cycle = one row of ex_eng_doc_cycles)
--   trail      ex_bd_comment_log: every step, never changed or deleted; the designer sees only the steps after sending
-- Needs 074. Idempotent. Rollback: rollback/execution_076_rollback.sql
alter table ex_eng_doc_cycles add column if not exists native_path text;
alter table ex_eng_doc_cycles add column if not exists native_name text;

alter table ex_bd_comments
  add column if not exists doc_id uuid references ex_eng_docs(id) on delete cascade,
  add column if not exists no int, add column if not exists status text, add column if not exists sent_at timestamptz,
  add column if not exists page int, add column if not exists shape text, add column if not exists geom jsonb, add column if not exists quote text not null default '',
  add column if not exists topic text not null default '', add column if not exists discipline text not null default '', add column if not exists kind text not null default 'other',
  add column if not exists mandatory boolean not null default true, add column if not exists priority text not null default 'normal', add column if not exists lang text not null default 'fa',
  add column if not exists std_ref text not null default '', add column if not exists owner_name text not null default '', add column if not exists due_on date,
  add column if not exists merged_into uuid references ex_bd_comments(id), add column if not exists conflicts_with uuid references ex_bd_comments(id),
  add column if not exists answer_act text, add column if not exists answered_at timestamptz, add column if not exists answered_by uuid,
  add column if not exists closed_at timestamptz, add column if not exists closed_by uuid, add column if not exists closed_by_name text not null default '', add column if not exists waive_reason text not null default '';
do $$ begin
  -- the comments made before this file: general comments, sent with their document's status
  update ex_bd_comments k set doc_id = c.doc_id from ex_eng_doc_cycles c where c.id = k.cycle_id and k.doc_id is null;
  if exists (select 1 from ex_bd_comments where status is null) then
    update ex_bd_comments k set sent_at = coalesce(c.result_on::timestamptz, k.created_at) from ex_eng_doc_cycles c where c.id = k.cycle_id and k.status is null and c.result <> 'pending';
    update ex_bd_comments k set status = 'reply', answer_act = case when side = 'designer' then 'explained' end where status is null and parent_id is not null;
    update ex_bd_comments k set answered_at = r.at, answered_by = r.by, answer_act = 'explained'
      from (select distinct on (parent_id) parent_id, created_at at, author by from ex_bd_comments where side = 'designer' and parent_id is not null order by parent_id, created_at desc) r where r.parent_id = k.id and k.status is null;
    update ex_bd_comments k set status = case when k.sent_at is null then 'draft' when d.status = 'approved' then 'closed' when k.answered_at is not null then 'answered' else 'open' end,
        closed_at = case when k.sent_at is not null and d.status = 'approved' then now() end, discipline = case when k.discipline = '' then d.discipline else k.discipline end from ex_eng_docs d where d.id = k.doc_id and k.status is null;
    update ex_bd_comments k set no = n.rn from (select id, row_number() over (partition by doc_id order by created_at) rn from ex_bd_comments where parent_id is null and sent_at is not null) n where n.id = k.id and k.no is null;
  end if;
end $$;
alter table ex_bd_comments alter column status set default 'draft', alter column status set not null, alter column doc_id set not null;
alter table ex_bd_comments drop constraint if exists ex_bd_comments_shape_ck, drop constraint if exists ex_bd_comments_status_ck, drop constraint if exists ex_bd_comments_kind_ck, drop constraint if exists ex_bd_comments_act_ck, drop constraint if exists ex_bd_comments_place_ck;
alter table ex_bd_comments
  add constraint ex_bd_comments_status_ck check (status in ('reply', 'draft', 'internal', 'merged', 'dropped', 'open', 'answered', 'reopened', 'closed', 'waived')),
  add constraint ex_bd_comments_shape_ck check (shape is null or shape in ('point', 'note', 'highlight', 'box', 'cloud', 'arrow', 'pen')),
  add constraint ex_bd_comments_kind_ck check (kind in ('error', 'standard', 'contract', 'unclear', 'improve', 'drawing', 'calc', 'operation', 'other') and priority in ('low', 'normal', 'high', 'critical') and lang in ('fa', 'en', 'mixed')),
  add constraint ex_bd_comments_act_ck check (answer_act is null or answer_act in ('fixed', 'not_fixed', 'decision', 'next_rev', 'explained')),
  add constraint ex_bd_comments_place_ck check ((page is null) = (shape is null) and (page is null or (page > 0 and jsonb_typeof(geom) = 'array' and pg_column_size(geom) < 60000)));
create index if not exists ex_bd_comments_doc on ex_bd_comments (doc_id) where parent_id is null;

create table if not exists ex_bd_comment_log (
  id bigint generated always as identity primary key, comment_id uuid not null references ex_bd_comments(id) on delete cascade, project_id uuid not null,
  at timestamptz not null default now(), by uuid, name text not null default '', act text not null, note text not null default '', was jsonb, internal boolean not null default false
);
create index if not exists ex_bd_comment_log_c on ex_bd_comment_log (comment_id, id);
create or replace function public.ex_bd_log_keep() returns trigger language plpgsql set search_path to 'public' as $f$
begin
  if tg_op = 'DELETE' and not exists (select 1 from ex_bd_comments where id = old.comment_id) then return old; end if; -- the whole project is being removed
  raise exception 'سابقهٔ کامنت تغییر نمی‌کند و حذف نمی‌شود.';
end $f$;
drop trigger if exists ex_bd_log_keep on ex_bd_comment_log;
create trigger ex_bd_log_keep before update or delete on ex_bd_comment_log for each row execute function ex_bd_log_keep();

create table if not exists ex_bd_reviewers (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references master_projects(id) on delete cascade,
  cycle_id uuid not null references ex_eng_doc_cycles(id) on delete cascade, user_id uuid not null, user_name text not null default '',
  discipline text not null default '', due_on date, done_at timestamptz, note text not null default '', added_by uuid default auth.uid(), added_at timestamptz not null default now(),
  unique (cycle_id, user_id)
);

create or replace function public.ex_bd_me() returns text language sql stable security definer set search_path to 'public' as $f$ select coalesce((select nullif(full_name, '') from profiles where id = auth.uid()), '') $f$;
create or replace function public.ex_bd_is_reviewer(p_cycle uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from ex_bd_reviewers where cycle_id = p_cycle and user_id = auth.uid())
$f$;
create or replace function public.ex_bd_can_waive(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(ex_can_configure(p) or ex_has_role(p, array['approver']), false)
$f$;

alter table ex_bd_comment_log enable row level security;
alter table ex_bd_reviewers enable row level security;
do $$ declare t text; begin
  foreach t in array array['ex_bd_comment_log', 'ex_bd_reviewers'] loop
    execute format('drop policy if exists app_module_gate on %I', t);
    execute format('create policy app_module_gate on %I as restrictive for all to authenticated using ((select public.app_module_open(''basicdesign''))) with check ((select public.app_module_open(''basicdesign'')))', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select on %I to authenticated', t);
  end loop;
end $$;
drop policy if exists ex_bd_comments_read on ex_bd_comments;
create policy ex_bd_comments_read on ex_bd_comments for select to authenticated using (ex_can_view(project_id) and (sent_at is not null or ex_bd_can_approve(project_id) or ex_bd_is_reviewer(cycle_id)));
drop policy if exists ex_bd_comment_log_read on ex_bd_comment_log;
create policy ex_bd_comment_log_read on ex_bd_comment_log for select to authenticated using (ex_can_view(project_id) and exists (select 1 from ex_bd_comments k where k.id = comment_id) and (not internal or ex_bd_can_approve(project_id) or exists (select 1 from ex_bd_comments k where k.id = comment_id and ex_bd_is_reviewer(k.cycle_id))));
drop policy if exists ex_bd_reviewers_read on ex_bd_reviewers;
create policy ex_bd_reviewers_read on ex_bd_reviewers for select to authenticated using (ex_can_view(project_id) and (user_id = auth.uid() or ex_bd_can_approve(project_id) or ex_bd_is_reviewer(cycle_id)));
-- an expert asked to review may attach files too
drop policy if exists bd_files_write on storage.objects;
create policy bd_files_write on storage.objects for insert to authenticated with check (bucket_id = 'bd-files' and (ex_bd_can_write(ex_afd_path_project(name)) or ex_bd_can_approve(ex_afd_path_project(name))
  or exists (select 1 from ex_bd_reviewers r where r.user_id = auth.uid() and r.project_id = ex_afd_path_project(name))));

-- ── the experts of one submission
create or replace function public.ex_bd_people(p_project uuid) returns table (id uuid, name text, roles text[]) language sql stable security definer set search_path to 'public' as $f$
  select p.id, coalesce(nullif(p.full_name, ''), 'کاربر'), array_agg(distinct r.role::text) from ex_project_roles r join profiles p on p.id = r.user_id
  where r.project_id = p_project and r.active and ex_bd_can_approve(p_project) group by 1, 2 having not bool_or(r.role in ('designer', 'contractor')) order by 2
$f$;
create or replace function public.ex_bd_reviewer_set(p_cycle uuid, p_user uuid, p_act text, p_discipline text default '', p_due date default null, p_note text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare c ex_eng_doc_cycles;
begin
  select * into c from ex_eng_doc_cycles where id = p_cycle and transmittal_id is not null;
  if c.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(c.project_id);
  if p_act in ('done', 'undone') then
    update ex_bd_reviewers set done_at = case p_act when 'done' then now() end, note = coalesce(btrim(p_note), '') where cycle_id = p_cycle and user_id = auth.uid();
    if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
    return;
  end if;
  if not ex_bd_can_approve(c.project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if c.result <> 'pending' then raise exception 'وضعیت این مدرک ثبت شده است.'; end if;
  if p_act = 'add' then
    if not exists (select 1 from ex_bd_people(c.project_id) where id = p_user) then raise exception 'این شخص در تیم کارفرمای پروژه نیست.'; end if;
    insert into ex_bd_reviewers (project_id, cycle_id, user_id, user_name, discipline, due_on) values (c.project_id, p_cycle, p_user, (select full_name from profiles where id = p_user), coalesce(btrim(p_discipline), ''), p_due)
      on conflict (cycle_id, user_id) do update set discipline = excluded.discipline, due_on = excluded.due_on;
  elsif p_act = 'remove' then
    if exists (select 1 from ex_bd_comments where cycle_id = p_cycle and author = p_user) then raise exception 'این کارشناس نظر ثبت کرده است و کنار گذاشته نمی‌شود.'; end if;
    delete from ex_bd_reviewers where cycle_id = p_cycle and user_id = p_user;
  else raise exception 'bad_act'; end if;
end $f$;

-- ── a comment while the document is with the employer: written by an expert, polished by the coordinator
create or replace function public.ex_bd_comment_save(p_cycle uuid, p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare c ex_eng_doc_cycles; t ex_bd_transmittals; k ex_bd_comments; v uuid := p_id; x ex_bd_comments; v_body text := btrim(coalesce(p->>'body', '')); appr boolean;
begin
  select * into c from ex_eng_doc_cycles where id = p_cycle;
  select * into t from ex_bd_transmittals where id = c.transmittal_id;
  if t.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(c.project_id);
  select * into c from ex_eng_doc_cycles where id = p_cycle;
  appr := ex_bd_can_approve(c.project_id);
  if not (appr or ex_bd_is_reviewer(p_cycle)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if t.mode <> 'comments' then raise exception 'این ترانسمیتال در حالت «فقط ثبت وضعیت» صادر شده است.'; end if;
  if t.status not in ('issued', 'received') then raise exception 'این ترانسمیتال پس گرفته یا پذیرفته نشده است.'; end if;
  if c.result <> 'pending' then raise exception 'وضعیت این مدرک ثبت شده است؛ کامنت تازه در ارسال بعدی ثبت می‌شود.'; end if;
  if v_body = '' then raise exception 'متن کامنت را بنویسید.'; end if;
  if length(v_body) > 6000 then raise exception 'متن کامنت بیش از اندازه بلند است.'; end if;
  if nullif(p->>'file_path', '') is not null and not ex_bd_file_ok(c.project_id, p->>'file_path') then raise exception 'فایل کامنت بارگذاری نشده است.'; end if;
  x := jsonb_populate_record(null::ex_bd_comments, p);
  if p_id is null then
    insert into ex_bd_comments (project_id, cycle_id, doc_id, side, author_name, body) values (c.project_id, p_cycle, c.doc_id, 'employer', ex_bd_me(), v_body) returning * into k;
    v := k.id;
  else
    select * into k from ex_bd_comments where id = p_id and cycle_id = p_cycle and parent_id is null;
    if k.id is null then raise exception 'not_found'; end if;
    if not (appr or k.author = auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
    if k.status not in ('draft', 'internal') then raise exception 'این نظر دیگر قابل ویرایش نیست.'; end if;
  end if;
  insert into ex_bd_comment_log (comment_id, project_id, by, name, act, was, internal) values (v, c.project_id, auth.uid(), ex_bd_me(), case when p_id is null then 'create' else 'edit' end,
    case when p_id is not null then jsonb_build_object('body', k.body, 'kind', k.kind, 'mandatory', k.mandatory, 'priority', k.priority) end, true);
  update ex_bd_comments set body = v_body, page = x.page, shape = x.shape, geom = case when x.shape is not null then x.geom end, quote = left(coalesce(x.quote, ''), 2000), topic = left(coalesce(btrim(x.topic), ''), 200),
    discipline = coalesce(btrim(x.discipline), ''), kind = coalesce(x.kind, 'other'), mandatory = coalesce(x.mandatory, true), priority = coalesce(x.priority, 'normal'), lang = coalesce(x.lang, 'fa'),
    std_ref = left(coalesce(btrim(x.std_ref), ''), 300), owner_name = left(coalesce(btrim(x.owner_name), ''), 120), due_on = x.due_on, file_path = nullif(x.file_path, ''), file_name = nullif(x.file_name, '') where id = v;
  return v;
end $f$;

-- the drafts of a submission go to the designer with its status: they get their numbers, in page order
create or replace function public.ex_bd_comments_send(p_cycle uuid, p_due date) returns void language plpgsql security definer set search_path to 'public' as $f$
declare d uuid; base int;
begin
  select doc_id into d from ex_eng_doc_cycles where id = p_cycle;
  select coalesce(max(no), 0) into base from ex_bd_comments where doc_id = d;
  with n as (select id, row_number() over (order by page nulls first, (geom->0->>1)::numeric nulls first, created_at) rn from ex_bd_comments where cycle_id = p_cycle and parent_id is null and status = 'draft'),
    u as (update ex_bd_comments k set status = 'open', sent_at = now(), no = base + n.rn, due_on = coalesce(k.due_on, p_due), conflicts_with = null from n where n.id = k.id returning k.id, k.project_id)
  insert into ex_bd_comment_log (comment_id, project_id, by, name, act) select id, project_id, auth.uid(), ex_bd_me(), 'send' from u;
end $f$;

-- ── every other step of a comment
create or replace function public.ex_bd_comment_act(p_id uuid, p_act text, p_note text default '', p jsonb default '{}') returns void language plpgsql security definer set search_path to 'public' as $f$
declare k ex_bd_comments; c ex_eng_doc_cycles; o ex_bd_comments; appr boolean; expert boolean; note text := btrim(coalesce(p_note, '')); f text := nullif(p->>'file_path', ''); st text; hidden boolean := false;
begin
  select * into k from ex_bd_comments where id = p_id and parent_id is null;
  if k.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(k.project_id);
  select * into k from ex_bd_comments where id = p_id;
  select * into c from ex_eng_doc_cycles where id = k.cycle_id;
  appr := ex_bd_can_approve(k.project_id);
  expert := appr or ex_bd_is_reviewer(k.cycle_id);
  if f is not null and not ex_bd_file_ok(k.project_id, f) then raise exception 'فایل پیوست بارگذاری نشده است.'; end if;
  if length(note) > 6000 then raise exception 'متن بیش از اندازه بلند است.'; end if;
  if p_act in ('drop', 'restore', 'internal', 'merge', 'conflict') then
    -- the coordinator's desk, before sending
    if not (appr or (p_act in ('drop', 'restore') and k.author = auth.uid())) then raise exception 'not_allowed' using errcode = '42501'; end if;
    if k.sent_at is not null or c.result <> 'pending' then raise exception 'این کامنت برای مشاور ارسال شده است.'; end if;
    hidden := true;
    if p_act in ('merge', 'conflict') and p->>'with' is not null then
      select * into o from ex_bd_comments where id = (p->>'with')::uuid and cycle_id = k.cycle_id and parent_id is null and status = 'draft' and id <> k.id;
      if o.id is null then raise exception 'نظر مقابل پیدا نشد.'; end if;
    end if;
    if p_act = 'merge' then
      if o.id is null or k.status <> 'draft' then raise exception 'نظر مقابل را انتخاب کنید.'; end if;
      update ex_bd_comments set status = 'merged', merged_into = o.id, conflicts_with = null where id = k.id;
      update ex_bd_comments set merged_into = o.id where merged_into = k.id;
      note := o.id::text;
    elsif p_act = 'conflict' then update ex_bd_comments set conflicts_with = o.id where id = k.id;
    else update ex_bd_comments set status = case p_act when 'drop' then 'dropped' when 'internal' then 'internal' else 'draft' end, merged_into = null, conflicts_with = null where id = k.id;
      if p_act <> 'restore' then update ex_bd_comments set conflicts_with = null where conflicts_with = k.id; end if;
    end if;
  elsif p_act = 'remark' then
    if not (expert or (k.sent_at is not null and ex_bd_can_write(k.project_id))) then raise exception 'not_allowed' using errcode = '42501'; end if;
    if note = '' and f is null then raise exception 'متن را بنویسید.'; end if;
    hidden := k.sent_at is null;
  elsif p_act = 'answer' then
    if not ex_bd_can_write(k.project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
    if k.status not in ('open', 'reopened', 'answered') then raise exception 'این کامنت در انتظار پاسخ نیست؛ صفحه را تازه کنید.'; end if;
    if coalesce(p->>'answer', '') not in ('fixed', 'not_fixed', 'decision', 'next_rev', 'explained') then raise exception 'نوع پاسخ را انتخاب کنید.'; end if;
    if note = '' and p->>'answer' <> 'fixed' then raise exception '%', case p->>'answer' when 'not_fixed' then 'دلیل فنی اعمال نشدن اصلاح را بنویسید.' else 'توضیح پاسخ را بنویسید.' end; end if;
    update ex_bd_comments set status = 'answered', answer_act = p->>'answer', answered_at = now(), answered_by = auth.uid() where id = k.id;
  elsif p_act in ('close', 'reopen') then
    if not (appr or (expert and k.author = auth.uid())) then raise exception 'not_allowed' using errcode = '42501'; end if;
    if k.sent_at is null then raise exception 'این کامنت هنوز ارسال نشده است.'; end if;
    if p_act = 'close' then
      if k.status not in ('open', 'reopened', 'answered') then raise exception 'این کامنت باز نیست؛ صفحه را تازه کنید.'; end if;
      if k.status <> 'answered' and k.mandatory then raise exception 'کامنت الزامی پس از پاسخ مشاور و بررسی آن بسته می‌شود.'; end if;
      if k.status <> 'answered' and note = '' then raise exception 'دلیل بستن بدون پاسخ مشاور را بنویسید.'; end if;
      if k.answered_by = auth.uid() and not is_admin_user() then raise exception 'پاسخ‌دهنده نمی‌تواند خودش کامنت را ببندد.'; end if;
      update ex_bd_comments set status = 'closed', closed_at = now(), closed_by = auth.uid(), closed_by_name = ex_bd_me() where id = k.id;
    else
      if k.status not in ('answered', 'closed', 'waived') then raise exception 'این کامنت باز است؛ صفحه را تازه کنید.'; end if;
      if note = '' then raise exception 'دلیل بازگشت برای اصلاح را بنویسید.'; end if;
      if exists (select 1 from ex_eng_doc_cycles where doc_id = k.doc_id and result = 'approved') then raise exception 'مدرک تأیید نهایی شده است و کامنت آن دوباره باز نمی‌شود.'; end if;
      update ex_bd_comments set status = 'reopened', closed_at = null, closed_by = null, closed_by_name = '', waive_reason = '' where id = k.id;
    end if;
  elsif p_act = 'waive' then
    if not ex_bd_can_waive(k.project_id) then raise exception 'عبور از کامنت الزامی فقط با مدیر پروژه یا تأییدکنندهٔ مجاز است.'; end if;
    if k.status not in ('open', 'reopened', 'answered') then raise exception 'این کامنت باز نیست؛ صفحه را تازه کنید.'; end if;
    if length(note) < 10 then raise exception 'دلیل و مستند تصمیم را کامل بنویسید.'; end if;
    update ex_bd_comments set status = 'waived', waive_reason = note, closed_at = now(), closed_by = auth.uid(), closed_by_name = ex_bd_me() where id = k.id;
  elsif p_act = 'plan' then
    if not appr then raise exception 'not_allowed' using errcode = '42501'; end if;
    update ex_bd_comments set due_on = nullif(p->>'due_on', '')::date, owner_name = left(coalesce(btrim(p->>'owner_name'), ''), 120) where id = k.id;
    note := concat_ws(' · ', nullif(p->>'owner_name', ''), nullif(p->>'due_on', ''));
  else raise exception 'bad_act';
  end if;
  -- what was said stands under the comment, on whichever side it was said
  if p_act in ('remark', 'answer') or (p_act in ('close', 'reopen', 'waive') and (note <> '' or f is not null)) then
    insert into ex_bd_comments (project_id, cycle_id, doc_id, parent_id, side, body, file_path, file_name, author_name, status, answer_act, lang, sent_at, mandatory)
      values (k.project_id, k.cycle_id, k.doc_id, k.id, case when p_act = 'answer' or (p_act = 'remark' and not expert) then 'designer' else 'employer' end, note, f, p->>'file_name', ex_bd_me(), 'reply', case when p_act = 'answer' then p->>'answer' end,
        case when p->>'lang' in ('fa', 'en', 'mixed') then p->>'lang' else 'fa' end, case when k.sent_at is not null then now() end, false);
  end if;
  insert into ex_bd_comment_log (comment_id, project_id, by, name, act, note, internal) values (k.id, k.project_id, auth.uid(), ex_bd_me(), p_act, note, hidden);
end $f$;

-- the two functions of 074, for a browser still on the earlier version
create or replace function public.ex_bd_comment_add(p_cycle uuid, p_body text, p_parent uuid default null, p_file_path text default null, p_file_name text default null) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare k ex_bd_comments; f jsonb := jsonb_strip_nulls(jsonb_build_object('file_path', p_file_path, 'file_name', p_file_name));
begin
  if p_parent is null then return ex_bd_comment_save(p_cycle, null, f || jsonb_build_object('body', coalesce(nullif(btrim(p_body), ''), p_file_name))); end if;
  select * into k from ex_bd_comments where id = p_parent and cycle_id = p_cycle;
  if k.id is null then raise exception 'not_found'; end if;
  if k.status in ('open', 'reopened') and ex_has_role(k.project_id, array['designer']) then perform ex_bd_comment_act(p_parent, 'answer', coalesce(nullif(btrim(p_body), ''), p_file_name), f || '{"answer":"explained"}');
  else perform ex_bd_comment_act(p_parent, 'remark', p_body, f); end if;
  return p_parent;
end $f$;
create or replace function public.ex_bd_comment_del(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$ begin perform ex_bd_comment_act(p_id, 'drop'); end $f$;

-- ── the flow of 074 with comments: PDF required (the native file beside it), sending, and the gate on «Approved»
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
  for x in select * from jsonb_to_recordset(p_items) i(doc_id uuid, rev text, purpose text, file_path text, file_name text, native_path text, native_name text) loop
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
    if v_mode = 'comments' and lower(x.file_path) !~ '\.pdf$' then raise exception 'بررسی و کامنت‌گذاری روی PDF انجام می‌شود؛ فایل مدرک % باید PDF باشد و فایل اصلی (Word، Excel، DWG) جداگانه پیوست شود.', d.doc_no; end if;
    if x.native_path is not null and not ex_bd_file_ok(p_project, x.native_path) then raise exception 'فایل Native مدرک % بارگذاری نشده است.', d.doc_no; end if;
    insert into ex_eng_doc_cycles (project_id, doc_id, seq, rev, purpose, submitted_on, submitted_by, transmittal_id, file_path, file_name, native_path, native_name)
      values (p_project, d.id, (select coalesce(max(seq), 0) + 1 from ex_eng_doc_cycles where doc_id = d.id), left(btrim(x.rev), 10), x.purpose, v_date, auth.uid(), v, x.file_path, x.file_name, x.native_path, x.native_name);
  end loop;
  return v;
end $f$;
create or replace function public.ex_bd_review(p_id uuid, p_items jsonb, p_final boolean) returns int language plpgsql security definer set search_path to 'public' as $f$
declare k int; t ex_bd_transmittals; x record; c ex_eng_doc_cycles; today date := (now() at time zone 'Asia/Tehran')::date; n int := 0; v_no text; v_on date; appr boolean;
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
  for x in select * from jsonb_to_recordset(p_items) i(cycle_id uuid, result text, "on" date, due date) loop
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
      if t.mode = 'comments' then
        if x.result <> 'approved' and not exists (select 1 from ex_bd_comments where parent_id is null and ((cycle_id = c.id and status = 'draft') or (doc_id = c.doc_id and status in ('open', 'answered', 'reopened')))) then raise exception 'برای مدرک % با این وضعیت، دست‌کم یک کامنت لازم است.', v_no; end if;
        if exists (select 1 from ex_bd_comments a join ex_bd_comments b on b.id = a.conflicts_with where a.cycle_id = c.id and a.status = 'draft' and b.status = 'draft') then raise exception 'دو نظر متناقض دربارهٔ مدرک % هنوز تعیین تکلیف نشده است.', v_no; end if;
        select count(*) into k from ex_bd_comments where doc_id = c.doc_id and parent_id is null and mandatory and (status in ('open', 'answered', 'reopened') or (cycle_id = c.id and status = 'draft'));
        if x.result = 'approved' and k > 0 then raise exception 'مدرک % هنوز % کامنت الزامی باز دارد و Approved نمی‌شود؛ آن‌ها را ببندید یا مسئول مجاز با ثبت دلیل از آن‌ها عبور کند.', v_no, translate(k::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹'); end if;
        perform ex_bd_comments_send(c.id, x.due);
      end if;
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
  -- comments nobody has answered go back to the employer's desk; answered ones stay as they are
  with b as (update ex_bd_comments k set status = 'draft', sent_at = null, no = null where cycle_id = p_cycle and parent_id is null and status = 'open'
      and not exists (select 1 from ex_bd_comments r where r.parent_id = k.id and r.sent_at is not null) returning k.*)
    insert into ex_bd_comment_log (comment_id, project_id, by, name, act, internal) select id, project_id, auth.uid(), ex_bd_me(), 'unsend', true from b;
  update ex_bd_transmittals set log = log || ex_bd_log('undo', (select doc_no from ex_eng_docs where id = c.doc_id)) where id = c.transmittal_id;
end $f$;

-- the native file (Word, Excel, DWG …) of a submission sent without it
create or replace function public.ex_bd_cycle_native(p_cycle uuid, p_path text, p_name text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare c ex_eng_doc_cycles;
begin
  select * into c from ex_eng_doc_cycles where id = p_cycle and transmittal_id is not null;
  if c.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(c.project_id);
  if not ex_bd_can_write(c.project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if c.native_path is not null then raise exception 'فایل Native این ارسال پیش‌تر ثبت شده است؛ نسخهٔ تازه با ارسال بعدی می‌آید.'; end if;
  if c.result = 'withdrawn' or not ex_bd_file_ok(c.project_id, p_path) then raise exception 'فایل بارگذاری نشده است.'; end if;
  update ex_eng_doc_cycles set native_path = p_path, native_name = p_name where id = p_cycle;
end $f$;

-- ── notices: experts asked to review, answers waiting for the employer, comments waiting for the designer
create or replace function public.ex_bd_review_notices() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare v jsonb := '[]'; r record; dg constant text := '۰۱۲۳۴۵۶۷۸۹';
begin
  if auth.uid() is null or not app_module_open('basicdesign') then return v; end if;
  for r in select w.cycle_id, w.due_on, w.added_at, d.doc_no, d.title, c.rev from ex_bd_reviewers w join ex_eng_doc_cycles c on c.id = w.cycle_id join ex_eng_docs d on d.id = c.doc_id
    where w.user_id = auth.uid() and w.done_at is null and c.result = 'pending' order by w.due_on nulls last limit 25 loop
    v := v || jsonb_build_object('id', 'bd-rv-' || r.cycle_id, 'source', 'engineering', 'module', 'basicdesign', 'severity', case when r.due_on < current_date then 'warn' else 'action' end,
      'title', 'بررسی مدرک ' || r.doc_no || ' Rev ' || r.rev, 'body', r.title || case when r.due_on < current_date then '؛ مهلت بررسی گذشته است' else '؛ نظر تخصصی شما خواسته شده است' end, 'at', r.added_at);
  end loop;
  for r in select k.project_id, d.id, d.doc_no, d.title, max(k.answered_at) at, count(*) filter (where k.status = 'answered') ans, count(*) filter (where k.status in ('open', 'reopened')) opn, count(*) filter (where k.status in ('open', 'reopened') and k.due_on < current_date) late,
      ex_bd_can_approve(k.project_id) appr, ex_bd_can_write(k.project_id) wr
    from ex_bd_comments k join ex_eng_docs d on d.id = k.doc_id where k.parent_id is null and k.status in ('open', 'reopened', 'answered') and (ex_bd_can_approve(k.project_id) or ex_bd_can_write(k.project_id)) group by 1, 2, 3, 4 order by 5 desc nulls last limit 60 loop
    if r.appr and r.ans > 0 then v := v || jsonb_build_object('id', 'bd-an-' || r.id || '-' || r.ans, 'source', 'engineering', 'module', 'basicdesign', 'severity', 'action', 'title', 'پاسخ مشاور — ' || r.doc_no, 'body', translate(r.ans::text, '0123456789', dg) || ' پاسخ منتظر بررسی و بستن کامنت است', 'at', r.at);
    elsif r.wr and r.opn > 0 then v := v || jsonb_build_object('id', 'bd-cm-' || r.id || '-' || r.opn, 'source', 'engineering', 'module', 'basicdesign', 'severity', case when r.late > 0 then 'warn' else 'action' end, 'title', 'کامنت‌های کارفرما — ' || r.doc_no,
      'body', translate(r.opn::text, '0123456789', dg) || ' کامنت منتظر پاسخ شماست' || case when r.late > 0 then '؛ ' || translate(r.late::text, '0123456789', dg) || ' مورد از مهلت گذشته' else '' end, 'at', now()); end if;
  end loop;
  return v;
end $f$;
do $$ declare d text := pg_get_functiondef('public.my_engineering_notifications()'::regprocedure); i int; begin
  if position('ex_bd_review_notices' in d) = 0 then
    i := length(d) - position(reverse('return v;') in reverse(d)) - length('return v;') + 2; -- the last one
    execute overlay(d placing 'return v || ex_bd_review_notices();' from i for length('return v;'));
  end if;
end $$;

do $$ declare s text; begin
  foreach s in array array['ex_bd_me()', 'ex_bd_is_reviewer(uuid)', 'ex_bd_can_waive(uuid)', 'ex_bd_people(uuid)', 'ex_bd_reviewer_set(uuid,uuid,text,text,date,text)', 'ex_bd_comment_save(uuid,uuid,jsonb)', 'ex_bd_comments_send(uuid,date)', 'ex_bd_comment_act(uuid,text,text,jsonb)',
    'ex_bd_comment_add(uuid,text,uuid,text,text)', 'ex_bd_comment_del(uuid)', 'ex_bd_transmittal_issue(uuid,text,text,date,jsonb)', 'ex_bd_review(uuid,jsonb,boolean)', 'ex_bd_review_undo(uuid)', 'ex_bd_cycle_native(uuid,text,text)', 'ex_bd_review_notices()', 'ex_bd_log_keep()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', s);
    if s not in ('ex_bd_comments_send(uuid,date)', 'ex_bd_log_keep()') then execute format('grant execute on function public.%s to authenticated', s); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
