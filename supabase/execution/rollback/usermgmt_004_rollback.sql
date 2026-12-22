-- rollback of usermgmt/004: profiles readable in full again by every signed-in user; the new functions go.
-- (The function grants of step 1 are left as they are: re-granting execute to anon is not wanted.)
grant select on public.profiles to authenticated;
drop function if exists public.um_fix_role_drift(uuid, uuid, text);
drop function if exists public.um_role_drift();
drop function if exists public.uc_profiles_full();
drop function if exists public.my_profile();
