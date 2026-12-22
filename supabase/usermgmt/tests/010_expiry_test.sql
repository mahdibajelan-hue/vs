-- Test of usermgmt/010 (everything is rolled back):
--   psql -v ON_ERROR_STOP=1 -f supabase/usermgmt/tests/010_expiry_test.sql
-- An expired per-person «allow» stops granting; an expiry in the past is refused; a renewed one applies again;
-- the usage list marks every view cell and at least one literal check as in use.
begin;
do $$
declare u uuid; pid uuid; before boolean; mid boolean;
begin
  if (select count(*) from rasta_permission_usage() where used and action = 'view') <> (select count(*) from rasta_permissions where action = 'view')
  then raise exception 'FAIL 0: every view cell must be in use'; end if;
  if not exists (select 1 from rasta_permission_usage() where used and action <> 'view') then raise exception 'FAIL 0: no literal check found'; end if;
  select o.user_id, o.permission_id into u, pid from rasta_user_permission_overrides o
   where o.effect = 'allow' and not exists (select 1 from rasta_user_roles ur join rasta_role_permissions rp on rp.role_id = ur.role_id where ur.user_id = o.user_id and rp.permission_id = o.permission_id)
   limit 1;
  if u is null then raise notice 'no allow override without a role grant: test skipped'; return; end if;
  select rasta_has_permission(u, p.module_key, p.action) into before from rasta_permissions p where p.id = pid;
  update rasta_user_permission_overrides set expires_at = now() - interval '1 minute' where user_id = u and permission_id = pid;
  select rasta_has_permission(u, p.module_key, p.action) into mid from rasta_permissions p where p.id = pid;
  if not before or mid then raise exception 'FAIL 1: before %, after expiry %', before, mid; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from profiles where is_admin limit 1), 'role', 'authenticated')::text, true);
  begin
    perform um_set_exception('override', u, pid::text, now() - interval '1 day', 'x');
    raise exception 'FAIL 2: an expiry in the past was accepted';
  exception when others then if sqlerrm <> 'expiry_in_past' then raise; end if; end;
  perform um_set_exception('override', u, pid::text, now() + interval '30 days', 'test');
  if not (select rasta_has_permission(u, p.module_key, p.action) from rasta_permissions p where p.id = pid) then raise exception 'FAIL 3: renewed allow not applied'; end if;
end $$;
select 'usermgmt/010 tests passed' as result;
rollback;
