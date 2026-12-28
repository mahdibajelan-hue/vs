-- 019: «see the system through his eyes». An admin's request that carries the header x-view-as: <user id> is answered as that person: the rules of
-- every table and function see his identity, not the admin's. The whole request is read-only, so nothing can be saved, signed or sent in his
-- name, whatever the page asks. The header does nothing for anybody but an active admin who has passed the second step, and another admin
-- cannot be looked through. Each start is written in um_audit.
-- Idempotent; no begin/commit. Undo: supabase/usermgmt/rollback/019_view_as.sql

create or replace function sec_gate() returns void language plpgsql security definer set search_path to 'public' as $f$
declare p text := coalesce(current_setting('request.path', true), ''); h text := nullif(current_setting('request.headers', true), '')::json ->> 'x-view-as'; t record;
begin
  -- every name here is plain letters: an encoded one is an attempt to get past the comparisons below
  if position('%' in p) > 0 or p = '/rpc/im_log_event' then raise exception 'not_allowed' using errcode = '42501'; end if;
  if h is not null then
    -- the admin's own identity is checked first; only then is it put aside, and with it every right to write
    if auth.uid() is null or not sec_session_ok() or not is_admin_user() then raise exception 'view_as_not_allowed' using errcode = '42501'; end if;
    select id, email into t from profiles where id::text = h and not coalesce(is_admin, false) and coalesce(account_status, 'active') = 'active';
    if t.id is null then raise exception 'view_as_not_allowed' using errcode = '42501'; end if;
    perform set_config('transaction_read_only', 'on', true);
    perform set_config('request.jwt.claims', json_build_object('sub', t.id, 'role', 'authenticated', 'email', t.email, 'view_as', true)::text, true);
    perform set_config('request.jwt.claim.sub', t.id::text, true);
    return;
  end if;
  if auth.uid() is null or p in ('/rpc/sec_my_policy', '/rpc/sec_mark_totp') then return; end if;
  if not sec_session_ok() then raise exception 'second_step_required' using errcode = '42501', hint = 'complete the second step of sign-in'; end if;
end $f$;

/* asked by the admin, without the header, before the view opens: is it allowed, and note it down */
create or replace function um_view_as_start(p_user uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare t record;
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  select id, email, full_name into t from profiles where id = p_user and not coalesce(is_admin, false) and coalesce(account_status, 'active') = 'active';
  if t.id is null then raise exception 'view_as_not_allowed'; end if;
  insert into um_audit (actor, target_user, action, detail) values (auth.uid(), p_user, 'view_as', '{}');
  return jsonb_build_object('id', t.id, 'email', t.email, 'name', coalesce(nullif(t.full_name, ''), t.email));
end $f$;

/* the page asks this with the header before it shows anything: an older server that ignores the header would answer with the admin himself.
   Volatile on purpose: a stable function is always run read-only, and the answer would prove nothing */
create or replace function um_view_as_check() returns jsonb language sql volatile set search_path to 'public' as
  $f$ select jsonb_build_object('id', auth.uid(), 'read_only', current_setting('transaction_read_only') = 'on') $f$;
revoke all on function um_view_as_start(uuid), um_view_as_check() from public, anon, authenticated;
grant execute on function um_view_as_start(uuid), um_view_as_check() to authenticated;
notify pgrst, 'reload schema';
