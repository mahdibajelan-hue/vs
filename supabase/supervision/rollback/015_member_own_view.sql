-- rollback 015 — supervisors no longer read their own rows; the rating reminder is removed (re-run 011's sv_rate_meal
-- and 010's my_supervision_notifications after this file to restore those exactly)
begin;
drop policy if exists sv_people_own on sv_people;
drop policy if exists sv_attendance_own on sv_attendance;
drop policy if exists sv_vehicles_own on sv_vehicles;
drop policy if exists sv_vehicle_days_own on sv_vehicle_days;
drop policy if exists sv_settings_own on sv_settings;
drop policy if exists sv_menu_own on sv_menu;
drop policy if exists sv_month_signoffs_own on sv_month_signoffs;
drop function if exists sv_my_people();
drop function if exists sv_my_projects();
drop function if exists sv_my_vehicles();
commit;
