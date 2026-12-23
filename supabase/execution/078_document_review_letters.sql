-- execution/078: document review, second part.
--   ex_bd_comment_places  where a comment of an earlier revision stands in a later one — only as a person has confirmed it
--   ex_bd_letters         the cover letters of a review round: draft (employer only) → issued (locked, seen by the designer) → void
-- Needs 076. Idempotent. Rollback: rollback/execution_078_rollback.sql
create table if not exists ex_bd_comment_places (
  comment_id uuid not null references ex_bd_comments(id) on delete cascade, cycle_id uuid not null references ex_eng_doc_cycles(id) on delete cascade,
  project_id uuid not null references master_projects(id) on delete cascade,
  state text not null check (state in ('placed', 'gone')), page int, shape text, geom jsonb,
  by uuid default auth.uid(), by_name text not null default '', at timestamptz not null default now(),
  primary key (comment_id, cycle_id), check ((state = 'placed') = (page is not null and shape is not null and jsonb_typeof(geom) = 'array'))
);
create index if not exists ex_bd_comment_places_project on ex_bd_comment_places (project_id);
create table if not exists ex_bd_letters (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references master_projects(id) on delete cascade,
  cycle_id uuid not null references ex_eng_doc_cycles(id) on delete cascade, doc_id uuid not null references ex_eng_docs(id) on delete cascade,
  lang text not null default 'fa' check (lang in ('fa', 'en', 'both')), letter_no text not null default '', letter_date date, recipient text not null default '', subject text not null default '', body text not null default '',
  signer_name text not null default '', signer_title text not null default '', reply_by date, comment_ids uuid[] not null default '{}', attachments jsonb not null default '[]',
  status text not null default 'draft' check (status in ('draft', 'issued', 'void')), file_path text, file_name text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), issued_by uuid, issued_at timestamptz, log jsonb not null default '[]'
);
create index if not exists ex_bd_letters_project on ex_bd_letters (project_id, cycle_id);
create unique index if not exists ex_bd_letters_no on ex_bd_letters (project_id, letter_no) where status = 'issued';

