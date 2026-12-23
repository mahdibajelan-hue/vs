-- execution/082: who works on a basic-design document, and whose signature stands on its papers.
--   ex_bd_experts   the experts of each discipline, on the employer's side and on the design consultant's; one may lead it
--   ex_bd_routes    the disciplines that review each kind of document (P&ID: Process, Instrument, Piping …); defaults in ex_bd_route_default
--   ex_bd_owners    the consultant's expert of one document, when it is not the lead of its discipline
--   ex_bd_ready     the next revision made ready inside the consultant's team; the employer sees it only with its transmittal
--   ex_bd_signs     the signature picture of the person who issued or received a transmittal, or issued a letter
-- The flow: receipt of a transmittal asks the experts by themselves → each comments and says «done» → the lead merges what is
-- repeated, sets aside what is wrong and hands over with a proposed status → the engineering head sets the status and the
-- comments go. On the other side the comments are answered on the old revision first; only then can the next one be sent.
-- Issuing belongs to the consultant's project manager and receiving to the engineering head, once a project names them.
-- Needs 081. Idempotent. Rollback: rollback/execution_082_rollback.sql
create table if not exists ex_bd_experts (
  project_id uuid not null references master_projects(id) on delete cascade, side text not null check (side in ('employer', 'designer')), discipline text not null check (btrim(discipline) <> ''),
  user_id uuid not null, lead boolean not null default false, added_by uuid default auth.uid(), added_at timestamptz not null default now(), primary key (project_id, side, discipline, user_id)
);
create unique index if not exists ex_bd_experts_one_lead on ex_bd_experts (project_id, side, discipline) where lead;
create table if not exists ex_bd_routes (project_id uuid not null references master_projects(id) on delete cascade, doc_type text not null, disciplines text[] not null default '{}', updated_at timestamptz not null default now(), primary key (project_id, doc_type));
create table if not exists ex_bd_owners (doc_id uuid primary key references ex_eng_docs(id) on delete cascade, project_id uuid not null references master_projects(id) on delete cascade, user_id uuid not null);
create table if not exists ex_bd_ready (
  doc_id uuid primary key references ex_eng_docs(id) on delete cascade, project_id uuid not null references master_projects(id) on delete cascade,
  rev text not null, purpose text not null check (purpose in ('IFI', 'IFR', 'IFA', 'IFC')), file_path text not null, file_name text not null default '', native_path text, native_name text, note text not null default '',
  by uuid default auth.uid(), by_name text not null default '', at timestamptz not null default now()
);
create table if not exists ex_bd_signs (
  kind text not null check (kind in ('tr_issue', 'tr_receive', 'letter')), ref_id uuid not null, project_id uuid not null references master_projects(id) on delete cascade,
  user_id uuid not null, name text not null default '', title text not null default '', image text, at timestamptz not null default now(), primary key (kind, ref_id)
);
create index if not exists ex_bd_owners_project on ex_bd_owners (project_id);
create index if not exists ex_bd_ready_project on ex_bd_ready (project_id);
create index if not exists ex_bd_signs_project on ex_bd_signs (project_id);
alter table ex_bd_reviewers add column if not exists lead boolean not null default false, add column if not exists advice text check (advice in ('commented', 'rejected', 'approved_as_noted', 'approved'));
do $$ declare t text; begin
  foreach t in array array['ex_bd_experts', 'ex_bd_routes', 'ex_bd_owners', 'ex_bd_ready', 'ex_bd_signs'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t); -- read and written through the functions below only
  end loop;
end $$;

-- ── what a document is
create or replace function public.ex_bd_disc(p_name text, p_no text) returns text language plpgsql immutable set search_path to 'public' as $f$
declare codes constant jsonb := '{"CV":"Civil","ME":"Mechanical","EL":"Electrical","IN":"Instrument","PI":"Piping","PL":"Pipeline","PR":"Process","GE":"General","GT":"Geotechnical","CP":"Cathodic Protection","SF":"Safety","HS":"Safety","SU":"Surveying of Land","PC":"Project Control","WE":"Welding","CT":"Coating"}';
  alias constant jsonb := '{"civil":"Civil","mechanic":"Mechanical","mechanical":"Mechanical","electric":"Electrical","electrical":"Electrical","instrument":"Instrument","instrumentation":"Instrument","piping":"Piping","pipeline":"Pipeline","process":"Process","general":"General","geotech":"Geotechnical","geotechnical":"Geotechnical","cathodic":"Cathodic Protection","cathodicprotection":"Cathodic Protection","cp":"Cathodic Protection","safety":"Safety","hse":"Safety","surveying":"Surveying of Land","surveyingofland":"Surveying of Land","survey":"Surveying of Land","projectcontrol":"Project Control","welding":"Welding","coating":"Coating","عمران":"Civil","ساختمان":"Civil","مکانیک":"Mechanical","برق":"Electrical","ابزاردقیق":"Instrument","لولهکشی":"Piping","خطلوله":"Pipeline","فرآیند":"Process","فرایند":"Process","عمومی":"General","ژئوتکنیک":"Geotechnical","حفاظتکاتدی":"Cathodic Protection","ایمنی":"Safety","نقشهبرداری":"Surveying of Land","کنترلپروژه":"Project Control","جوشکاری":"Welding","پوشش":"Coating"}';
  raw text := btrim(coalesce(p_name, '')); k text; s text;
