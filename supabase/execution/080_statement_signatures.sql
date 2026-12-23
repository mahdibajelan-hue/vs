-- execution/080: the basic design statement is signed in turn, each signature bound to the hash of its content in the
-- trust center (esign/001): 1 the consultant's project manager prepares and signs → 2 head of engineering and design →
-- 3 contract affairs → 4 head of finance; the last signature approves it (and posts it to finance, 074).
--   ex_bd_sign_steps   the turns: a position of user management, or one named person; project null = the general order.
--                      Only the system administrator sets them.
--   Every signature is a financial one: level 3, authority for the project, confirmation on the signer's own phone.
--   Sending back needs a reason, no signature. Any change after sending starts the signatures again.
-- Needs 074, 079, esign/001, 002. Idempotent. Rollback: rollback/execution_080_rollback.sql

-- ── the two positions the organisation lacks
insert into um_positions (key, title, side, tier, sort, description, sign_level, active, is_system) values
  ('engineering_head', 'رئیس مهندسی و طراحی طرح', 'employer', 'senior', 35, 'بررسی فنی مدارک طراحی و نخستین بررسی صورت‌وضعیت مشاور طراح', 3, true, true),
  ('design_consultant_pm', 'مدیر پروژهٔ مشاور طراح (طراحی پایه)', 'consultant', 'senior', 83, 'تهیه و امضای صورت‌وضعیت و ارسال مدارک طراحی پایه', 3, true, true) on conflict (key) do nothing;
insert into um_position_module_roles (position_key, module, module_role) values ('engineering_head', 'execution', 'viewer'), ('design_consultant_pm', 'execution', 'designer') on conflict do nothing;
insert into um_position_access (position_key, module_key, level)
  select 'design_consultant_pm', m.key, case when m.key = 'basicdesign' then 'submit' else 'none' end from rasta_modules m on conflict do nothing;
insert into um_position_access (position_key, module_key, level)
  select 'engineering_head', m.key, case when m.key = 'basicdesign' then 'approve' when m.key in ('engineering', 'execution', 'reporting', 'stagegate', 'estimator') then 'view' else 'none' end from rasta_modules m on conflict do nothing;
-- the reviewers of the statement must be able to open it (a level an administrator has set stays)
update um_position_access set level = 'review' where module_key = 'basicdesign' and position_key in ('contract_affairs', 'finance_officer') and updated_by is null and level = 'none';
-- the head of engineering reviews design documents, in basic design only
create or replace function public.ex_bd_can_approve(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(ex_can_configure(p) or ex_has_role(p, array['employer', 'approver'])
    or exists (select 1 from master_project_team t where t.project_id = p and t.user_id = auth.uid() and t.position_key = 'engineering_head'), false)
$f$;

-- ── who signs, in which order
create table if not exists ex_bd_sign_steps (
  id uuid primary key default gen_random_uuid(), project_id uuid references master_projects(id) on delete cascade, seq int not null check (seq between 1 and 8),
  title text not null, position_key text references um_positions(key), user_id uuid references profiles(id) on delete set null, updated_by uuid default auth.uid(), updated_at timestamptz not null default now()
);
create unique index if not exists ex_bd_sign_steps_one on ex_bd_sign_steps (coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid), seq);
alter table ex_bd_sign_steps enable row level security;
drop policy if exists ex_bd_sign_steps_read on ex_bd_sign_steps;
create policy ex_bd_sign_steps_read on ex_bd_sign_steps for select to authenticated using (project_id is null or ex_can_view(project_id));
revoke all on ex_bd_sign_steps from anon, authenticated;
grant select on ex_bd_sign_steps to authenticated;
insert into ex_bd_sign_steps (project_id, seq, title, position_key, updated_by) values
  (null, 1, 'تهیه‌کننده — مدیر پروژهٔ مشاور', 'design_consultant_pm', null), (null, 2, 'بررسی‌کنندهٔ اول — رئیس مهندسی و طراحی طرح', 'engineering_head', null),
  (null, 3, 'بررسی‌کنندهٔ دوم — امور پیمان‌های طرح', 'contract_affairs', null), (null, 4, 'بررسی‌کنندهٔ سوم — رئیس امور مالی طرح', 'finance_officer', null) on conflict do nothing;