alter table ex_bd_comment_places enable row level security;
alter table ex_bd_letters enable row level security;
do $$ declare t text; begin
  foreach t in array array['ex_bd_comment_places', 'ex_bd_letters'] loop
    execute format('drop policy if exists app_module_gate on %I', t);
    execute format('create policy app_module_gate on %I as restrictive for all to authenticated using ((select public.app_module_open(''basicdesign''))) with check ((select public.app_module_open(''basicdesign'')))', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select on %I to authenticated', t);
  end loop;
end $$;
drop policy if exists ex_bd_comment_places_read on ex_bd_comment_places;
create policy ex_bd_comment_places_read on ex_bd_comment_places for select to authenticated using (ex_can_view(project_id) and exists (select 1 from ex_bd_comments k where k.id = comment_id));
drop policy if exists ex_bd_letters_read on ex_bd_letters;
create policy ex_bd_letters_read on ex_bd_letters for select to authenticated using (ex_can_view(project_id) and (status = 'issued' or ex_bd_can_approve(project_id)));

create or replace function public.ex_bd_comment_place(p_id uuid, p_cycle uuid, p_state text, p_page int default null, p_shape text default null, p_geom jsonb default null) returns void language plpgsql security definer set search_path to 'public' as $f$
declare k ex_bd_comments; c ex_eng_doc_cycles;
begin
  select * into k from ex_bd_comments where id = p_id and parent_id is null and sent_at is not null;
  select * into c from ex_eng_doc_cycles where id = p_cycle;
  if k.id is null or c.id is null or c.doc_id <> k.doc_id or c.id = k.cycle_id then raise exception 'not_found'; end if;
  perform ex_bd_begin(k.project_id);
  if not (ex_bd_can_approve(k.project_id) or ex_bd_is_reviewer(p_cycle)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_state = 'none' then delete from ex_bd_comment_places where comment_id = p_id and cycle_id = p_cycle;
  else
    if p_state not in ('placed', 'gone') or (p_state = 'placed' and (coalesce(p_page, 0) < 1 or p_shape not in ('point', 'note', 'highlight', 'box', 'cloud', 'arrow', 'pen') or pg_column_size(p_geom) > 60000)) then raise exception 'محل کامنت درست نیست.'; end if;
    insert into ex_bd_comment_places (comment_id, cycle_id, project_id, state, page, shape, geom, by_name) values (p_id, p_cycle, k.project_id, p_state, case when p_state = 'placed' then p_page end, case when p_state = 'placed' then p_shape end, case when p_state = 'placed' then p_geom end, ex_bd_me())
      on conflict (comment_id, cycle_id) do update set state = excluded.state, page = excluded.page, shape = excluded.shape, geom = excluded.geom, by = auth.uid(), by_name = excluded.by_name, at = now();
  end if;
  insert into ex_bd_comment_log (comment_id, project_id, by, name, act, note) values (p_id, k.project_id, auth.uid(), ex_bd_me(), 'place', 'Rev ' || c.rev || case p_state when 'gone' then ' — در این ویرایش وجود ندارد' when 'none' then ' — محل برداشته شد' else ' — صفحهٔ ' || p_page end);
end $f$;

create or replace function public.ex_bd_letter_save(p_cycle uuid, p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare c ex_eng_doc_cycles; l ex_bd_letters; x ex_bd_letters := jsonb_populate_record(null::ex_bd_letters, p); v uuid := p_id;
begin
  select * into c from ex_eng_doc_cycles where id = p_cycle and transmittal_id is not null;
  if c.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(c.project_id);
  if not ex_bd_can_approve(c.project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v is null then insert into ex_bd_letters (project_id, cycle_id, doc_id, log) values (c.project_id, p_cycle, c.doc_id, ex_bd_log('create', '')) returning id into v; end if;
  select * into l from ex_bd_letters where id = v and cycle_id = p_cycle;
  if l.id is null then raise exception 'not_found'; end if;
  if l.status <> 'draft' then raise exception 'نامهٔ صادرشده تغییر نمی‌کند؛ آن را باطل و نامهٔ تازه‌ای تهیه کنید.'; end if;
  if length(coalesce(x.body, '')) > 20000 then raise exception 'متن نامه بیش از اندازه بلند است.'; end if;
  if exists (select 1 from unnest(x.comment_ids) i where not exists (select 1 from ex_bd_comments k where k.id = i and k.doc_id = c.doc_id and k.parent_id is null)) then raise exception 'کامنت انتخاب‌شده در این مدرک نیست.'; end if;
  update ex_bd_letters set lang = coalesce(x.lang, 'fa'), letter_no = coalesce(btrim(x.letter_no), ''), letter_date = x.letter_date, recipient = coalesce(btrim(x.recipient), ''), subject = coalesce(btrim(x.subject), ''), body = coalesce(x.body, ''),
    signer_name = coalesce(btrim(x.signer_name), ''), signer_title = coalesce(btrim(x.signer_title), ''), reply_by = x.reply_by, comment_ids = coalesce(x.comment_ids, '{}'), attachments = coalesce(x.attachments, '[]'), updated_at = now() where id = v;
  return v;
end $f$;
create or replace function public.ex_bd_letter_act(p_id uuid, p_act text, p_note text default '', p_file_path text default null, p_file_name text default null) returns void language plpgsql security definer set search_path to 'public' as $f$
declare l ex_bd_letters;
begin
  select * into l from ex_bd_letters where id = p_id;
  if l.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(l.project_id);
  select * into l from ex_bd_letters where id = p_id;
  if not ex_bd_can_approve(l.project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_act = 'issue' and l.status = 'draft' then
    if l.letter_no = '' or l.letter_date is null then raise exception 'شماره و تاریخ نامه را وارد کنید.'; end if;
    if l.recipient = '' or l.subject = '' or btrim(l.body) = '' or l.signer_name = '' then raise exception 'گیرنده، موضوع، متن و امضاکنندهٔ نامه لازم است.'; end if;
    if exists (select 1 from ex_eng_doc_cycles where id = l.cycle_id and result = 'pending') then raise exception 'ابتدا وضعیت مدرک را ثبت کنید؛ کامنت‌ها با آن برای مشاور ارسال می‌شوند.'; end if;
    if exists (select 1 from ex_bd_comments k where k.id = any (l.comment_ids) and k.sent_at is null) then raise exception 'یکی از کامنت‌های نامه برای مشاور ارسال نشده است.'; end if;
    if exists (select 1 from ex_bd_letters where project_id = l.project_id and letter_no = l.letter_no and status = 'issued') then raise exception 'نامهٔ دیگری با این شماره صادر شده است.'; end if;
    if p_file_path is null or not ex_bd_file_ok(l.project_id, p_file_path) then raise exception 'فایل نامه بارگذاری نشده است.'; end if;
    update ex_bd_letters set status = 'issued', issued_at = now(), issued_by = auth.uid(), file_path = p_file_path, file_name = p_file_name, log = log || ex_bd_log('issue', l.letter_no) where id = p_id;
  elsif p_act = 'void' and l.status = 'issued' then
    if coalesce(btrim(p_note), '') = '' then raise exception 'دلیل ابطال نامه را بنویسید.'; end if;
    update ex_bd_letters set status = 'void', log = log || ex_bd_log('void', p_note) where id = p_id;
  elsif p_act = 'delete' and l.status = 'draft' then delete from ex_bd_letters where id = p_id;
  else raise exception 'این کار در وضعیت فعلی نامه ممکن نیست.';
  end if;
end $f$;
do $$ declare s text; begin
  foreach s in array array['ex_bd_comment_place(uuid,uuid,text,int,text,jsonb)', 'ex_bd_letter_save(uuid,uuid,jsonb)', 'ex_bd_letter_act(uuid,text,text,text,text)'] loop
    execute format('revoke all on function public.%s from public, anon', s);
    execute format('grant execute on function public.%s to authenticated', s);
  end loop;
end $$;
notify pgrst, 'reload schema';