begin
  if raw <> '' then
    k := translate(regexp_replace(lower(raw), '[\s_./ً-ٟ‌-]+', '', 'g'), 'يك', 'یک');
    return coalesce(alias->>k, codes->>upper(raw), (select string_agg(upper(left(w, 1)) || substr(w, 2), ' ' order by i) from regexp_split_to_table(raw, '\s+') with ordinality q(w, i)));
  end if;
  foreach s in array regexp_split_to_array(upper(coalesce(p_no, '')), '[-_\s]+') loop if length(s) = 2 and codes ? s then return codes->>s; end if; end loop;
  return '';
end $f$;
create or replace function public.ex_bd_doc_type(p_no text, p_title text) returns text language sql immutable set search_path to 'public' as $f$
  with x as (select regexp_split_to_array(upper(coalesce(p_no, '')), '[-_ ]') n, lower(coalesce(p_title, '')) t)
  select case when n && array['PID'] or t ~ 'p&id|p & id|لوله.?کشی و ابزار دقیق' then 'PID' when n && array['SLD'] or t ~ 'single line|تک.?خطی' then 'SLD' when t ~ 'hydraulic|هیدرولیک' then 'HYD'
    when n && array['DSH', 'DST', 'DS'] or t ~ 'data ?sheet|برگه.? داده|برگهٔ داده' then 'DSH' when n && array['PLT'] or t ~ 'plot plan|جانمایی کلی|layout|جانمایی' then 'PLOT'
    when t ~ 'alignment|پلان و پروفیل|نقشه.? مسیر|نقشهٔ مسیر' then 'ALIGN' when n && array['CAL'] or t ~ 'calculation|محاسبات' then 'CALC' when n && array['GA'] or t ~ 'general arrangement|چیدمان' then 'GA'
    when n && array['IN', 'INS'] or t ~ 'instrument|ابزار دقیق|cause' then 'INS' when n && array['CV', 'ST'] or t ~ 'civil|foundation|فونداسیون|سازه|عمران' then 'CIV' else 'GEN' end from x
$f$;
create or replace function public.ex_bd_route_default(p_type text) returns text[] language sql immutable set search_path to 'public' as $f$
  select case p_type when 'PID' then array['Process', 'Instrument', 'Piping', 'Mechanical', 'Safety'] when 'SLD' then array['Electrical', 'Instrument'] when 'HYD' then array['Process', 'Pipeline'] when 'DSH' then array['Process', 'Mechanical', 'Instrument']
    when 'PLOT' then array['Piping', 'Process', 'Civil', 'Electrical', 'Safety'] when 'ALIGN' then array['Pipeline', 'Civil', 'Cathodic Protection', 'Surveying of Land'] when 'GA' then array['Piping', 'Mechanical', 'Civil'] when 'INS' then array['Instrument', 'Process', 'Electrical'] else '{}'::text[] end
$f$;

