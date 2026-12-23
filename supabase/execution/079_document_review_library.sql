-- execution/079: document review, third part.
--   ex_bd_bank         standard comments (Persian and English), found by discipline, document type, standard and kind; project null = for every project
--   ex_bd_checklists   the review checklist of each document type; a project's own list takes the place of the general one
--   ex_bd_check_marks  how each item was found on one submission
-- Needs 076. Idempotent. Rollback: rollback/execution_079_rollback.sql
create table if not exists ex_bd_bank (
  id uuid primary key default gen_random_uuid(), project_id uuid references master_projects(id) on delete cascade, seed_key text unique,
  discipline text not null default '', doc_type text not null default '', kind text not null default 'other', topic text not null default '', body_fa text not null default '', body_en text not null default '',
  std_ref text not null default '', mandatory boolean not null default true, active boolean not null default true, uses int not null default 0,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), check (body_fa <> '' or body_en <> '')
);
create table if not exists ex_bd_checklists (
  id uuid primary key default gen_random_uuid(), project_id uuid references master_projects(id) on delete cascade, doc_type text not null, title_fa text not null, title_en text not null default '',
  items jsonb not null default '[]', updated_by uuid, updated_at timestamptz not null default now()
);
create unique index if not exists ex_bd_checklists_one on ex_bd_checklists (coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid), doc_type);
create table if not exists ex_bd_check_marks (
  cycle_id uuid not null references ex_eng_doc_cycles(id) on delete cascade, project_id uuid not null references master_projects(id) on delete cascade, doc_type text not null, item text not null, item_text text not null default '',
  state text not null check (state in ('ok', 'issue', 'na')), note text not null default '', by uuid default auth.uid(), by_name text not null default '', at timestamptz not null default now(), primary key (cycle_id, doc_type, item)
);
create index if not exists ex_bd_check_marks_project on ex_bd_check_marks (project_id);
alter table ex_bd_bank enable row level security;
alter table ex_bd_checklists enable row level security;
alter table ex_bd_check_marks enable row level security;
do $$ declare t text; begin
  foreach t in array array['ex_bd_bank', 'ex_bd_checklists', 'ex_bd_check_marks'] loop
    execute format('drop policy if exists app_module_gate on %I', t);
    execute format('create policy app_module_gate on %I as restrictive for all to authenticated using ((select public.app_module_open(''basicdesign''))) with check ((select public.app_module_open(''basicdesign'')))', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select on %I to authenticated', t);
  end loop;
end $$;
drop policy if exists ex_bd_bank_read on ex_bd_bank;
create policy ex_bd_bank_read on ex_bd_bank for select to authenticated using (project_id is null or ex_can_view(project_id));
drop policy if exists ex_bd_checklists_read on ex_bd_checklists;
create policy ex_bd_checklists_read on ex_bd_checklists for select to authenticated using (project_id is null or ex_can_view(project_id));
-- the findings of a checklist are the employer's working notes
drop policy if exists ex_bd_check_marks_read on ex_bd_check_marks;
create policy ex_bd_check_marks_read on ex_bd_check_marks for select to authenticated using (ex_can_view(project_id) and (ex_bd_can_approve(project_id) or ex_bd_is_reviewer(cycle_id)));

-- p_project null = an entry for every project (administrators)
create or replace function public.ex_bd_bank_save(p_project uuid, p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare x ex_bd_bank := jsonb_populate_record(null::ex_bd_bank, p); k ex_bd_bank; v uuid := p_id;
begin
  if auth.uid() is null or not app_module_open('basicdesign') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_id is not null then select * into k from ex_bd_bank where id = p_id; if k.id is null then raise exception 'not_found'; end if; p_project := k.project_id; end if;
  if not coalesce(case when p_project is null then is_admin_user() else ex_bd_can_approve(p_project) end, false) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if coalesce(btrim(x.body_fa), '') = '' and coalesce(btrim(x.body_en), '') = '' then raise exception 'متن کامنت را بنویسید.'; end if;
  if length(coalesce(x.body_fa, '')) + length(coalesce(x.body_en, '')) > 8000 then raise exception 'متن کامنت بیش از اندازه بلند است.'; end if;
  if v is null then insert into ex_bd_bank (project_id, body_fa) values (p_project, '-') returning id into v; end if;
  update ex_bd_bank set discipline = coalesce(btrim(x.discipline), ''), doc_type = coalesce(btrim(x.doc_type), ''), kind = coalesce(x.kind, 'other'), topic = coalesce(btrim(x.topic), ''), body_fa = coalesce(btrim(x.body_fa), ''), body_en = coalesce(btrim(x.body_en), ''),
    std_ref = coalesce(btrim(x.std_ref), ''), mandatory = coalesce(x.mandatory, true), active = coalesce(x.active, true), updated_at = now() where id = v;
  return v;
end $f$;
create or replace function public.ex_bd_bank_used(p_id uuid) returns void language sql security definer set search_path to 'public' as $f$
  update ex_bd_bank set uses = uses + 1 where id = p_id and auth.uid() is not null and app_module_open('basicdesign')
$f$;
-- a project's own list of a document type (p_items null = back to the general one); p_project null = the general list (administrators)
create or replace function public.ex_bd_checklist_save(p_project uuid, p_type text, p_title_fa text, p_title_en text, p_items jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null or not app_module_open('basicdesign') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not coalesce(case when p_project is null then is_admin_user() else ex_bd_can_approve(p_project) end, false) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if coalesce(btrim(p_type), '') = '' or coalesce(btrim(p_title_fa), '') = '' then raise exception 'نام نوع مدرک را وارد کنید.'; end if;
  delete from ex_bd_checklists where project_id is not distinct from p_project and doc_type = p_type;
  if p_items is null then if p_project is null then raise exception 'فهرست عمومی حذف نمی‌شود.'; end if; return; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then raise exception 'دست‌کم یک مورد بنویسید (حداکثر ۱۰۰ مورد).'; end if;
  insert into ex_bd_checklists (project_id, doc_type, title_fa, title_en, items, updated_by) values (p_project, p_type, btrim(p_title_fa), coalesce(btrim(p_title_en), ''), p_items, auth.uid());
end $f$;
create or replace function public.ex_bd_check_set(p_cycle uuid, p_type text, p_item text, p_text text, p_state text, p_note text default '') returns void language plpgsql security definer set search_path to 'public' as $f$
declare c ex_eng_doc_cycles;
begin
  select * into c from ex_eng_doc_cycles where id = p_cycle and transmittal_id is not null;
  if c.id is null then raise exception 'not_found'; end if;
  perform ex_bd_begin(c.project_id);
  if not (ex_bd_can_approve(c.project_id) or ex_bd_is_reviewer(p_cycle)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if c.result <> 'pending' then raise exception 'وضعیت این مدرک ثبت شده است.'; end if;
  if p_state is null then delete from ex_bd_check_marks where cycle_id = p_cycle and doc_type = p_type and item = p_item; return; end if;
  insert into ex_bd_check_marks (cycle_id, project_id, doc_type, item, item_text, state, note, by_name) values (p_cycle, c.project_id, p_type, p_item, left(coalesce(p_text, ''), 500), p_state, left(coalesce(p_note, ''), 1000), ex_bd_me())
    on conflict (cycle_id, doc_type, item) do update set state = excluded.state, note = excluded.note, item_text = excluded.item_text, by = auth.uid(), by_name = excluded.by_name, at = now();
end $f$;
do $$ declare s text; begin
  foreach s in array array['ex_bd_bank_save(uuid,uuid,jsonb)', 'ex_bd_bank_used(uuid)', 'ex_bd_checklist_save(uuid,text,text,text,jsonb)', 'ex_bd_check_set(uuid,text,text,text,text,text)'] loop
    execute format('revoke all on function public.%s from public, anon', s);
    execute format('grant execute on function public.%s to authenticated', s);
  end loop;
end $$;

-- ── the general checklists; one an administrator has changed stays as it is
insert into ex_bd_checklists (project_id, doc_type, title_fa, title_en, items)
select null, t, fa, en, (select jsonb_agg(jsonb_build_object('id', 'i' || o, 'fa', i) order by o) from unnest(items) with ordinality u(i, o)) from (values
  ('PID', 'نمودار لوله‌کشی و ابزار دقیق (P&ID)', 'P&ID', array['شماره، عنوان، ویرایش و جدول امضای مدرک کامل است', 'همهٔ تجهیزات تگ دارند و با فهرست تجهیزات هم‌خوان‌اند', 'شمارهٔ خطوط شامل سایز، سیال و کلاس لوله کامل است', 'جهت جریان و مرز بسته‌ها (Battery Limit) مشخص است', 'شیرهای اطمینان با سایز و فشار تنظیم نشان داده شده‌اند', 'وضعیت خرابی شیرهای کنترل و ESD (FC/FO/FL) مشخص است', 'حلقه‌های کنترلی و تگ ابزار دقیق کامل و مطابق استاندارد نمادهاست', 'تخلیه (Drain) و هواگیری (Vent) در نقاط لازم پیش‌بینی شده است', 'امکان جداسازی ایمن تجهیزات برای تعمیر وجود دارد', 'با PFD و گزارش HAZOP هم‌خوان است']),
  ('PLOT', 'نقشهٔ جانمایی کلی (Plot Plan)', 'Plot Plan', array['فاصله‌های ایمنی تجهیزات رعایت و مرجع آن ذکر شده است', 'جهت شمال، باد غالب و سیستم مختصات مشخص است', 'مسیرهای دسترسی، اضطراری و آتش‌نشانی پیش‌بینی شده است', 'فضای تعمیر و خارج کردن تجهیزات کافی است', 'محدودهٔ زمین، فنس و حریم‌ها مشخص است', 'نواحی خطر (Hazardous Area) در نظر گرفته شده است', 'فضای توسعهٔ آتی مشخص است']),
  ('GA', 'نقشهٔ چیدمان عمومی (General Arrangement)', 'General Arrangement', array['ابعاد اصلی، ترازها و مقیاس کامل است', 'نازل‌ها و جهت آن‌ها مشخص و با برگهٔ داده هم‌خوان است', 'وزن خالی، بهره‌برداری و آزمون ذکر شده است', 'تکیه‌گاه‌ها و بار روی پی مشخص است', 'فضای دسترسی و تعمیر نشان داده شده است', 'با Plot Plan و P&ID هم‌خوان است']),
  ('DSH', 'برگهٔ دادهٔ تجهیزات (Equipment Datasheet)', 'Equipment Datasheet', array['شرایط طراحی و بهره‌برداری کامل و با H&MB هم‌خوان است', 'جنس بدنه و قطعات با سرویس (شامل NACE در صورت لزوم) سازگار است', 'کد و استاندارد طراحی و ویرایش آن ذکر شده است', 'نازل‌ها با سایز، کلاس و نوع فلنج مشخص است', 'الزامات بازرسی و آزمون ذکر شده است', 'شرایط محیطی و سایت وارد شده است', 'موارد Vendor to Advise مشخص است']),
  ('ALIGN', 'نقشهٔ مسیر خط لوله (Alignment Sheet)', 'Pipeline Alignment Sheet', array['کیلومتراژ، مختصات و نقاط شکست مسیر کامل است', 'کلاس مکانی و ضخامت لوله در هر بازه مشخص است', 'تقاطع‌ها با جاده، راه‌آهن، رودخانه و تأسیسات ثبت شده است', 'عمق دفن و پوشش خاک در هر بازه ذکر شده است', 'نوع پوشش و حفاظت کاتدیک مشخص است', 'پروفیل طولی با نقشهٔ مسطحه هم‌خوان است', 'حریم خط و محدودهٔ تملک نشان داده شده است', 'محل شیرهای بین‌راهی مشخص و فاصلهٔ آن‌ها با کلاس مکانی سازگار است']),
  ('CALC', 'محاسبات طراحی (Design Calculation)', 'Design Calculation', array['مبنای طراحی، فرضیات و داده‌های ورودی با مرجع ذکر شده است', 'استاندارد و ویرایش آن مشخص است', 'روابط و واحدها درست و یکنواخت است', 'همهٔ حالت‌های بارگذاری و بحرانی بررسی شده است', 'ضریب اطمینان و حد مجاز مقایسه شده است', 'خروجی نرم‌افزار و نسخهٔ آن پیوست است', 'نتیجه‌گیری روشن است و در مدارک دیگر اعمال شده است']),
  ('HYD', 'محاسبات هیدرولیک (Hydraulic Calculation)', 'Hydraulic Calculation', array['ترکیب و خواص سیال با مبنای طراحی هم‌خوان است', 'حالت‌های حداکثر، حداقل و آتی بررسی شده است', 'سرعت، افت فشار و نویز در حد مجاز است', 'زبری لوله و ضرایب با مرجع ذکر شده است', 'پروفیل ارتفاعی مسیر لحاظ شده است', 'نتیجهٔ تحلیل گذرا یا Surge در صورت نیاز ارائه شده است', 'فشار طراحی و MAOP در همهٔ نقاط رعایت شده است']),
  ('SLD', 'نمودار تک‌خطی برق (Single Line Diagram)', 'Electrical Single Line Diagram', array['مقادیر نامی ترانس، ژنراتور و کلیدها کامل است', 'سطح اتصال کوتاه و ظرفیت قطع کلیدها هم‌خوان است', 'سیستم زمین و نوترال مشخص است', 'حفاظت‌ها، CT و PT با نسبت مشخص است', 'سایز کابل‌ها و شینه‌ها ذکر شده است', 'با فهرست بار هم‌خوان است', 'برق اضطراری و UPS نشان داده شده است']),
  ('INS', 'نمودارهای ابزار دقیق (Instrumentation Diagram)', 'Instrumentation Diagram', array['تگ‌ها با P&ID و Instrument Index هم‌خوان است', 'نوع سیگنال و تغذیه مشخص است', 'عملکرد ایمن (Fail Safe) مشخص است', 'سطح SIL حلقه‌های ایمنی ذکر شده است', 'آدرس I/O و محل نصب مشخص است', 'با Cause & Effect هم‌خوان است']),
  ('CIV', 'نقشه‌های سازه و عمران (Civil and Structural Drawing)', 'Civil and Structural Drawing', array['رده و مشخصات بتن و فولاد ذکر شده است', 'ترازها، محورها و ابعاد کامل است', 'جزئیات آرماتور و پوشش بتن مشخص است', 'محل و مشخصات پیچ‌های مهاری با نقشهٔ تجهیز هم‌خوان است', 'مبنای بارگذاری و آیین‌نامه ذکر شده است', 'با گزارش ژئوتکنیک هم‌خوان است', 'درزها و جزئیات اجرایی مشخص است']),
  ('GEN', 'سایر مدارک', 'Other documents', array['شماره، عنوان، ویرایش و جدول امضای مدرک کامل است', 'فهرست مراجع و استانداردها به‌روز است', 'با مبنای طراحی و قرارداد هم‌خوان است', 'با مدارک مرتبط تناقض ندارد', 'کامنت‌های ویرایش قبلی اعمال یا پاسخ داده شده است', 'تغییرات نسبت به ویرایش قبلی مشخص شده است'])
) v(t, fa, en, items) on conflict do nothing;

insert into ex_bd_bank (seed_key, discipline, doc_type, kind, topic, body_fa, body_en, std_ref, mandatory, created_by) select k, d, t, kd, tp, bf, be, s, m, null from (values
  ('g-rev', '', '', 'drawing', 'علامت‌گذاری تغییرات', 'تغییرات نسبت به ویرایش قبلی با ابر اصلاحی و شمارهٔ ویرایش مشخص شود.', 'Mark all changes from the previous revision with revision clouds and the revision number.', '', true),
  ('g-ref', '', '', 'standard', 'مراجع', 'استانداردهای مرجع با شماره و سال ویرایش ذکر شود و با فهرست استانداردهای قرارداد هم‌خوان باشد.', 'State the reference standards with their number and edition, consistent with the contract list of standards.', '', true),
  ('g-prev', '', '', 'error', 'کامنت‌های قبلی', 'کامنت‌های ویرایش قبلی اعمال نشده است؛ هر مورد اصلاح یا با دلیل فنی پاسخ داده شود.', 'Comments on the previous revision have not been incorporated; correct each one or reply with a technical reason.', '', true),
  ('g-ass', '', '', 'unclear', 'فرضیات', 'فرضیات و داده‌های ورودی با ذکر منبع ارائه شود.', 'Provide the assumptions and input data with their sources.', '', true),
  ('pid-tag', 'Process', 'PID', 'drawing', 'تگ تجهیزات', 'تگ تجهیزات و ابزار دقیق کامل نیست یا با فهرست تجهیزات هم‌خوان نیست؛ اصلاح شود.', 'Equipment and instrument tags are incomplete or inconsistent with the equipment list; correct them.', 'ISA-5.1', true),
  ('pid-fail', 'Instrument', 'PID', 'unclear', 'وضعیت خرابی شیر', 'وضعیت خرابی شیر کنترل یا ESD (FC/FO/FL) روی نقشه مشخص شود.', 'Indicate the failure position (FC/FO/FL) of the control or ESD valve on the drawing.', 'ISA-5.1', true),
  ('pid-psv', 'Process', 'PID', 'error', 'شیر اطمینان', 'سایز، اوریفیس و فشار تنظیم شیر اطمینان نشان داده شود و با محاسبات هم‌خوان باشد.', 'Show the size, orifice and set pressure of the relief valve, consistent with the calculation.', 'API 520 / API 521', true),
  ('pid-iso', 'Process', 'PID', 'operation', 'جداسازی ایمن', 'امکان جداسازی ایمن تجهیز برای تعمیر (شیر قطع، بلایند، تخلیه و هواگیری) پیش‌بینی شود.', 'Provide safe isolation of the equipment for maintenance (block valve, blind, drain and vent).', '', true),
  ('psv-in', 'Process', 'CALC', 'calc', 'افت فشار ورودی شیر اطمینان', 'افت فشار خط ورودی شیر اطمینان محاسبه و با حد ۳ درصد فشار تنظیم مقایسه شود.', 'Calculate the inlet line pressure drop of the relief valve and compare it with 3% of the set pressure.', 'API 520 Part II', true),
  ('hyd-vel', 'Process', 'HYD', 'calc', 'سرعت سیال', 'سرعت سیال در همهٔ حالت‌های بهره‌برداری محاسبه و با حد مجاز مقایسه شود.', 'Calculate the fluid velocity for all operating cases and compare it with the allowable limit.', 'API RP 14E', true),
  ('hyd-case', 'Pipeline', 'HYD', 'calc', 'حالت‌های بهره‌برداری', 'محاسبات برای حالت‌های حداکثر، حداقل و توسعهٔ آتی ارائه شود.', 'Provide the calculation for the maximum, minimum and future cases.', '', true),
  ('pl-thk', 'Pipeline', 'CALC', 'standard', 'ضخامت لوله', 'ضخامت لوله با ضریب طراحی متناسب با کلاس مکانی هر بازه محاسبه شود.', 'Calculate the wall thickness with the design factor of the location class of each section.', 'ASME B31.8', true),
  ('al-cross', 'Pipeline', 'ALIGN', 'drawing', 'تقاطع‌ها', 'جزئیات تقاطع با جاده، رودخانه و تأسیسات موجود و مجوز مربوط ارائه شود.', 'Provide the details of road, river and utility crossings together with their permits.', '', true),
  ('al-cover', 'Pipeline', 'ALIGN', 'unclear', 'عمق دفن', 'عمق دفن لوله در این بازه مشخص و با کلاس مکانی کنترل شود.', 'Specify the depth of cover in this section and check it against the location class.', 'ASME B31.8', true),
  ('pi-class', 'Piping', '', 'error', 'کلاس لوله', 'کلاس لوله و جنس با شرایط طراحی خط هم‌خوان نیست؛ اصلاح شود.', 'The piping class and material do not match the line design conditions; correct them.', 'ASME B31.3', true),
  ('me-nace', 'Mechanical', 'DSH', 'standard', 'سرویس ترش', 'انطباق مواد با الزامات سرویس ترش مشخص شود.', 'Confirm that the materials comply with sour service requirements.', 'NACE MR0175 / ISO 15156', true),
  ('me-noz', 'Mechanical', 'GA', 'drawing', 'نازل‌ها', 'سایز، کلاس و جهت نازل‌ها با برگهٔ داده و P&ID هم‌خوان شود.', 'Align the size, rating and orientation of the nozzles with the datasheet and the P&ID.', '', true),
  ('el-sc', 'Electrical', 'SLD', 'calc', 'اتصال کوتاه', 'ظرفیت قطع کلیدها با سطح اتصال کوتاه محاسبه‌شده مقایسه شود.', 'Compare the breaking capacity of the switchgear with the calculated short-circuit level.', 'IEC 60909', true),
  ('el-haz', 'Electrical', '', 'standard', 'نواحی خطر', 'نوع حفاظت تجهیزات برقی با طبقه‌بندی نواحی خطر مطابقت داده شود.', 'Match the protection type of electrical equipment to the hazardous area classification.', 'IEC 60079', true),
  ('in-sil', 'Instrument', 'INS', 'calc', 'سطح SIL', 'سطح SIL حلقهٔ ایمنی و محاسبات تأیید آن ارائه شود.', 'Provide the SIL of the safety loop and its verification calculation.', 'IEC 61511', true),
  ('cv-geo', 'Civil', 'CIV', 'unclear', 'ظرفیت باربری', 'ظرفیت باربری خاک با ارجاع به گزارش ژئوتکنیک ذکر شود.', 'State the soil bearing capacity with reference to the geotechnical report.', '', true),
  ('cv-bolt', 'Civil', 'CIV', 'drawing', 'پیچ مهاری', 'موقعیت و سایز پیچ‌های مهاری با نقشهٔ سازندهٔ تجهیز کنترل شود.', 'Check the location and size of the anchor bolts against the vendor drawing.', '', true),
  ('cp-iso', 'Cathodic Protection', '', 'unclear', 'اتصال عایقی', 'محل اتصال‌های عایقی و نقاط اندازه‌گیری روی نقشه مشخص شود.', 'Show the insulating joints and test points on the drawing.', 'ISO 15589-1', true),
  ('hs-dist', 'Safety', 'PLOT', 'standard', 'فاصلهٔ ایمنی', 'فاصلهٔ ایمنی بین تجهیزات با ذکر مرجع کنترل شود.', 'Check the safety distances between equipment and state the reference.', '', true),
  ('g-imp', '', '', 'improve', 'خوانایی', 'برای خوانایی بهتر، مقیاس و اندازهٔ نوشته‌ها اصلاح شود.', 'Adjust the scale and text size for better readability.', '', false)
) v(k, d, t, kd, tp, bf, be, s, m) on conflict (seed_key) do nothing;
notify pgrst, 'reload schema';
