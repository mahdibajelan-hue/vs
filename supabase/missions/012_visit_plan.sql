-- 012 — the visit plan («برنامهٔ بازدید»): every mission is planned as stations of a visit (what, which day, about what
-- time, how long), each with a short guide and a checklist of what to look at. The plan is the backbone of the trip:
-- the morning brief and the nightly report follow it (next steps), and the final report is built from it.
--   * ms_plan_templates: ready stations per discipline, written here once; the heads of each field (template owners,
--     the system admin, or anyone with «configure» on the missions module) add, remove and edit them afterwards.
--   * ms_plan_items: the mission's own plan. The applicant writes it with the request; the executive may add stations
--     while approving; during the trip the team (applicant + companions with an account) follows and adjusts it.
--   * A mission cannot leave draft without at least one station (mandatory for every visit).
--   * ms_is_participant: a companion with an account sees the plan of the trip they are on (the team follows one shared plan).
-- Idempotent. Rollback: rollback/missions_012_rollback.sql (in supabase/execution/rollback).

create table if not exists ms_plan_templates (
  key text primary key,
  discipline text not null default '',
  visit_types text[] not null default '{}',
  title text not null,
  description text not null default '',
  stations jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  sort integer not null default 0,
  owner_ids uuid[] not null default '{}',
  updated_by uuid references profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table ms_plan_templates enable row level security;

create or replace function ms_can_edit_template(p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (is_admin_user() or rasta_has_permission(auth.uid(), 'missions', 'configure')
    or exists (select 1 from ms_plan_templates t where t.key = p_key and auth.uid() = any (t.owner_ids)));
$$;
revoke all on function ms_can_edit_template(text) from public, anon;
grant execute on function ms_can_edit_template(text) to authenticated;

drop policy if exists ms_plan_templates_sel on ms_plan_templates;
create policy ms_plan_templates_sel on ms_plan_templates for select to authenticated using (true);
drop policy if exists ms_plan_templates_ins on ms_plan_templates;
create policy ms_plan_templates_ins on ms_plan_templates for insert to authenticated
  with check (is_admin_user() or rasta_has_permission(auth.uid(), 'missions', 'configure'));
drop policy if exists ms_plan_templates_upd on ms_plan_templates;
create policy ms_plan_templates_upd on ms_plan_templates for update to authenticated
  using (ms_can_edit_template(key)) with check (ms_can_edit_template(key));
drop policy if exists ms_plan_templates_del on ms_plan_templates;
create policy ms_plan_templates_del on ms_plan_templates for delete to authenticated
  using (is_admin_user() or rasta_has_permission(auth.uid(), 'missions', 'configure'));
grant select, insert, update, delete on ms_plan_templates to authenticated;

create table if not exists ms_plan_items (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references ms_missions (id) on delete cascade,
  position integer not null default 0,
  day date not null,
  start_time text not null default '',
  minutes integer not null default 60 check (minutes between 5 and 720),
  title text not null,
  station_key text not null default '',
  template_key text not null default '',
  guidance text not null default '',
  checklist jsonb not null default '[]'::jsonb,
  evidence text[] not null default '{}',
  status text not null default 'planned' check (status in ('planned', 'done', 'partial', 'not_done', 'skipped')),
  note text not null default '',
  done_at timestamptz,
  done_by uuid references profiles (id) on delete set null,
  added_on_trip boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_ms_plan_items_mission on ms_plan_items (mission_id, day, position);
alter table ms_plan_items enable row level security;

create or replace function ms_is_participant(p_mission uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from ms_participants p where p.mission_id = p_mission and p.user_id = auth.uid());
$$;
revoke all on function ms_is_participant(uuid) from public, anon;
grant execute on function ms_is_participant(uuid) to authenticated;

drop policy if exists ms_plan_items_sel on ms_plan_items;
create policy ms_plan_items_sel on ms_plan_items for select to authenticated using (ms_can_view(mission_id) or ms_is_participant(mission_id));
grant select on ms_plan_items to authenticated;

-- who may change the plan's stations: the applicant while the request is open, the executive / managers, and during the
-- trip the whole team (a plan is followed, not frozen)
create or replace function ms_can_plan(p_mission uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select ms_can_edit_request(p_mission) or exists (
    select 1 from ms_missions m where m.id = p_mission and m.status in ('ticketing', 'approved', 'debrief', 'revision_requested')
      and (m.requester_id = auth.uid() or m.approver_id = auth.uid() or ms_is_participant(p_mission)));
$$;
revoke all on function ms_can_plan(uuid) from public, anon;
grant execute on function ms_can_plan(uuid) to authenticated;

-- the whole plan in one call: rows of p_items with an id are updated (their status and checklist answers kept), the
-- others added; stations left out are removed
create or replace function ms_save_plan(p_mission uuid, p_items jsonb) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare m ms_missions; it jsonb; n int := 0; keep uuid[] := '{}'; v_id uuid; v_day date; trip boolean;
begin
  select * into m from ms_missions where id = p_mission;
  if not found then raise exception 'mission_not_found'; end if;
  if not ms_can_plan(p_mission) then raise exception 'not_allowed' using errcode = '42501'; end if;
  trip := m.status in ('ticketing', 'approved', 'debrief', 'revision_requested');
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if btrim(coalesce(it->>'title', '')) = '' then continue; end if;
    v_day := nullif(it->>'day', '')::date;
    if v_day is null or v_day < m.start_date or v_day > m.end_date then v_day := m.start_date; end if;
    v_id := nullif(it->>'id', '')::uuid;
    if v_id is not null and exists (select 1 from ms_plan_items where id = v_id and mission_id = p_mission) then
      update ms_plan_items set position = n, day = v_day, start_time = coalesce(it->>'startTime', ''), minutes = greatest(5, least(720, coalesce((it->>'minutes')::int, 60))),
        title = left(btrim(it->>'title'), 200), guidance = coalesce(it->>'guidance', ''),
        checklist = case when jsonb_typeof(it->'checklist') = 'array' then it->'checklist' else checklist end,
        evidence = coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(it->'evidence') = 'array' then it->'evidence' else '[]'::jsonb end)), '{}'),
        updated_at = now()
      where id = v_id;
    else
      insert into ms_plan_items (mission_id, position, day, start_time, minutes, title, station_key, template_key, guidance, checklist, evidence, added_on_trip)
      values (p_mission, n, v_day, coalesce(it->>'startTime', ''), greatest(5, least(720, coalesce((it->>'minutes')::int, 60))), left(btrim(it->>'title'), 200),
              coalesce(it->>'stationKey', ''), coalesce(it->>'templateKey', ''), coalesce(it->>'guidance', ''),
              case when jsonb_typeof(it->'checklist') = 'array' then it->'checklist' else '[]'::jsonb end,
              coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(it->'evidence') = 'array' then it->'evidence' else '[]'::jsonb end)), '{}'), trip)
      returning id into v_id;
    end if;
    keep := keep || v_id; n := n + 1;
  end loop;
  delete from ms_plan_items where mission_id = p_mission and not (id = any (keep));
  return n;
