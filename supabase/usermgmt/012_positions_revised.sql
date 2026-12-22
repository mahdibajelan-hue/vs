-- User management: the position catalogue as the organisation really has it.
--   employer:   مجری طرح، مدیر پروژه، مدیر کنترل پروژه، مسئول امور پیمان، مسئول امور مالی، امور اداری طرح، مدیر تدارکات کالا (new)
--   consultant: مدیر پروژهٔ مشاور (new)، رئیس نظارت کارگاهی، ناظر کارگاهی
--   contractor: مدیر پروژهٔ پیمانکار، سرپرست کارگاه پیمانکار (was «نمایندهٔ پیمانکار»)
--   سایر
-- «نمایندهٔ کارفرما» and «نظارت عالیه» are retired: inactive, so nobody can be given them any more. People who hold them
-- keep their team row (attendance, history) until an admin gives them their real position in the person file.
-- The document chain the positions serve: the contractor's site head prepares, the contractor's project manager signs
-- and sends; the site supervisors review in their discipline, the consultant's project manager signs and forwards; the
-- employer approves, rejects or holds.
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/usermgmt_012_rollback.sql

insert into public.um_positions (key, title, side, tier, description, sort, is_system, active, sign_level) values
  ('procurement_manager', 'مدیر تدارکات کالا', 'employer', 'senior', 'تأمین و تدارکات کالای پروژه از سوی کارفرما', 75, true, true, 3),
  ('consultant_pm', 'مدیر پروژهٔ مشاور', 'consultant', 'senior', 'امضا و ارسال مدارک بررسی‌شدهٔ مشاور برای کارفرما', 85, true, true, 3)
on conflict (key) do update set title = excluded.title, side = excluded.side, tier = excluded.tier, active = true;

update public.um_positions set title = 'سرپرست کارگاه پیمانکار',
  description = 'تهیهٔ مدارک و گزارش‌های کارگاه پیمانکار برای امضای مدیر پروژهٔ پیمانکار'
 where key = 'contractor_rep';
-- team rows that still carry the old default title follow the new name; a title someone wrote by hand stays
update public.master_project_team set position_title = 'سرپرست کارگاه پیمانکار'
 where position_key = 'contractor_rep' and coalesce(btrim(position_title), '') in ('', 'نمایندهٔ پیمانکار', 'نماینده پیمانکار');

update public.um_positions set active = false where key in ('employer_rep', 'senior_supervisor');

-- the order the positions are offered in: employer, consultant, contractor, other
update public.um_positions p set sort = o.sort from (values
  ('executive', 10), ('project_manager', 20), ('project_control', 30), ('contract_affairs', 40), ('finance_officer', 50),
  ('admin_affairs', 60), ('procurement_manager', 75), ('employer_rep', 79), ('consultant_pm', 85), ('senior_supervisor', 89),
  ('supervision_head', 90), ('site_supervisor', 100), ('contractor_pm', 110), ('contractor_rep', 120), ('other', 990)
) as o(key, sort) where p.key = o.key;

-- what the two new positions give in the five modules with their own project roles
insert into public.um_position_module_roles (position_key, module, module_role) values
  ('consultant_pm', 'issues', 'approver'), ('consultant_pm', 'risk', 'risk_owner'), ('consultant_pm', 'execution', 'consultant'),
  ('consultant_pm', 'materials', 'consultant'), ('consultant_pm', 'landacq', 'consultant'),
  ('procurement_manager', 'materials', 'manager'), ('procurement_manager', 'issues', 'pursuer'), ('procurement_manager', 'risk', 'team_member')
on conflict (position_key, module) do nothing;
