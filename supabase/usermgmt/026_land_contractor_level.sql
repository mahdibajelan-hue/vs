-- 026: the contractor's project manager enters and sends in land acquisition (review → submit), as in the other modules and as the administrator decided on
-- 2026-12-31, before its switch (025) is turned on. A level the administrator has meanwhile changed himself is left alone.
-- Idempotent; no begin/commit. Undo: supabase/usermgmt/rollback/026_land_contractor_level.sql
with put as (update um_position_access set level = 'submit', updated_at = now() where position_key = 'contractor_pm' and module_key = 'landacq' and level = 'review' returning position_key)
insert into um_audit (actor, target_user, action, detail) select null, null, 'position_level', jsonb_build_object('position', position_key, 'module', 'landacq', 'from', 'review', 'to', 'submit', 'by', 'usermgmt/026') from put;