-- ── who may do what
create or replace function public.ex_bd_named(p uuid, p_key text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from master_project_team where project_id = p and position_key = p_key and user_id is not null)
$f$;
create or replace function public.ex_bd_holds(p uuid, p_key text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from master_project_team where project_id = p and position_key = p_key and user_id = auth.uid())
$f$;
/* the project's manager may stand in for either: the paper then carries his own name, title and signature */
create or replace function public.ex_bd_may_issue(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select ex_bd_can_write(p) and (ex_can_configure(p) or ex_bd_holds(p, 'design_consultant_pm') or not ex_bd_named(p, 'design_consultant_pm'))
$f$;
create or replace function public.ex_bd_may_receive(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select ex_bd_can_approve(p) and (ex_can_configure(p) or ex_bd_holds(p, 'engineering_head') or not ex_bd_named(p, 'engineering_head'))
$f$;
/* the discipline's lead on this document: merges, sets aside, settles what contradicts */
create or replace function public.ex_bd_is_lead(p_cycle uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from ex_bd_reviewers r join ex_eng_doc_cycles a on a.id = r.cycle_id join ex_eng_doc_cycles b on b.doc_id = a.doc_id where b.id = p_cycle and r.user_id = auth.uid() and r.lead)
$f$;
create or replace function public.ex_bd_side_people(p_project uuid, p_side text) returns table (id uuid, name text) language sql stable security definer set search_path to 'public' as $f$
  select p.id, coalesce(nullif(p.full_name, ''), 'کاربر') from ex_project_roles r join profiles p on p.id = r.user_id where r.project_id = p_project and r.active group by 1, 2
  having case p_side when 'designer' then bool_or(r.role = 'designer') else not bool_or(r.role in ('designer', 'contractor')) end order by 2
$f$;
revoke all on function public.ex_bd_side_people(uuid, text) from public, anon, authenticated;

-- ── days: the project's own rule (Saturday–Wednesday, the fixed solar holidays, the ones it entered), as the app counts them
create or replace function public.ex_bd_workday(d date, s jsonb) returns boolean language plpgsql immutable set search_path to 'public' as $f$
declare y int := 1395; n date := date '2016-03-20'; len int; doy int;
begin
  if s->>'bdDayMode' = 'calendar' then return true; end if;
  if not coalesce(nullif(s->'bdWeek', '[]'::jsonb), '[0,1,2,3,4]'::jsonb) @> to_jsonb((extract(dow from d)::int + 1) % 7) or coalesce(s->'bdHolidays', '[]'::jsonb) ? d::text then return false; end if;
  loop len := 365 + case when (25 * y + 11) % 33 < 8 then 1 else 0 end; exit when d < n + len; n := n + len; y := y + 1; end loop;
  doy := d - n;
  return not doy = any (array[0, 1, 2, 3, 11, 12, 75, 76, 327, 364]);
end $f$;
create or replace function public.ex_bd_add_days(p_project uuid, p_from date, p_days int) returns date language plpgsql stable security definer set search_path to 'public' as $f$
declare s jsonb := coalesce((select values_json from ex_settings where project_id = p_project), '{}'); d date := p_from; n int := 0;
begin while n < least(greatest(p_days, 0), 250) loop d := d + 1; if ex_bd_workday(d, s) then n := n + 1; end if; end loop; return d; end $f$;

-- ── the experts of a submission, asked by themselves
create or replace function public.ex_bd_route(p_cycle uuid) returns int language plpgsql security definer set search_path to 'public' as $f$
declare c ex_eng_doc_cycles; d ex_eng_docs; main text; discs text[]; n int; due date;
begin
  select * into c from ex_eng_doc_cycles where id = p_cycle;
  select * into d from ex_eng_docs where id = c.doc_id;
  if c.id is null or c.result <> 'pending' then return 0; end if;
  main := ex_bd_disc(d.discipline, d.doc_no);
  discs := array[main] || coalesce((select disciplines from ex_bd_routes where project_id = c.project_id and doc_type = ex_bd_doc_type(d.doc_no, d.title)), ex_bd_route_default(ex_bd_doc_type(d.doc_no, d.title)))
    || coalesce((select array_agg(distinct k.discipline) from ex_bd_comments k where k.doc_id = d.id and k.parent_id is null and k.status in ('open', 'answered', 'reopened') and k.discipline <> ''), '{}');
  due := ex_bd_add_days(c.project_id, (now() at time zone 'Asia/Tehran')::date, coalesce((select (values_json->>'bdExpertDays')::int from ex_settings where project_id = c.project_id), 10));
  insert into ex_bd_reviewers (project_id, cycle_id, user_id, user_name, discipline, due_on, lead)
    select c.project_id, c.id, e.user_id, p.name, string_agg(e.discipline, '، ' order by e.discipline <> main, e.discipline), due, coalesce(bool_or(e.lead) filter (where e.discipline = main), false)
      from ex_bd_experts e join ex_bd_side_people(c.project_id, 'employer') p on p.id = e.user_id where e.project_id = c.project_id and e.side = 'employer' and e.discipline = any (discs) group by e.user_id, p.name
    on conflict (cycle_id, user_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $f$;
revoke all on function public.ex_bd_route(uuid) from public, anon, authenticated;
create or replace function public.ex_bd_route_again(p_cycle uuid) returns int language plpgsql security definer set search_path to 'public' as $f$
declare p uuid := (select project_id from ex_eng_doc_cycles where id = p_cycle and transmittal_id is not null);
begin
  if p is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(p);
  if not ex_bd_can_approve(p) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return ex_bd_route(p_cycle);
end $f$;

-- ── one expert's turn; the lead's «done» is the hand-over to the engineering head
drop function if exists public.ex_bd_reviewer_set(uuid, uuid, text, text, date, text);
create or replace function public.ex_bd_reviewer_set(p_cycle uuid, p_user uuid, p_act text, p_discipline text default '', p_due date default null, p_note text default '', p_advice text default null, p_lead boolean default false) returns void language plpgsql security definer set search_path to 'public' as $f$
declare c ex_eng_doc_cycles; r ex_bd_reviewers; w text;
begin
  select * into c from ex_eng_doc_cycles where id = p_cycle and transmittal_id is not null;
  if c.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(c.project_id);
  select * into c from ex_eng_doc_cycles where id = p_cycle;
  if p_act in ('done', 'undone') then
    select * into r from ex_bd_reviewers where cycle_id = p_cycle and user_id = auth.uid();
    if r.id is null then raise exception 'not_allowed' using errcode = '42501'; end if;
    if c.result <> 'pending' then raise exception 'وضعیت این مدرک ثبت شده است.'; end if;
    if p_act = 'done' and r.lead then
      -- an expert past his date does not hold the document
      select string_agg(user_name, '، ') into w from ex_bd_reviewers where cycle_id = p_cycle and id <> r.id and done_at is null and (due_on is null or due_on >= (now() at time zone 'Asia/Tehran')::date);
      if w is not null then raise exception 'بررسی این کارشناسان هنوز تمام نشده و مهلتشان نگذشته است: %', w; end if;
      if exists (select 1 from ex_bd_comments a join ex_bd_comments b on b.id = a.conflicts_with where a.cycle_id = p_cycle and a.status = 'draft' and b.status = 'draft') then raise exception 'دو نظر متناقض هنوز تعیین تکلیف نشده است.'; end if;
      if p_advice is null then raise exception 'وضعیت پیشنهادی مدرک را انتخاب کنید.'; end if;
    end if;
    update ex_bd_reviewers set done_at = case p_act when 'done' then now() end, note = coalesce(btrim(p_note), ''), advice = case p_act when 'done' then p_advice end where id = r.id;
    return;
  end if;
  if not ex_bd_can_approve(c.project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if c.result <> 'pending' then raise exception 'وضعیت این مدرک ثبت شده است.'; end if;
  if p_act = 'add' then
    if not exists (select 1 from ex_bd_people(c.project_id) where id = p_user) then raise exception 'این شخص در تیم کارفرمای پروژه نیست.'; end if;
    insert into ex_bd_reviewers (project_id, cycle_id, user_id, user_name, discipline, due_on) values (c.project_id, p_cycle, p_user, (select full_name from profiles where id = p_user), coalesce(btrim(p_discipline), ''), p_due)
      on conflict (cycle_id, user_id) do update set discipline = excluded.discipline, due_on = excluded.due_on;
    if p_lead then update ex_bd_reviewers set lead = (user_id = p_user) where cycle_id = p_cycle; end if;
  elsif p_act = 'lead' then
    if not exists (select 1 from ex_bd_reviewers where cycle_id = p_cycle and user_id = p_user) then raise exception 'not_found'; end if;
    update ex_bd_reviewers set lead = (user_id = p_user), done_at = case when user_id = p_user and not lead then null else done_at end where cycle_id = p_cycle;
  elsif p_act = 'remove' then
    if exists (select 1 from ex_bd_comments where cycle_id = p_cycle and author = p_user) then raise exception 'این کارشناس نظر ثبت کرده است و کنار گذاشته نمی‌شود.'; end if;
    delete from ex_bd_reviewers where cycle_id = p_cycle and user_id = p_user;
  else raise exception 'bad_act'; end if;
end $f$;

-- the lead has the coordinator's desk; a colleague's comment is set aside only with a reason, and its writer does not bring it back alone
do $$ declare d text; begin
  d := pg_get_functiondef('public.ex_bd_comment_act(uuid,text,text,jsonb)'::regprocedure);
  if position('ex_bd_is_lead' in d) = 0 then
    d := replace(d, 'appr := ex_bd_can_approve(k.project_id);', 'appr := ex_bd_can_approve(k.project_id) or ex_bd_is_lead(k.cycle_id);');
    d := replace(d, E'    hidden := true;\n', E'    hidden := true;\n    if p_act = ''drop'' and k.author is distinct from auth.uid() and note = '''' then raise exception ''دلیل کنار گذاشتن نظر همکار را بنویسید.''; end if;\n'
      || E'    if p_act = ''restore'' and not appr and (select l.by from ex_bd_comment_log l where l.comment_id = k.id and l.act in (''drop'', ''merge'') order by l.id desc limit 1) is distinct from auth.uid() then raise exception ''این نظر را سرگروه کنار گذاشته است؛ دلیل خود را به‌صورت یادداشت زیر آن بنویسید.''; end if;\n');
    if position('ex_bd_is_lead' in d) = 0 or position('دلیل کنار گذاشتن' in d) = 0 then raise exception 'ex_bd_comment_act is not the expected version'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.ex_bd_comment_save(uuid,uuid,jsonb)'::regprocedure);
  if position('ex_bd_is_lead' in d) = 0 then
    d := replace(d, 'appr := ex_bd_can_approve(c.project_id);', 'appr := ex_bd_can_approve(c.project_id) or ex_bd_is_lead(p_cycle);');
    if position('ex_bd_is_lead' in d) = 0 then raise exception 'ex_bd_comment_save is not the expected version'; end if;
    execute d;
  end if;
end $$;

-- ── signatures: put by the act itself, from the picture the person keeps in the profile
create or replace function public.ex_bd_put_sign(p_kind text, p_ref uuid, p_project uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare first text := case p_kind when 'tr_issue' then 'design_consultant_pm' else 'engineering_head' end;
begin
  insert into ex_bd_signs (kind, ref_id, project_id, user_id, name, title, image) values (p_kind, p_ref, p_project, auth.uid(), ex_bd_me(),
    coalesce((select coalesce(nullif(btrim(t.position_title), ''), u.title) from master_project_team t left join um_positions u on u.key = t.position_key where t.project_id = p_project and t.user_id = auth.uid() and t.position_key <> 'other' order by t.position_key <> first, u.sort limit 1), ''),
    (select image from user_signatures where user_id = auth.uid())) on conflict (kind, ref_id) do nothing;
end $f$;
revoke all on function public.ex_bd_put_sign(text, uuid, uuid) from public, anon, authenticated;
create or replace function public.ex_bd_tr_steps() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    if not ex_bd_may_issue(new.project_id) then raise exception 'صدور ترانسمیتال با مدیر پروژهٔ مشاور طراح است؛ کارشناس مدرک آماده را در «کارهای من» بارگذاری می‌کند.'; end if;
    perform ex_bd_put_sign('tr_issue', new.id, new.project_id);
  elsif new.status is distinct from old.status and new.status in ('received', 'refused') then
    if not ex_bd_may_receive(new.project_id) then raise exception 'دریافت ترانسمیتال با رئیس مهندسی و طراحی پروژه است.'; end if;
    if new.status = 'received' then
      perform ex_bd_put_sign('tr_receive', new.id, new.project_id);
      perform ex_bd_route(c.id) from ex_eng_doc_cycles c where c.transmittal_id = new.id and c.result = 'pending';
    end if;
  end if;
  return new;
end $f$;
drop trigger if exists ex_bd_tr_steps on ex_bd_transmittals;
create trigger ex_bd_tr_steps after insert or update of status on ex_bd_transmittals for each row execute function ex_bd_tr_steps();
create or replace function public.ex_bd_letter_sign() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is not null and new.status = 'issued' and old.status <> 'issued' and btrim(new.signer_name) = ex_bd_me() then perform ex_bd_put_sign('letter', new.id, new.project_id); end if;
  return new;
end $f$;
drop trigger if exists ex_bd_letter_sign on ex_bd_letters;
create trigger ex_bd_letter_sign after update of status on ex_bd_letters for each row execute function ex_bd_letter_sign();
/* a paper from before: the person who issued or received it puts his own signature on it */
create or replace function public.ex_bd_sign_mine(p_kind text, p_ref uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare t ex_bd_transmittals;
begin
  select * into t from ex_bd_transmittals where id = p_ref;
  if t.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(t.project_id);
  if p_kind not in ('tr_issue', 'tr_receive') or auth.uid() is distinct from (case p_kind when 'tr_issue' then t.issued_by else t.received_by end) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not exists (select 1 from user_signatures where user_id = auth.uid()) then raise exception 'نمونه‌امضای شما ثبت نشده است؛ آن را در «حساب من» بارگذاری کنید.'; end if;
  perform ex_bd_put_sign(p_kind, p_ref, t.project_id);
  update ex_bd_signs set image = (select image from user_signatures where user_id = auth.uid()) where kind = p_kind and ref_id = p_ref and image is null;
end $f$;
create or replace function public.ex_bd_paper_signs(p_ref uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('kind', s.kind, 'user_id', s.user_id, 'name', s.name, 'title', s.title, 'image', s.image, 'at', s.at)), '[]') from ex_bd_signs s where s.ref_id = p_ref and ex_can_view(s.project_id) and app_module_open('basicdesign'));
end $f$;

-- ── the consultant's side: answers first, then the next revision
create or replace function public.ex_bd_unanswered(p_doc uuid) returns int language sql stable security definer set search_path to 'public' as $f$
  select count(*)::int from ex_bd_comments where doc_id = p_doc and parent_id is null and status in ('open', 'reopened')
$f$;
revoke all on function public.ex_bd_unanswered(uuid) from public, anon, authenticated;
create or replace function public.ex_bd_cycle_ready() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare n int;
begin
  if new.transmittal_id is null or auth.uid() is null then return new; end if;
  n := ex_bd_unanswered(new.doc_id);
  if n > 0 then raise exception 'مدرک % هنوز % کامنت بی‌پاسخ دارد؛ ابتدا پاسخ هر کامنت روی ویرایش قبلی ثبت شود، سپس ویرایش تازه ارسال گردد.', (select doc_no from ex_eng_docs where id = new.doc_id), translate(n::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹'); end if;
  delete from ex_bd_ready where doc_id = new.doc_id;
  return new;
end $f$;
drop trigger if exists ex_bd_cycle_ready on ex_eng_doc_cycles;
create trigger ex_bd_cycle_ready before insert on ex_eng_doc_cycles for each row execute function ex_bd_cycle_ready();
create or replace function public.ex_bd_ready_set(p_doc uuid, p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare d ex_eng_docs; n int; l text;
begin
  select * into d from ex_eng_docs where id = p_doc and stream = 'basic';
  if d.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(d.project_id);
  if not ex_bd_can_write(d.project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p is null then delete from ex_bd_ready where doc_id = p_doc; return; end if;
  if d.list_weight is null or d.status = 'superseded' then raise exception 'این مدرک در فهرست تأییدشدهٔ کارفرما نیست.'; end if;
  select result into l from ex_eng_doc_cycles where doc_id = p_doc and result <> 'withdrawn' order by seq desc limit 1;
  if l in ('pending', 'approved') then raise exception 'این مدرک نزد کارفرماست یا تأیید نهایی شده است.'; end if;
  n := ex_bd_unanswered(p_doc);
  if n > 0 then raise exception 'ابتدا به % کامنت باز این مدرک پاسخ دهید؛ سپس ویرایش تازه را بارگذاری کنید.', translate(n::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹'); end if;
  if btrim(coalesce(p->>'rev', '')) = '' then raise exception 'ویرایش (Rev) را وارد کنید.'; end if;
  if not ex_bd_file_ok(d.project_id, p->>'file_path') is true or lower(p->>'file_path') !~ '\.pdf$' then raise exception 'فایل PDF مدرک لازم است.'; end if;
  if nullif(p->>'native_path', '') is not null and not ex_bd_file_ok(d.project_id, p->>'native_path') then raise exception 'فایل Native بارگذاری نشده است.'; end if;
  insert into ex_bd_ready (doc_id, project_id, rev, purpose, file_path, file_name, native_path, native_name, note, by_name) values (p_doc, d.project_id, left(btrim(p->>'rev'), 10), p->>'purpose', p->>'file_path', coalesce(p->>'file_name', ''), nullif(p->>'native_path', ''), p->>'native_name', left(coalesce(btrim(p->>'note'), ''), 500), ex_bd_me())
    on conflict (doc_id) do update set rev = excluded.rev, purpose = excluded.purpose, file_path = excluded.file_path, file_name = excluded.file_name, native_path = excluded.native_path, native_name = excluded.native_name, note = excluded.note, by = auth.uid(), by_name = excluded.by_name, at = now();
end $f$;

-- ── setting it up, and reading it
create or replace function public.ex_bd_routing(p_project uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare w boolean := ex_bd_can_write(p_project); a boolean := ex_bd_can_approve(p_project); inner_side boolean;
begin
  if not coalesce(ex_can_view(p_project) and app_module_open('basicdesign'), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
  inner_side := a or not ex_has_role(p_project, array['designer', 'contractor']); -- the consultant does not read who reviews for the employer
  return jsonb_build_object(
    'experts', (select coalesce(jsonb_agg(jsonb_build_object('side', e.side, 'discipline', e.discipline, 'user_id', e.user_id, 'name', coalesce(nullif(p.full_name, ''), 'کاربر'), 'lead', e.lead, 'ok', exists (select 1 from ex_bd_side_people(p_project, e.side) x where x.id = e.user_id)) order by e.discipline, not e.lead, p.full_name), '[]')
      from ex_bd_experts e left join profiles p on p.id = e.user_id where e.project_id = p_project and (e.side = 'designer' or inner_side)),
    'routes', (select coalesce(jsonb_object_agg(t, coalesce((select to_jsonb(r.disciplines) from ex_bd_routes r where r.project_id = p_project and r.doc_type = t), to_jsonb(ex_bd_route_default(t)))), '{}') from unnest(array['PID', 'SLD', 'HYD', 'DSH', 'PLOT', 'ALIGN', 'CALC', 'GA', 'INS', 'CIV', 'GEN']) t),
    'owners', (select coalesce(jsonb_agg(jsonb_build_object('doc_id', o.doc_id, 'user_id', o.user_id, 'name', coalesce(nullif(p.full_name, ''), 'کاربر'))), '[]') from ex_bd_owners o left join profiles p on p.id = o.user_id where o.project_id = p_project),
    'ready', case when w then (select coalesce(jsonb_agg(to_jsonb(r) - 'project_id'), '[]') from ex_bd_ready r where r.project_id = p_project) else '[]'::jsonb end,
    'people', jsonb_build_object('employer', case when a then (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name)), '[]') from ex_bd_side_people(p_project, 'employer')) else '[]'::jsonb end,
      'designer', case when w then (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name)), '[]') from ex_bd_side_people(p_project, 'designer')) else '[]'::jsonb end),
    'may_issue', ex_bd_may_issue(p_project), 'may_receive', ex_bd_may_receive(p_project), 'has_sign', exists (select 1 from user_signatures where user_id = auth.uid()),
    'my_title', coalesce((select coalesce(nullif(btrim(t.position_title), ''), u.title) from master_project_team t left join um_positions u on u.key = t.position_key where t.project_id = p_project and t.user_id = auth.uid() and t.position_key <> 'other' order by t.position_key <> 'engineering_head', u.sort limit 1), ''));
end $f$;
create or replace function public.ex_bd_experts_save(p_project uuid, p_side text, p_rows jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare x record;
begin
  perform ex_bd_begin(p_project);
  if p_side not in ('employer', 'designer') or not (case p_side when 'employer' then ex_bd_can_approve(p_project) else ex_bd_may_issue(p_project) end) then raise exception 'not_allowed' using errcode = '42501'; end if;
  delete from ex_bd_experts where project_id = p_project and side = p_side;
  for x in select distinct on (btrim(discipline), user_id) btrim(discipline) discipline, user_id, coalesce(lead, false) lead from jsonb_to_recordset(p_rows) i(discipline text, user_id uuid, lead boolean) order by 1, 2, 3 desc loop
    if not exists (select 1 from ex_bd_side_people(p_project, p_side) where id = x.user_id) then raise exception 'یکی از اشخاص انتخاب‌شده در تیم این طرف نیست؛ عضویت او در «مدیریت کاربران» را بررسی کنید.'; end if;
    insert into ex_bd_experts (project_id, side, discipline, user_id, lead) values (p_project, p_side, x.discipline, x.user_id, x.lead);
  end loop;
exception when unique_violation then raise exception 'هر رشته یک سرگروه دارد.';
end $f$;
create or replace function public.ex_bd_route_save(p_project uuid, p_type text, p_disciplines text[]) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  perform ex_bd_begin(p_project);
  if not ex_bd_can_approve(p_project) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_disciplines is null then delete from ex_bd_routes where project_id = p_project and doc_type = p_type; return; end if;
  insert into ex_bd_routes (project_id, doc_type, disciplines) values (p_project, p_type, p_disciplines) on conflict (project_id, doc_type) do update set disciplines = excluded.disciplines, updated_at = now();
end $f$;
create or replace function public.ex_bd_owner_set(p_doc uuid, p_user uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare p uuid := (select project_id from ex_eng_docs where id = p_doc and stream = 'basic');
begin
  if p is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(p);
  if not ex_bd_may_issue(p) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_user is null then delete from ex_bd_owners where doc_id = p_doc; return; end if;
  if not exists (select 1 from ex_bd_side_people(p, 'designer') where id = p_user) then raise exception 'این شخص در تیم مشاور طراح نیست.'; end if;
  insert into ex_bd_owners (doc_id, project_id, user_id) values (p_doc, p, p_user) on conflict (doc_id) do update set user_id = excluded.user_id;
end $f$;
/* the consultant's expert of a document: named for it, or the lead of its discipline, or its only expert */
create or replace function public.ex_bd_owner(p_doc uuid) returns uuid language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select user_id from ex_bd_owners where doc_id = p_doc), (select e.user_id from ex_eng_docs d join ex_bd_experts e on e.project_id = d.project_id and e.side = 'designer' and e.discipline = ex_bd_disc(d.discipline, d.doc_no) where d.id = p_doc order by not e.lead, e.added_at, e.user_id limit 1))
$f$;
revoke all on function public.ex_bd_owner(uuid) from public, anon, authenticated;

-- ── the inbox: each person's own step
create or replace function public.ex_bd_review_notices() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare v jsonb := '[]'; r record; dg constant text := '۰۱۲۳۴۵۶۷۸۹'; u uuid := auth.uid(); today date := (now() at time zone 'Asia/Tehran')::date;
begin
  if u is null or not app_module_open('basicdesign') then return v; end if;
  for r in select w.cycle_id, w.due_on, w.added_at, w.lead, d.doc_no, d.title, c.rev, (select count(*) from ex_bd_reviewers o where o.cycle_id = w.cycle_id and o.id <> w.id) others,
      (select count(*) from ex_bd_reviewers o where o.cycle_id = w.cycle_id and o.id <> w.id and o.done_at is null and (o.due_on is null or o.due_on >= today)) waiting
    from ex_bd_reviewers w join ex_eng_doc_cycles c on c.id = w.cycle_id join ex_eng_docs d on d.id = c.doc_id where w.user_id = u and w.done_at is null and c.result = 'pending' order by w.due_on nulls last limit 25 loop
    v := v || jsonb_build_object('id', 'bd-rv-' || r.cycle_id || case when r.lead and r.others > 0 and r.waiting = 0 then '-merge' else '' end, 'source', 'engineering', 'module', 'basicdesign', 'severity', case when r.due_on < today then 'warn' else 'action' end,
      'title', case when r.lead and r.others > 0 and r.waiting = 0 then 'تجمیع نظرها — ' else 'بررسی مدرک ' end || r.doc_no || ' Rev ' || r.rev,
      'body', r.title || case when r.lead and r.others > 0 and r.waiting = 0 then '؛ بررسی کارشناسان پایان یافته است؛ نظرها را تجمیع و وضعیت را پیشنهاد کنید' when r.due_on < today then '؛ مهلت بررسی گذشته است' else '؛ نظر تخصصی شما خواسته شده است' end, 'at', r.added_at);
  end loop;
  -- every expert has finished: the status can be set
  for r in select c.id, d.doc_no, d.title, c.rev, max(w.done_at) at from ex_bd_reviewers w join ex_eng_doc_cycles c on c.id = w.cycle_id join ex_eng_docs d on d.id = c.doc_id
    where c.result = 'pending' and ex_bd_may_receive(c.project_id) group by 1, 2, 3, 4 having bool_and(w.done_at is not null) or bool_or(w.lead and w.done_at is not null) order by 5 limit 25 loop
    v := v || jsonb_build_object('id', 'bd-dn-' || r.id, 'source', 'engineering', 'module', 'basicdesign', 'severity', 'action', 'title', 'آمادهٔ تعیین وضعیت — ' || r.doc_no || ' Rev ' || r.rev, 'body', r.title || '؛ بررسی کارشناسان کامل شده است', 'at', r.at);
  end loop;
  for r in select k.project_id, d.id, d.doc_no, d.title, max(k.answered_at) at, count(*) filter (where k.status = 'answered') ans, count(*) filter (where k.status = 'answered' and k.author = u) mine, count(*) filter (where k.status in ('open', 'reopened')) opn, count(*) filter (where k.status in ('open', 'reopened') and k.due_on < today) late,
      ex_bd_can_approve(k.project_id) appr, ex_bd_can_write(k.project_id) and (ex_bd_may_issue(k.project_id) or not exists (select 1 from ex_bd_experts e where e.project_id = k.project_id and e.side = 'designer' and e.user_id = u)
        or ex_bd_owner(d.id) = u or bool_or(k.status in ('open', 'reopened') and exists (select 1 from ex_bd_experts e where e.project_id = k.project_id and e.side = 'designer' and e.user_id = u and e.discipline = k.discipline))) wr
    from ex_bd_comments k join ex_eng_docs d on d.id = k.doc_id where k.parent_id is null and k.status in ('open', 'reopened', 'answered') and (k.author = u or ex_bd_can_approve(k.project_id) or ex_bd_can_write(k.project_id)) group by 1, 2, 3, 4 order by 5 desc nulls last limit 60 loop
    if (r.appr and r.ans > 0) or r.mine > 0 then v := v || jsonb_build_object('id', 'bd-an-' || r.id || '-' || r.ans, 'source', 'engineering', 'module', 'basicdesign', 'severity', 'action', 'title', 'پاسخ مشاور — ' || r.doc_no, 'body', translate((case when r.appr then r.ans else r.mine end)::text, '0123456789', dg) || ' پاسخ منتظر بررسی و بستن کامنت است', 'at', r.at);
    elsif r.wr and r.opn > 0 then v := v || jsonb_build_object('id', 'bd-cm-' || r.id || '-' || r.opn, 'source', 'engineering', 'module', 'basicdesign', 'severity', case when r.late > 0 then 'warn' else 'action' end, 'title', 'کامنت‌های کارفرما — ' || r.doc_no,
      'body', translate(r.opn::text, '0123456789', dg) || ' کامنت منتظر پاسخ شماست' || case when r.late > 0 then '؛ ' || translate(r.late::text, '0123456789', dg) || ' مورد از مهلت گذشته' else '' end, 'at', now()); end if;
  end loop;
  -- all answered: the expert uploads the next revision; uploaded: the project manager sends it
  if exists (select 1 from ex_bd_experts where side = 'designer' and user_id = u) or exists (select 1 from ex_bd_owners where user_id = u) then for r in select d.id, d.doc_no, d.title, c.result_on from ex_eng_docs d join lateral (select * from ex_eng_doc_cycles x where x.doc_id = d.id and x.result <> 'withdrawn' order by x.seq desc limit 1) c on true
    where d.stream = 'basic' and d.list_weight is not null and c.result in ('commented', 'rejected', 'approved_as_noted') and ex_bd_can_write(d.project_id) and ex_bd_owner(d.id) = u and ex_bd_unanswered(d.id) = 0 and not exists (select 1 from ex_bd_ready y where y.doc_id = d.id) limit 25 loop
    v := v || jsonb_build_object('id', 'bd-up-' || r.id || '-' || r.result_on, 'source', 'engineering', 'module', 'basicdesign', 'severity', 'action', 'title', 'بارگذاری ویرایش تازه — ' || r.doc_no, 'body', r.title || '؛ کامنت بی‌پاسخی نمانده است', 'at', now());
  end loop; end if;
  for r in select y.project_id, count(*) n, max(y.at) at, coalesce(p.short_name, p.official_name, '') pname from ex_bd_ready y left join master_projects p on p.id = y.project_id where ex_bd_may_issue(y.project_id) group by y.project_id, p.short_name, p.official_name loop
    v := v || jsonb_build_object('id', 'bd-rd-' || r.project_id || '-' || r.n, 'source', 'engineering', 'module', 'basicdesign', 'severity', 'action', 'title', 'مدارک آمادهٔ ارسال — ' || r.pname, 'body', translate(r.n::text, '0123456789', dg) || ' مدرک را کارشناسان بارگذاری کرده‌اند و منتظر ترانسمیتال است', 'at', r.at);
  end loop;
  return v;
end $f$;
revoke all on function public.ex_bd_named(uuid, text), public.ex_bd_holds(uuid, text), public.ex_bd_add_days(uuid, date, int) from public, anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['ex_bd_routing(uuid)', 'ex_bd_experts_save(uuid,text,jsonb)', 'ex_bd_route_save(uuid,text,text[])', 'ex_bd_owner_set(uuid,uuid)', 'ex_bd_ready_set(uuid,jsonb)', 'ex_bd_sign_mine(text,uuid)', 'ex_bd_paper_signs(uuid)', 'ex_bd_route_again(uuid)',
    'ex_bd_reviewer_set(uuid,uuid,text,text,date,text,text,boolean)', 'ex_bd_may_issue(uuid)', 'ex_bd_may_receive(uuid)', 'ex_bd_is_lead(uuid)', 'ex_bd_review_notices()'] loop
    execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
