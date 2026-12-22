-- Rollback of supabase/usermgmt/012_positions_revised.sql
update public.um_positions set active = true where key in ('employer_rep', 'senior_supervisor');
update public.um_positions set title = 'نمایندهٔ پیمانکار' where key = 'contractor_rep';
update public.um_positions set active = false where key in ('procurement_manager', 'consultant_pm');
