-- Undo of usermgmt 019: requests are answered only as their own sender again.
create or replace function public.sec_gate() returns void language plpgsql security definer set search_path to 'public' as $f$
declare p text := coalesce(current_setting('request.path', true), '');
begin
  -- every name here is plain letters: an encoded one is an attempt to get past the comparisons below
  if position('%' in p) > 0 or p = '/rpc/im_log_event' then raise exception 'not_allowed' using errcode = '42501'; end if;
  if auth.uid() is null or p in ('/rpc/sec_my_policy', '/rpc/sec_mark_totp') then return; end if;
  if not sec_session_ok() then raise exception 'second_step_required' using errcode = '42501', hint = 'complete the second step of sign-in'; end if;
end $f$;
drop function if exists um_view_as_start(uuid), um_view_as_check();
notify pgrst, 'reload schema';
