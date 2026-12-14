-- ============================================================================
-- «مدیریت دفتر و زمان مجری طرح» — Google Calendar sync: one run at a time, and a visible result of the last run
-- ============================================================================
-- The server's tick and the app (right after a meeting is saved) may both ask for a sync; only one runs, the other
-- returns «busy», so a meeting is never sent to Google twice. The result of the last run (sent, read, errors with the
-- meeting code) is kept and shown in the module's settings.
-- Idempotent; no begin/commit of its own. Rollback: execution/rollback/office_004_rollback.sql.
-- ============================================================================

alter table ofc_google add column if not exists locked_until timestamptz;
alter table ofc_google add column if not exists last_result jsonb;

create or replace function ofc_gcal_try_lock(p_seconds int default 90) returns boolean
language sql security definer set search_path = public as $f$
  with x as (
    update ofc_google set locked_until = now() + make_interval(secs => greatest(10, least(p_seconds, 300)))
     where id = 1 and (locked_until is null or locked_until < now())
    returning 1)
  select exists (select 1 from x)
$f$;
create or replace function ofc_gcal_unlock() returns void language sql security definer set search_path = public as $f$
  update ofc_google set locked_until = null where id = 1
$f$;
revoke execute on function ofc_gcal_try_lock(int), ofc_gcal_unlock() from public, anon, authenticated;
grant execute on function ofc_gcal_try_lock(int), ofc_gcal_unlock() to service_role;

create or replace function ofc_google_status() returns jsonb language sql stable security definer set search_path = public as $f$
  select case when ofc_role() is null then null else coalesce((select jsonb_build_object(
    'connected', g.refresh_token is not null, 'email', g.google_email, 'last_sync_at', g.last_sync_at, 'last_error', g.last_error,
    'last_result', g.last_result, 'connected_at', g.connected_at,
    'pending', (select count(*) from ofc_meetings where sync_state in ('local', 'pending', 'error') and ends_at > now() - interval '1 day'))
    from ofc_google g where g.id = 1), jsonb_build_object('connected', false)) end
$f$;