-- the turns of a project with the person of each: the named one, else whoever holds the position in the project's team
create or replace function public.ex_bd_signers(p_project uuid) returns table (seq int, title text, position_key text, named uuid, user_id uuid, name text, people int) language sql stable security definer set search_path to 'public' as $f$
  with s as (select * from ex_bd_sign_steps x where x.project_id is not distinct from (select max(project_id::text)::uuid from ex_bd_sign_steps where project_id = p_project)),
    h as (select s.seq, s.title, s.position_key, s.user_id named, case when s.user_id is not null then array[s.user_id] else (select array_agg(distinct t.user_id) from master_project_team t where t.project_id = p_project and t.position_key = s.position_key and t.user_id is not null) end ids from s)
  select h.seq, h.title, h.position_key, h.named, case when cardinality(h.ids) = 1 then h.ids[1] end, coalesce((select coalesce(nullif(full_name, ''), email) from profiles where id = h.ids[1] and cardinality(h.ids) = 1), ''), coalesce(cardinality(h.ids), 0) from h order by h.seq
$f$;
revoke all on function public.ex_bd_signers(uuid) from public, anon, authenticated;
-- the same with each person's readiness, for the settings and the statement page
create or replace function public.ex_bd_sign_flow(p_project uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not coalesce(ex_can_view(p_project) and app_module_open('basicdesign'), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return jsonb_build_object('own', exists (select 1 from ex_bd_sign_steps where project_id = p_project), 'admin', is_admin_user(), 'steps', (select coalesce(jsonb_agg(jsonb_build_object(
      'seq', s.seq, 'title', s.title, 'position_key', s.position_key, 'named', s.named, 'user_id', s.user_id, 'name', s.name, 'people', s.people,
      'level', case when s.user_id is not null then esg_level(s.user_id) end,
      'authority', s.user_id is not null and exists (select 1 from esg_authority a where a.user_id = s.user_id and a.doc_class = 'financial' and a.revoked_at is null and (a.project_id is null or a.project_id = p_project))) order by s.seq), '[]') from ex_bd_signers(p_project) s));
end $f$;
-- p_steps = [{title, position_key, user_id}] in order; null = back to the general order; p_project null = the general order itself
create or replace function public.ex_bd_sign_steps_save(p_project uuid, p_steps jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare x record; n int := 0;
begin
  if not is_admin_user() then raise exception 'گردش امضا و صاحبان امضا را فقط مدیر سامانه تعیین می‌کند.' using errcode = '42501'; end if;
  if p_project is not null and exists (select 1 from ex_bd_statements where project_id = p_project and status = 'submitted' and ex_bd_open_version(id) is not null) then raise exception 'یک صورت‌وضعیت در گردش امضاست؛ پس از پایان آن، گردش را تغییر دهید.'; end if;
  if p_steps is null and p_project is null then raise exception 'گردش عمومی حذف نمی‌شود.'; end if;
  delete from ex_bd_sign_steps where project_id is not distinct from p_project;
  if p_steps is null then return; end if;
  for x in select * from jsonb_to_recordset(p_steps) i(title text, position_key text, user_id uuid) loop
    n := n + 1;
    if coalesce(btrim(x.title), '') = '' then raise exception 'عنوان نوبت % را بنویسید.', n; end if;
    if x.user_id is null and x.position_key is null then raise exception 'برای نوبت % سمت یا شخص را انتخاب کنید.', n; end if;
    if p_project is null and x.user_id is not null then raise exception 'در گردش عمومی فقط سمت انتخاب می‌شود؛ شخص را در هر پروژه تعیین کنید.'; end if;
    insert into ex_bd_sign_steps (project_id, seq, title, position_key, user_id) values (p_project, n, btrim(x.title), x.position_key, x.user_id);
  end loop;
  if n < 2 or n > 8 then raise exception 'گردش امضا بین ۲ تا ۸ نوبت دارد.'; end if;
end $f$;

-- ── what is signed: the whole statement, as the database holds it
create or replace function public.ex_bd_statement_content(p_id uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('kind', 'basic_design_statement', 'project', (select jsonb_build_object('id', p.id, 'code', p.project_code, 'name', p.official_name) from master_projects p where p.id = s.project_id),
    'no', s.no, 'cutoff', s.cutoff, 'prev_cutoff', s.prev_cutoff, 'contract', s.contract, 'totals', s.totals, 'note', s.note,
    'lines', (select jsonb_agg(to_jsonb(l) - 'statement_id' order by l.pos, l.doc_id) from ex_bd_statement_lines l where l.statement_id = s.id))
  from ex_bd_statements s where s.id = p_id
$f$;
revoke all on function public.ex_bd_statement_content(uuid) from public, anon, authenticated;
create or replace function public.ex_bd_open_version(p_id uuid) returns uuid language sql stable security definer set search_path to 'public' as $f$
  select v.id from esg_documents d join esg_versions v on v.document_id = d.id where d.source_table = 'ex_bd_statements' and d.source_id = p_id and v.status = 'signing' order by v.version desc limit 1
$f$;
revoke all on function public.ex_bd_open_version(uuid) from public, anon, authenticated;
create or replace function public.ex_bd_my_sign_turn(p_id uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select g.user_id = auth.uid() from esg_signers g where g.version_id = ex_bd_open_version(p_id) and g.state = 'pending' order by g.seq limit 1), false)
    and exists (select 1 from ex_bd_statements where id = p_id and status = 'submitted')
$f$;

-- ── send into the turns · withdraw · send back · void. Approval comes only from the last signature
create or replace function public.ex_bd_statement_act(p_id uuid, p_status text, p_reason text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare s ex_bd_statements; r jsonb; sg jsonb; bad text; v uuid;
begin
  select * into s from ex_bd_statements where id = p_id for update;
  if s.id is null then raise exception 'not_found'; end if;
  v := ex_bd_open_version(p_id);
  if not coalesce(app_module_open('basicdesign') and case when p_status = 'approved' then ex_bd_can_approve(s.project_id) when p_status = 'rejected' then ex_bd_my_sign_turn(p_id) or ex_bd_can_approve(s.project_id) else ex_bd_can_write(s.project_id) end, false) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_status = 'submitted' and s.status = 'draft' then
    r := ex_bd_compute(s.project_id, s.cutoff);
    if (r->'totals') is distinct from s.totals then raise exception 'از زمان ساخت پیش‌نویس، مدارک یا قرارداد تغییر کرده است؛ «محاسبهٔ دوباره» را بزنید و سپس ارسال کنید.'; end if;
    if s.this_amount = 0 then raise exception 'تا این تاریخ کارکرد تازه‌ای نسبت به صورت‌وضعیت قبل نیست.'; end if;
    select string_agg(title || case when people > 1 then ' (چند نفر این سمت را دارند؛ یکی باید تعیین شود)' else '' end, '، ' order by seq) into bad from ex_bd_signers(s.project_id) where user_id is null;
    if bad is not null then raise exception 'صاحب امضای این نوبت‌ها مشخص نیست: %. مدیر سامانه آن را در «تنظیمات ← گردش امضای صورت‌وضعیت» تعیین می‌کند.', bad; end if;
    if (select count(distinct user_id) <> count(*) from ex_bd_signers(s.project_id)) then raise exception 'یک نفر نمی‌تواند در دو نوبت امضا کند؛ گردش امضا را اصلاح کنید.'; end if;
    select jsonb_agg(jsonb_build_object('user_id', user_id, 'seq', seq, 'role_title', title, 'required', true) order by seq) into sg from ex_bd_signers(s.project_id);
    update ex_bd_statements set status = 'submitted', submitted_by = auth.uid(), submitted_at = now(), reject_reason = '' where id = p_id;
    perform esg_open('payment_statement', 'financial', 'ex_bd_statements', p_id, 'BD-' || lpad(s.no::text, 2, '0'), 'صورت‌وضعیت شمارهٔ ' || s.no || ' خدمات طراحی پایه', s.no, ex_bd_statement_content(p_id), sg, true);
  elsif p_status = 'approved' then raise exception 'صورت‌وضعیت با امضای آخرین صاحب امضا تأیید می‌شود.';
  elsif p_status = 'rejected' and s.status = 'submitted' then
    if coalesce(btrim(p_reason), '') = '' then raise exception 'دلیل برگشت را بنویسید.'; end if;
    update ex_bd_statements set status = 'rejected', reject_reason = btrim(p_reason) where id = p_id;
    if v is not null then perform esg_close(v, 'rejected', btrim(p_reason)); end if;
  elsif p_status = 'draft' and s.status = 'submitted' then
    if exists (select 1 from esg_signers where version_id = v and seq > 1 and state = 'signed') then raise exception 'کارفرما امضا را شروع کرده است؛ برای تغییر، صورت‌وضعیت باید برگشت داده شود.'; end if;
    update ex_bd_statements set status = 'draft', submitted_by = null, submitted_at = null where id = p_id;
    if v is not null then perform esg_close(v, 'rejected', 'فرستنده آن را پس گرفت'); end if;
  elsif p_status = 'void' and s.status in ('draft', 'rejected') then update ex_bd_statements set status = 'void' where id = p_id;
  else raise exception 'این تغییر وضعیت ممکن نیست.';
  end if;
end $f$;

-- ── a signature: the signer's turn, the content unchanged since it was sent, consent, level 3, authority, the phone
create or replace function public.ex_bd_statement_sign(p_id uuid, p_note text default '') returns text language plpgsql security definer set search_path to 'public' as $f$
declare s ex_bd_statements; v uuid; h text;
begin
  select * into s from ex_bd_statements where id = p_id for update;
  if s.id is null then raise exception 'not_found'; end if;
  if not app_module_open('basicdesign') then raise exception 'not_allowed' using errcode = '42501'; end if;
  v := ex_bd_open_version(p_id);
  if s.status <> 'submitted' or v is null then raise exception 'این صورت‌وضعیت در گردش امضا نیست؛ صفحه را تازه کنید.'; end if;
  if not ex_bd_my_sign_turn(p_id) then raise exception 'اکنون نوبت امضای شما نیست.'; end if;
  select content_sha256 into h from esg_versions where id = v;
  if esg_sha256(ex_bd_statement_content(p_id)::text) is distinct from h then raise exception 'محتوای صورت‌وضعیت با نسخهٔ ارسال‌شده یکی نیست؛ امضا انجام نشد. آن را برگردانید تا دوباره ارسال شود.'; end if;
  perform esg_require_financial(s.project_id);
  perform esg_attest(v, 'approve', p_note, false);
  if not exists (select 1 from esg_signers where version_id = v and required and state <> 'signed') then
    perform esg_close(v, 'signed', null);
    update ex_bd_statements set status = 'approved', approved_by = auth.uid(), approved_at = now() where id = p_id;
    return 'approved';
  end if;
  return 'signed';
end $f$;

-- ── the signatures of the statements of a project; the picture of a signature only for one that has been given
create or replace function public.ex_bd_statement_signs(p_project uuid, p_images uuid default null) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not coalesce(ex_can_view(p_project) and app_module_open('basicdesign'), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('statement_id', s.id, 'code', d.code, 'status', v.status, 'sha256', v.content_sha256, 'version_id', case when v.status = 'signing' then v.id end, 'my_turn', ex_bd_my_sign_turn(s.id),
      'signers', (select coalesce(jsonb_agg(jsonb_build_object('seq', g.seq, 'title', g.role_title, 'user_id', g.user_id, 'name', coalesce(k.signer_name, nullif(p.full_name, ''), p.email, ''), 'state', g.state, 'at', k.signed_at, 'auth', k.auth_method, 'seal', k.seal, 'note', k.note,
          'image', case when p_images = s.id and k.id is not null and k.decision = 'approve' then (select u.image from user_signatures u where u.user_id = g.user_id) end) order by g.seq), '[]')
        from esg_signers g left join profiles p on p.id = g.user_id left join esg_signatures k on k.version_id = g.version_id and k.user_id = g.user_id where g.version_id = v.id))), '[]')
    from ex_bd_statements s join esg_documents d on d.source_table = 'ex_bd_statements' and d.source_id = s.id join lateral (select * from esg_versions x where x.document_id = d.id order by x.version desc limit 1) v on true
    where s.project_id = p_project and s.status in ('submitted', 'approved', 'rejected') and (p_images is null or s.id = p_images));
end $f$;

-- ── the trust center: who may see it in full, and what the holder of the paper can compare without signing in
do $$ declare d text := pg_get_functiondef('public.esg_can_see(uuid)'::regprocedure); begin
  if position('ex_bd_statements' in d) = 0 then
    d := replace(d, 'if d.source_table = ''ofc_minutes'' then', 'if d.source_table = ''ex_bd_statements'' then return coalesce((select ex_can_view(s.project_id) from ex_bd_statements s where s.id = d.source_id), false); end if;' || chr(10) || '  if d.source_table = ''ofc_minutes'' then');
    if position('ex_bd_statements' in d) = 0 then raise exception 'esg_can_see is not the expected version'; end if;
    execute d;
  end if;
end $$;
-- the figures of the signed version (from its frozen content, not from today's data)
create or replace function public.esg_facts(p_doc uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select case when d.source_table = 'ex_bd_statements' then jsonb_build_array(
      jsonb_build_object('k', 'no', 'v', v.content->>'no'), jsonb_build_object('k', 'contract', 'v', coalesce(v.content->'contract'->>'contract_no', '')), jsonb_build_object('k', 'cutoff', 'v', v.content->>'cutoff'),
      jsonb_build_object('k', 'this', 'v', v.content->'totals'->>'this'), jsonb_build_object('k', 'payable', 'v', v.content->'totals'->>'payable')) end
    from esg_documents d join esg_versions v on v.document_id = d.id and v.version = d.current_version where d.id = p_doc
$f$;
revoke all on function public.esg_facts(uuid) from public, anon, authenticated;
do $$ declare d text := pg_get_functiondef('public.esg_verify(text)'::regprocedure); begin
  if position('esg_facts' in d) = 0 then
    d := replace(d, 'return out;', 'return out || jsonb_build_object(''facts'', esg_facts(d.id));');
    if position('esg_facts' in d) = 0 then raise exception 'esg_verify is not the expected version'; end if;
    execute d;
  end if;
  -- the bell calls the person whose turn it is
  d := pg_get_functiondef('public.my_engineering_notifications()'::regprocedure);
  if position('ex_bd_my_sign_turn' in d) = 0 then
    d := replace(d, '(s.status = ''submitted'' and ex_bd_can_approve(s.project_id))', '(s.status = ''submitted'' and ex_bd_my_sign_turn(s.id))');
    d := replace(d, 'else ''منتظر بررسی و تأیید شماست'' end, ''at'', coalesce(r.submitted_at', 'else ''نوبت بررسی و امضای شماست'' end, ''at'', coalesce(r.submitted_at');
    if position('ex_bd_my_sign_turn' in d) = 0 then raise exception 'my_engineering_notifications is not the expected version'; end if;
    execute d;
  end if;
end $$;
do $$ declare s text; begin
  foreach s in array array['ex_bd_can_approve(uuid)', 'ex_bd_sign_flow(uuid)', 'ex_bd_sign_steps_save(uuid,jsonb)', 'ex_bd_my_sign_turn(uuid)', 'ex_bd_statement_act(uuid,text,text)', 'ex_bd_statement_sign(uuid,text)', 'ex_bd_statement_signs(uuid,uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', s);
    execute format('grant execute on function public.%s to authenticated', s);
  end loop;
end $$;
notify pgrst, 'reload schema';
