-- Supervision 019 — who turned the obligatory face / phone on or off, and when.
-- «تشخیص چهره» and «ثبت فقط با گوشی» live in sv_settings, which anyone who may write in the module can update. From now on
--   * every change of the two is kept with the person and the time (sv_rule_log), and shown beside the switch;
--   * only the head of supervision or the system admin changes them (the screen already said so, the server did not check).
-- Idempotent; no begin/commit. Undo: supabase/supervision/rollback/019_rule_history.sql
create table if not exists sv_rule_log (
  id bigint generated always as identity primary key, master_project_id uuid not null references master_projects(id) on delete cascade,
  rule text not null check (rule in ('face', 'device')), was text not null, now_is text not null,
  changed_at timestamptz not null default now(), changed_by uuid, by_name text not null default '');
create index if not exists idx_sv_rule_log on sv_rule_log (master_project_id, changed_at desc);
alter table sv_rule_log enable row level security;
revoke all on sv_rule_log from anon, authenticated;
grant select on sv_rule_log to authenticated;
drop policy if exists sv_rule_log_read on sv_rule_log;
create policy sv_rule_log_read on sv_rule_log for select to authenticated using (sv_can_read(master_project_id));

create or replace function sv_rule_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare r sv_settings%rowtype;
begin
  if auth.uid() is null then return coalesce(new, old); end if;   -- the server itself
  if tg_op = 'DELETE' then
    -- without its row a project falls back to the trial mode; a project being removed takes its settings along
    if (old.face_mode = 'on' or old.require_device) and exists (select 1 from master_projects where id = old.master_project_id) and not sv_is_head(old.master_project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    -- an upsert of a project that already has its row is judged as the update it becomes
    select * into r from sv_settings where master_project_id = new.master_project_id;
    if found or (new.face_mode = 'trial' and not new.require_device) then return new; end if;
  elsif new.face_mode = old.face_mode and new.require_device = old.require_device then return new;
  end if;
  if not sv_is_head(new.master_project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return new;
end $$;
create or replace function sv_rule_note() returns trigger language plpgsql security definer set search_path = public as $$
declare v_face text := 'trial'; v_dev boolean := false; v_name text;
begin
  if tg_op = 'UPDATE' then v_face := old.face_mode; v_dev := old.require_device; end if;
  if new.face_mode = v_face and new.require_device = v_dev then return null; end if;
  select coalesce(full_name, '') into v_name from profiles where id = auth.uid();
  if new.face_mode <> v_face then insert into sv_rule_log (master_project_id, rule, was, now_is, changed_by, by_name) values (new.master_project_id, 'face', v_face, new.face_mode, auth.uid(), coalesce(v_name, '')); end if;
  if new.require_device <> v_dev then insert into sv_rule_log (master_project_id, rule, was, now_is, changed_by, by_name) values (new.master_project_id, 'device', case when v_dev then 'on' else 'off' end, case when new.require_device then 'on' else 'off' end, auth.uid(), coalesce(v_name, '')); end if;
  return null;
end $$;
revoke all on function sv_rule_guard(), sv_rule_note() from public, anon, authenticated;
create or replace trigger sv_settings_rule_guard before insert or update or delete on sv_settings for each row execute function sv_rule_guard();
create or replace trigger sv_settings_rule_note after insert or update on sv_settings for each row execute function sv_rule_note();
notify pgrst, 'reload schema';