end $$;
revoke all on function ms_save_plan(uuid, jsonb) from public, anon;
grant execute on function ms_save_plan(uuid, jsonb) to authenticated;

-- one station's result (used by the nightly report, in the app and in Bale): status, note and checklist answers
create or replace function ms_plan_item_result(p_item uuid, p_status text, p_note text default null, p_checklist jsonb default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare it ms_plan_items;
begin
  select * into it from ms_plan_items where id = p_item;
  if not found then raise exception 'item_not_found'; end if;
  if not ms_can_plan(it.mission_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_status not in ('planned', 'done', 'partial', 'not_done', 'skipped') then raise exception 'bad_status'; end if;
  update ms_plan_items set status = p_status, note = coalesce(p_note, note),
    checklist = case when jsonb_typeof(p_checklist) = 'array' then p_checklist else checklist end,
    done_at = case when p_status in ('done', 'partial', 'not_done', 'skipped') then now() else null end,
    done_by = case when p_status = 'planned' then null else auth.uid() end, updated_at = now()
  where id = p_item;
end $$;
revoke all on function ms_plan_item_result(uuid, text, text, jsonb) from public, anon;
grant execute on function ms_plan_item_result(uuid, text, text, jsonb) to authenticated;

-- every visit is planned: the request leaves draft only with at least one station
create or replace function ms_require_plan() returns trigger language plpgsql as $$
begin
  if old.status in ('draft', 'returned') and new.status not in ('draft', 'returned', 'cancelled', 'rejected')
     and not exists (select 1 from ms_plan_items where mission_id = new.id) then
    raise exception 'visit_plan_required';
  end if;
  return new;
end $$;
drop trigger if exists ms_require_plan on ms_missions;
create trigger ms_require_plan before update of status on ms_missions for each row execute function ms_require_plan();

-- the templates written for each field (kept as they are once someone edited them)
insert into ms_plan_templates (key, discipline, visit_types, title, description, stations, sort) values
  ('hse', 'hse', '{hse_audit}', 'بازدید HSE (ایمنی، بهداشت و محیط‌زیست)', 'کارگاه، انبار، کمپ، بهداری و آمادگی اضطراری', $j$[{"key": "kickoff", "title": "جلسهٔ شروع با مسئول HSE پیمانکار", "minutes": 30, "guidance": "هدف بازدید و برنامهٔ روز را بگویید و افراد همراه را مشخص کنید؛ موارد باز قبلی را یادآوری کنید.", "checklist": ["برنامهٔ بازدید و افراد همراه هماهنگ شد", "موارد باز بازدید قبلی مرور شد", "مدارک لازم برای ارائه در طول بازدید خواسته شد"], "evidence": []}, {"key": "work_fronts", "title": "بازدید جبهه‌های کاری", "minutes": 90, "guidance": "از خطرناک‌ترین فعالیت روز شروع کنید (کار در ارتفاع، حفاری، جوشکاری، بالابری).", "checklist": ["استفاده از تجهیزات حفاظت فردی (کلاه، کفش، دستکش، کمربند ایمنی)", "حفاظ و علائم هشدار ترانشه‌ها و گودها", "ایمنی بالابری و جرثقیل (اپراتور مجاز، بازرسی روزانه)", "ایمنی جوشکاری و برش (کپسول، شعله‌گیر، پتوی نسوز)", "نظم و پاکیزگی محیط کار"], "evidence": ["عکس از هر عدم‌رعایت ایمنی"]}, {"key": "permits", "title": "مجوزهای کار و جلسهٔ ایمنی صبحگاهی", "minutes": 30, "guidance": "چند مجوز کار همان روز را با کار در حال اجرا تطبیق دهید.", "checklist": ["مجوز کار برای کارهای پرخطر صادر و امضا شده", "جلسهٔ ایمنی صبحگاهی (Toolbox) برگزار و ثبت شده", "ارزیابی ریسک فعالیت‌ها به‌روز است"], "evidence": ["عکس یک مجوز کار"]}, {"key": "warehouse", "title": "انبار و مواد خطرناک", "minutes": 45, "guidance": "چیدمان، برچسب‌گذاری و دسترسی به مواد خطرناک را ببینید.", "checklist": ["مواد خطرناک جدا و با برچسب و برگهٔ ایمنی (MSDS) نگهداری می‌شود", "کپسول‌های گاز ایستاده و مهارشده‌اند", "مسیرهای عبور و خروج انبار باز است", "تجهیزات اطفای انبار شارژ و در دسترس است"], "evidence": ["عکس محل نگهداری مواد خطرناک"]}, {"key": "camp", "title": "کمپ و خوابگاه‌ها", "minutes": 45, "guidance": "بهداشت، ایمنی برق و تهویهٔ اتاق‌ها را ببینید.", "checklist": ["نظافت و بهداشت اتاق‌ها و سرویس‌های بهداشتی", "ایمنی برق (سیم‌کشی، وسایل گرمایشی)", "تراکم نفرات در اتاق‌ها مناسب است", "آب آشامیدنی سالم و دارای آزمایش"], "evidence": ["عکس خوابگاه و سرویس بهداشتی"]}, {"key": "canteen", "title": "آشپزخانه و غذاخوری", "minutes": 30, "guidance": "بهداشت تهیه و نگهداری غذا را ببینید.", "checklist": ["کارت بهداشت کارکنان آشپزخانه", "یخچال و انبار مواد غذایی (دما، تاریخ انقضا)", "نظافت محیط و ظروف"], "evidence": ["عکس آشپزخانه"]}, {"key": "clinic", "title": "بهداری و آمبولانس", "minutes": 30, "guidance": "آمادگی واقعی برای حادثه را بسنجید، نه فقط وجود تجهیزات.", "checklist": ["آمبولانس آماده و راننده در دسترس است", "تاریخ انقضای داروها و کپسول اکسیژن", "دفتر ثبت مراجعات و حوادث", "شماره‌های تماس اضطراری روی تابلو"], "evidence": ["عکس آمبولانس", "عکس قفسهٔ داروها"]}, {"key": "emergency", "title": "آمادگی اضطراری و اطفای حریق", "minutes": 30, "guidance": "آخرین مانور و آمادگی تیم واکنش را بپرسید.", "checklist": ["آخرین مانور اضطراری و گزارش آن", "کپسول‌ها و تجهیزات اطفا شارژ و برچسب‌دار", "مسیرهای تخلیه و نقطهٔ تجمع مشخص است", "آمار حوادث و شبه‌حادثه‌های ماه اخیر"], "evidence": []}, {"key": "closing", "title": "جلسهٔ جمع‌بندی و صورتجلسه", "minutes": 45, "guidance": "یافته‌های مهم را همان‌جا بگویید، برای هر کدام مسئول و مهلت بگیرید و صورتجلسه را امضا کنید.", "checklist": ["یافته‌های مهم به طرف مقابل اعلام شد", "برای هر اقدام مسئول و مهلت تعیین شد", "صورتجلسه تهیه و امضا شد"], "evidence": ["عکس یا اسکن صورتجلسهٔ امضاشده"]}]$j$::jsonb, 10),
  ('quality', 'quality', '{quality_audit}', 'بازدید کیفیت (QA/QC)', 'ITP، آزمایشگاه، مصالح ورودی، جوش و NCRها', $j$[{"key": "kickoff", "title": "جلسهٔ شروع با مسئول کنترل کیفیت", "minutes": 30, "guidance": "هدف بازدید و برنامهٔ روز را بگویید و افراد همراه را مشخص کنید؛ موارد باز قبلی را یادآوری کنید.", "checklist": ["برنامهٔ بازدید و افراد همراه هماهنگ شد", "موارد باز بازدید قبلی مرور شد", "مدارک لازم برای ارائه در طول بازدید خواسته شد"], "evidence": []}, {"key": "itp", "title": "مرور ITP و مدارک کیفی", "minutes": 60, "guidance": "چند فعالیت در حال اجرا را با ITP و نقاط توقف/شاهد تطبیق دهید.", "checklist": ["ITP فعالیت‌های جاری تأییدشده و به‌روز است", "نقاط توقف و شاهد (Hold/Witness) رعایت شده", "گزارش‌های بازرسی امضاشده و بایگانی شده‌اند", "دستورالعمل‌های جوشکاری (WPS/PQR) تأییدشده است"], "evidence": ["عکس یک فرم بازرسی تکمیل‌شده"]}, {"key": "lab", "title": "آزمایشگاه", "minutes": 45, "guidance": "کالیبراسیون و سوابق آزمون‌ها را ببینید.", "checklist": ["گواهی کالیبراسیون تجهیزات معتبر است", "نمونه‌گیری و آزمون‌ها طبق برنامه انجام می‌شود", "نتایج آزمون‌ها ثبت و قابل ردیابی است"], "evidence": []}, {"key": "materials", "title": "مصالح و تجهیزات ورودی", "minutes": 45, "guidance": "گواهی مواد را با کالای موجود در انبار تطبیق دهید.", "checklist": ["گواهی مواد (MTC) با شمارهٔ ذوب روی کالا مطابقت دارد", "بازرسی ورود کالا انجام و ثبت شده", "کالای مردود یا مشکوک جدا و برچسب‌گذاری شده", "شرایط نگهداری (رطوبت، پوشش، نگهدارنده‌ها)"], "evidence": ["عکس برچسب یا شمارهٔ ذوب"]}, {"key": "welding", "title": "جوشکاری و آزمون‌های غیرمخرب", "minutes": 60, "guidance": "چند جوش را با گزارش‌های رادیوگرافی و صلاحیت جوشکار تطبیق دهید.", "checklist": ["صلاحیت جوشکاران (WQT) معتبر است", "درصد رادیوگرافی و نرخ تعمیر جوش", "شرایط الکترود (خشک‌کن، نگهداری)", "ظاهر جوش و پوشش سرجوش‌ها"], "evidence": ["عکس از جوش یا فیلم مردود"]}, {"key": "ncr", "title": "عدم‌انطباق‌ها (NCR) و اقدامات اصلاحی", "minutes": 45, "guidance": "NCRهای باز و قدیمی را با علت و مهلت بررسی کنید.", "checklist": ["NCRهای باز با علت، اقدام و مهلت مشخص‌اند", "NCRهای تکرارشونده و علت ریشه‌ای", "اقدامات اصلاحی بسته‌شده راستی‌آزمایی شده‌اند"], "evidence": []}, {"key": "closing", "title": "جلسهٔ جمع‌بندی و صورتجلسه", "minutes": 45, "guidance": "یافته‌های مهم را همان‌جا بگویید، برای هر کدام مسئول و مهلت بگیرید و صورتجلسه را امضا کنید.", "checklist": ["یافته‌های مهم به طرف مقابل اعلام شد", "برای هر اقدام مسئول و مهلت تعیین شد", "صورتجلسه تهیه و امضا شد"], "evidence": ["عکس یا اسکن صورتجلسهٔ امضاشده"]}]$j$::jsonb, 20),
  ('general', 'general', '{progress_review,construction_supervision,commissioning,other}', 'بازدید پیشرفت و اجرا', 'برنامه و پیشرفت، جبهه‌های کاری، منابع و جمع‌بندی', $j$[{"key": "kickoff", "title": "جلسهٔ شروع با مدیر پروژهٔ پیمانکار", "minutes": 30, "guidance": "هدف بازدید و برنامهٔ روز را بگویید و افراد همراه را مشخص کنید؛ موارد باز قبلی را یادآوری کنید.", "checklist": ["برنامهٔ بازدید و افراد همراه هماهنگ شد", "موارد باز بازدید قبلی مرور شد", "مدارک لازم برای ارائه در طول بازدید خواسته شد"], "evidence": []}, {"key": "schedule", "title": "مرور برنامه و پیشرفت", "minutes": 60, "guidance": "پیشرفت واقعی را با برنامهٔ مصوب و مسیر بحرانی مقایسه کنید.", "checklist": ["پیشرفت واقعی و برنامه‌ای همین تاریخ", "فعالیت‌های مسیر بحرانی و میزان انحراف", "برنامهٔ جبرانی برای فعالیت‌های عقب‌افتاده", "پیش‌بینی تاریخ پایان"], "evidence": ["عکس یا فایل گزارش پیشرفت"]}, {"key": "work_fronts", "title": "بازدید جبهه‌های کاری", "minutes": 120, "guidance": "از جبهه‌ای شروع کنید که بیشترین عقب‌ماندگی را دارد.", "checklist": ["جبهه‌های کاری فعال و تعداد نفرات هر جبهه", "موانع اجرایی (دسترسی، مجوز، معارض، هوا)", "کیفیت ظاهری کار انجام‌شده", "رعایت کلی ایمنی در محل"], "evidence": ["عکس از هر جبهه کاری", "عکس از هر مانع اجرایی"]}, {"key": "resources", "title": "منابع: نیرو، ماشین‌آلات و مصالح", "minutes": 45, "guidance": "منابع موجود را با منابع لازم برای برنامهٔ ماه آینده مقایسه کنید.", "checklist": ["تعداد نیروی ماهر و ساده نسبت به برنامه", "ماشین‌آلات فعال، خراب و کسری", "موجودی مصالح کلیدی و کمبودها"], "evidence": []}, {"key": "hse_quick", "title": "نگاه کوتاه ایمنی", "minutes": 20, "guidance": "فقط موارد آشکار را ثبت کنید؛ بازدید کامل HSE جداست.", "checklist": ["استفاده از تجهیزات حفاظت فردی", "حفاظ ترانشه‌ها و علائم هشدار", "حادثه یا شبه‌حادثهٔ اخیر"], "evidence": []}, {"key": "closing", "title": "جلسهٔ جمع‌بندی و صورتجلسه", "minutes": 45, "guidance": "یافته‌های مهم را همان‌جا بگویید، برای هر کدام مسئول و مهلت بگیرید و صورتجلسه را امضا کنید.", "checklist": ["یافته‌های مهم به طرف مقابل اعلام شد", "برای هر اقدام مسئول و مهلت تعیین شد", "صورتجلسه تهیه و امضا شد"], "evidence": ["عکس یا اسکن صورتجلسهٔ امضاشده"]}]$j$::jsonb, 30),
  ('engineering', 'engineering', '{engineering}', 'بازدید مهندسی و طراحی', 'مدارک، تغییرات طراحی و هماهنگی با اجرا', $j$[{"key": "kickoff", "title": "جلسهٔ شروع با مدیر مهندسی", "minutes": 30, "guidance": "هدف بازدید و برنامهٔ روز را بگویید و افراد همراه را مشخص کنید؛ موارد باز قبلی را یادآوری کنید.", "checklist": ["برنامهٔ بازدید و افراد همراه هماهنگ شد", "موارد باز بازدید قبلی مرور شد", "مدارک لازم برای ارائه در طول بازدید خواسته شد"], "evidence": []}, {"key": "documents", "title": "وضعیت مدارک مهندسی", "minutes": 60, "guidance": "مدارک منتظر تأیید و مدارک مورد نیاز اجرا را تطبیق دهید.", "checklist": ["مدارک منتظر تأیید و مدت انتظار", "مدارک IFC لازم برای جبهه‌های کاری بعدی", "مدارک برگشتی و علت برگشت"], "evidence": []}, {"key": "changes", "title": "تغییرات طراحی و پرسش‌های فنی", "minutes": 60, "guidance": "اثر هر تغییر بر خرید و اجرا را بپرسید.", "checklist": ["تغییرات طراحی باز و اثر آن بر خرید و اجرا", "پرسش‌های فنی (TQ) بی‌پاسخ", "تعارض نقشه‌ها با شرایط کارگاه"], "evidence": []}, {"key": "site_interface", "title": "بازدید کارگاه از دید مهندسی", "minutes": 60, "guidance": "اجرای چند جزئیات حساس را با نقشهٔ آخرین ویرایش تطبیق دهید.", "checklist": ["اجرا با آخرین ویرایش نقشه مطابق است", "نقشه‌های As-Built در حال تهیه است", "مشکل فنی گزارش‌شده توسط اجرا"], "evidence": ["عکس از مغایرت اجرا با نقشه"]}, {"key": "vendor_docs", "title": "مدارک سازندگان", "minutes": 45, "guidance": "مدارک سازندگان کالاهای مسیر بحرانی را بررسی کنید.", "checklist": ["مدارک سازندگان منتظر تأیید", "مدارکی که تولید را متوقف کرده"], "evidence": []}, {"key": "closing", "title": "جلسهٔ جمع‌بندی و صورتجلسه", "minutes": 45, "guidance": "یافته‌های مهم را همان‌جا بگویید، برای هر کدام مسئول و مهلت بگیرید و صورتجلسه را امضا کنید.", "checklist": ["یافته‌های مهم به طرف مقابل اعلام شد", "برای هر اقدام مسئول و مهلت تعیین شد", "صورتجلسه تهیه و امضا شد"], "evidence": ["عکس یا اسکن صورتجلسهٔ امضاشده"]}]$j$::jsonb, 40),
  ('procurement', 'procurement', '{procurement_expediting}', 'بازدید خرید و پیگیری ساخت (سازنده)', 'خط تولید، بازرسی، بسته‌بندی و تعهد تحویل', $j$[{"key": "kickoff", "title": "جلسهٔ شروع با مدیر پروژهٔ سازنده", "minutes": 30, "guidance": "هدف بازدید و برنامهٔ روز را بگویید و افراد همراه را مشخص کنید؛ موارد باز قبلی را یادآوری کنید.", "checklist": ["برنامهٔ بازدید و افراد همراه هماهنگ شد", "موارد باز بازدید قبلی مرور شد", "مدارک لازم برای ارائه در طول بازدید خواسته شد"], "evidence": []}, {"key": "production", "title": "بازدید خط تولید", "minutes": 90, "guidance": "مرحلهٔ واقعی ساخت هر قلم را با برنامهٔ سازنده مقایسه کنید.", "checklist": ["مرحلهٔ ساخت هر قلم کلیدی نسبت به برنامه", "تأمین مواد اولیه و قطعات وارداتی", "ظرفیت و نفرات خط تولید", "موانع تولید (مدرک، ارز، تأمین)"], "evidence": ["عکس از هر قلم کلیدی در خط تولید"]}, {"key": "inspection", "title": "بازرسی و آزمون (FAT)", "minutes": 60, "guidance": "برنامه و نتیجهٔ آزمون‌های کارخانه‌ای را ببینید.", "checklist": ["برنامهٔ بازرسی و آزمون‌های کارخانه‌ای", "نتایج آزمون‌های انجام‌شده", "عدم‌انطباق‌های باز سازنده"], "evidence": ["عکس یا گزارش آزمون"]}, {"key": "shipping", "title": "بسته‌بندی، حمل و ترخیص", "minutes": 45, "guidance": "آمادگی حمل و مدارک لازم را بررسی کنید.", "checklist": ["بسته‌بندی و نگهداری اقلام آماده", "برنامهٔ حمل و مجوزها", "مدارک ترخیص و گواهی‌ها"], "evidence": []}, {"key": "commitment", "title": "تعهد تاریخ تحویل", "minutes": 30, "guidance": "تاریخ تحویل را مکتوب بگیرید، نه شفاهی.", "checklist": ["تاریخ تحویل هر قلم به‌صورت مکتوب", "پیش‌شرط‌های سازنده برای تحقق تاریخ"], "evidence": ["عکس یا اسکن تعهد مکتوب"]}, {"key": "closing", "title": "جلسهٔ جمع‌بندی و صورتجلسه", "minutes": 45, "guidance": "یافته‌های مهم را همان‌جا بگویید، برای هر کدام مسئول و مهلت بگیرید و صورتجلسه را امضا کنید.", "checklist": ["یافته‌های مهم به طرف مقابل اعلام شد", "برای هر اقدام مسئول و مهلت تعیین شد", "صورتجلسه تهیه و امضا شد"], "evidence": ["عکس یا اسکن صورتجلسهٔ امضاشده"]}]$j$::jsonb, 50),
  ('legal', 'legal', '{client_meeting}', 'بازدید حقوقی و قراردادی', 'قرارداد و الحاقیه‌ها، ادعاها، ضمانت‌نامه‌ها و تطبیق', $j$[{"key": "kickoff", "title": "جلسهٔ شروع با مدیر قرارداد", "minutes": 30, "guidance": "هدف بازدید و برنامهٔ روز را بگویید و افراد همراه را مشخص کنید؛ موارد باز قبلی را یادآوری کنید.", "checklist": ["برنامهٔ بازدید و افراد همراه هماهنگ شد", "موارد باز بازدید قبلی مرور شد", "مدارک لازم برای ارائه در طول بازدید خواسته شد"], "evidence": []}, {"key": "contract", "title": "قرارداد، الحاقیه‌ها و تغییر دامنه", "minutes": 60, "guidance": "تغییرات منتظر امضا و اثر آن‌ها را بررسی کنید.", "checklist": ["الحاقیه‌ها و دستورکارهای منتظر امضا", "تغییر دامنهٔ کار بدون مبنای قراردادی", "مکاتبات رسمی لازم انجام شده"], "evidence": []}, {"key": "claims", "title": "ادعاها و اختلاف‌ها", "minutes": 60, "guidance": "ادعاهای مطرح یا در حال آماده‌سازی و مستندات آن‌ها را ببینید.", "checklist": ["ادعاهای مطرح‌شده و مبلغ و وضعیت آن‌ها", "رخدادهای مبنای تمدید مدت یا خسارت", "مستندسازی همزمان رخدادها"], "evidence": []}, {"key": "guarantees", "title": "ضمانت‌نامه‌ها و بیمه‌نامه‌ها", "minutes": 45, "guidance": "تاریخ انقضا و کفایت مبالغ را بررسی کنید.", "checklist": ["ضمانت‌نامه‌های نزدیک به انقضا", "بیمه‌نامه‌های تمام‌خطر و مسئولیت", "تمدیدهای لازم و مسئول آن"], "evidence": []}, {"key": "compliance", "title": "تطبیق با قوانین و تعهدات", "minutes": 45, "guidance": "بیمهٔ کارگران، مالیات و الزامات قانونی را بپرسید.", "checklist": ["بیمهٔ کارگران و فهرست ارسالی", "تکالیف مالیاتی و کسورات قانونی", "مجوزهای قانونی پروژه"], "evidence": []}, {"key": "closing", "title": "جلسهٔ جمع‌بندی و صورتجلسه", "minutes": 45, "guidance": "یافته‌های مهم را همان‌جا بگویید، برای هر کدام مسئول و مهلت بگیرید و صورتجلسه را امضا کنید.", "checklist": ["یافته‌های مهم به طرف مقابل اعلام شد", "برای هر اقدام مسئول و مهلت تعیین شد", "صورتجلسه تهیه و امضا شد"], "evidence": ["عکس یا اسکن صورتجلسهٔ امضاشده"]}]$j$::jsonb, 60),
  ('finance', 'finance', '{}', 'بازدید مالی و کنترل هزینه', 'صورت‌وضعیت‌ها، پرداخت‌ها، جریان نقدی و پیش‌بینی هزینه', $j$[{"key": "kickoff", "title": "جلسهٔ شروع با مدیر مالی پروژه", "minutes": 30, "guidance": "هدف بازدید و برنامهٔ روز را بگویید و افراد همراه را مشخص کنید؛ موارد باز قبلی را یادآوری کنید.", "checklist": ["برنامهٔ بازدید و افراد همراه هماهنگ شد", "موارد باز بازدید قبلی مرور شد", "مدارک لازم برای ارائه در طول بازدید خواسته شد"], "evidence": []}, {"key": "statements", "title": "صورت‌وضعیت‌ها و پرداخت‌ها", "minutes": 60, "guidance": "صورت‌وضعیت‌های معوق و علت تأخیر را بررسی کنید.", "checklist": ["صورت‌وضعیت‌های ارسالی و تأییدنشده", "پرداخت‌های معوق و مدت تأخیر", "کسورات و اختلاف‌های مبلغی"], "evidence": []}, {"key": "cashflow", "title": "جریان نقدی و اعتبار اسنادی", "minutes": 45, "guidance": "کسری نقدینگی و اثر آن بر اجرا را بپرسید.", "checklist": ["پیش‌بینی جریان نقدی سه ماه آینده", "وضعیت اعتبارات اسنادی", "بدهی به پیمانکاران جزء و تأمین‌کنندگان"], "evidence": []}, {"key": "forecast", "title": "پیش‌بینی هزینه تا پایان", "minutes": 45, "guidance": "برآورد هزینهٔ تکمیل را با بودجه مقایسه کنید.", "checklist": ["برآورد هزینه تا پایان (EAC) در برابر بودجه", "اثر تغییرات قیمت و ارز", "کارهای اضافه با اثر مالی تأییدنشده"], "evidence": []}, {"key": "closing", "title": "جلسهٔ جمع‌بندی و صورتجلسه", "minutes": 45, "guidance": "یافته‌های مهم را همان‌جا بگویید، برای هر کدام مسئول و مهلت بگیرید و صورتجلسه را امضا کنید.", "checklist": ["یافته‌های مهم به طرف مقابل اعلام شد", "برای هر اقدام مسئول و مهلت تعیین شد", "صورتجلسه تهیه و امضا شد"], "evidence": ["عکس یا اسکن صورتجلسهٔ امضاشده"]}]$j$::jsonb, 70),
  ('planning', 'planning', '{}', 'بازدید برنامه‌ریزی و کنترل پروژه', 'مسیر بحرانی، راستی‌آزمایی پیشرفت و برنامهٔ جبرانی', $j$[{"key": "kickoff", "title": "جلسهٔ شروع با مسئول برنامه‌ریزی", "minutes": 30, "guidance": "هدف بازدید و برنامهٔ روز را بگویید و افراد همراه را مشخص کنید؛ موارد باز قبلی را یادآوری کنید.", "checklist": ["برنامهٔ بازدید و افراد همراه هماهنگ شد", "موارد باز بازدید قبلی مرور شد", "مدارک لازم برای ارائه در طول بازدید خواسته شد"], "evidence": []}, {"key": "schedule", "title": "مرور برنامه و مسیر بحرانی", "minutes": 90, "guidance": "منطق برنامه و فعالیت‌های بحرانی را بررسی کنید.", "checklist": ["برنامهٔ به‌روزشده و تاریخ داده", "فعالیت‌های مسیر بحرانی و شناوری منفی", "میلستون‌های در خطر"], "evidence": []}, {"key": "verify", "title": "راستی‌آزمایی پیشرفت در کارگاه", "minutes": 90, "guidance": "چند فعالیت را در محل اندازه بگیرید و با گزارش مقایسه کنید.", "checklist": ["پیشرفت گزارش‌شده با کار واقعی مطابقت دارد", "احجام انجام‌شده با صورتجلسات", "فعالیت‌های شروع‌نشدهٔ برنامه‌دار"], "evidence": ["عکس از فعالیت‌های اندازه‌گیری‌شده"]}, {"key": "recovery", "title": "برنامهٔ جبرانی", "minutes": 45, "guidance": "برنامهٔ جبرانی و منابع لازمش را مکتوب بگیرید.", "checklist": ["برنامهٔ جبرانی با منابع و تاریخ", "پیش‌بینی تاریخ پایان"], "evidence": []}, {"key": "closing", "title": "جلسهٔ جمع‌بندی و صورتجلسه", "minutes": 45, "guidance": "یافته‌های مهم را همان‌جا بگویید، برای هر کدام مسئول و مهلت بگیرید و صورتجلسه را امضا کنید.", "checklist": ["یافته‌های مهم به طرف مقابل اعلام شد", "برای هر اقدام مسئول و مهلت تعیین شد", "صورتجلسه تهیه و امضا شد"], "evidence": ["عکس یا اسکن صورتجلسهٔ امضاشده"]}]$j$::jsonb, 80),
  ('hr_admin', 'hr_admin', '{}', 'بازدید نیروی انسانی و پشتیبانی', 'نیروی کار، اسکان، تغذیه، ایاب‌ذهاب و تطبیق پیمانکاران', $j$[{"key": "kickoff", "title": "جلسهٔ شروع با مسئول اداری پروژه", "minutes": 30, "guidance": "هدف بازدید و برنامهٔ روز را بگویید و افراد همراه را مشخص کنید؛ موارد باز قبلی را یادآوری کنید.", "checklist": ["برنامهٔ بازدید و افراد همراه هماهنگ شد", "موارد باز بازدید قبلی مرور شد", "مدارک لازم برای ارائه در طول بازدید خواسته شد"], "evidence": []}, {"key": "workforce", "title": "نیروی انسانی و حضور", "minutes": 45, "guidance": "نفرات حاضر را با فهرست و برنامه مقایسه کنید.", "checklist": ["تعداد نفرات حاضر در برابر برنامه", "کمبود نیروی کلیدی و ترک کار", "سوابق حضور و غیاب"], "evidence": []}, {"key": "camp", "title": "اسکان و رفاه", "minutes": 45, "guidance": "شرایط زندگی نیروها را ببینید.", "checklist": ["ظرفیت و وضعیت خوابگاه‌ها", "امکانات رفاهی و بهداشتی", "رضایت نیروها (گفت‌وگوی کوتاه با چند نفر)"], "evidence": ["عکس خوابگاه"]}, {"key": "catering", "title": "تغذیه و ایاب‌ذهاب", "minutes": 45, "guidance": "کیفیت غذا و وسایل نقلیهٔ نیروها را ببینید.", "checklist": ["کیفیت و کمیت غذا", "وضعیت فنی و ایمنی وسایل ایاب‌ذهاب"], "evidence": []}, {"key": "contractors", "title": "تطبیق پیمانکاران جزء", "minutes": 45, "guidance": "پرداخت حقوق و بیمهٔ نیروهای پیمانکاران جزء را بپرسید.", "checklist": ["پرداخت به‌موقع حقوق", "بیمهٔ نیروها", "قراردادها و مجوزهای کار"], "evidence": []}, {"key": "closing", "title": "جلسهٔ جمع‌بندی و صورتجلسه", "minutes": 45, "guidance": "یافته‌های مهم را همان‌جا بگویید، برای هر کدام مسئول و مهلت بگیرید و صورتجلسه را امضا کنید.", "checklist": ["یافته‌های مهم به طرف مقابل اعلام شد", "برای هر اقدام مسئول و مهلت تعیین شد", "صورتجلسه تهیه و امضا شد"], "evidence": ["عکس یا اسکن صورتجلسهٔ امضاشده"]}]$j$::jsonb, 90),
  ('meeting', '', '{coordination_meeting,client_meeting}', 'جلسهٔ هماهنگی', 'دستور جلسه، جلسه و صورتجلسهٔ تعهدات', $j$[{"key": "agenda", "title": "مرور دستور جلسه و موارد باز", "minutes": 30, "guidance": "پیش از جلسه موارد باز و تعهدات قبلی را مرور کنید.", "checklist": ["دستور جلسه به طرف مقابل اعلام شد", "تعهدات جلسهٔ قبل مرور شد"], "evidence": []}, {"key": "meeting", "title": "جلسه", "minutes": 120, "guidance": "برای هر موضوع نتیجه، مسئول و مهلت را همان‌جا ثبت کنید.", "checklist": ["همهٔ موضوعات دستور جلسه مطرح شد", "تصمیم‌ها و توافق‌ها روشن شد", "برای هر تعهد مسئول و مهلت تعیین شد"], "evidence": []}, {"key": "closing", "title": "جلسهٔ جمع‌بندی و صورتجلسه", "minutes": 45, "guidance": "یافته‌های مهم را همان‌جا بگویید، برای هر کدام مسئول و مهلت بگیرید و صورتجلسه را امضا کنید.", "checklist": ["یافته‌های مهم به طرف مقابل اعلام شد", "برای هر اقدام مسئول و مهلت تعیین شد", "صورتجلسه تهیه و امضا شد"], "evidence": ["عکس یا اسکن صورتجلسهٔ امضاشده"]}]$j$::jsonb, 100)

on conflict (key) do nothing;
