-- 030 — «یادآوری به مسئول»: a manager, the issue's owner, follow-up or approver sends its pursuer a reminder at once,
-- instead of waiting for the next escalation step. It goes to the pursuer's bell and, when they have linked Bale and
-- kept «پیام‌رسان» on, to Bale (the im-notify round delivers it within ~5 minutes), and shows in «سابقهٔ ارسال هشدارها»
-- like any other alert — proof that the person was told. At most one reminder per issue and person per hour.
-- Idempotent. Rollback: rollback/030_manual_reminder.sql

insert into im_notif_rules (key, name, description, kind, recipients, escalate_to, channels, min_severity, threshold_hours, dedupe_hours, is_active, sort, scope)
values ('manual_reminder', 'یادآوری دستی', 'یادآوری که مدیر یا پیگیر مسئله برای مسئول انجام می‌فرستد', 'event', '{pursuer}', '{}', '{in_app,messenger}', 'low', 0, 1, true, 5, 'issues')
on conflict (key) do nothing;

create or replace function im_remind(p_issue uuid, p_note text default '') returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare i im_issues; me uuid := auth.uid(); who text; note text := left(btrim(coalesce(p_note, '')), 300); n int := 0; ch text;
        pr im_notif_prefs; v_haspr boolean; due date; late int; slot text := to_char(now(), 'YYYYMMDDHH24');
begin
  select * into i from im_issues where id = p_issue;
  if not found then raise exception 'issue_not_found'; end if;
  if not (is_admin_user() or im_can_manage(i.project_id) or me in (i.owner_id, i.follow_up_id, i.approver_id)) then raise exception 'not_allowed'; end if;
  if i.pursuer_id is null then raise exception 'no_pursuer'; end if;
  if i.pursuer_id = me then raise exception 'self'; end if;
  select coalesce(nullif(full_name, ''), 'مدیر پروژه') into who from profiles where id = me;
  due := coalesce(i.resolve_due_date, i.deadline_date);
  late := case when due is not null then (now() at time zone 'Asia/Tehran')::date - due else 0 end;
  select * into pr from im_notif_prefs where user_id = i.pursuer_id;
  v_haspr := found;
  foreach ch in array array['in_app', 'messenger'] loop
    if ch = 'messenger' and not (v_haspr and pr.messenger) then continue; end if;
    insert into im_notif_outbox (rule_key, issue_id, recipient_id, channel, title, body, level, severity, dedupe_key, scheduled_at, payload)
    values ('manual_reminder', i.id, i.pursuer_id, ch,
            'یادآوری از ' || who || ': ' || i.code,
            i.title || case when late > 0 then ' · ' || late || ' روز از مهلت گذشته' else '' end || case when note <> '' then ' — ' || note else '' end,
            1, coalesce(i.severity, i.priority, 'medium'), 'remind:' || i.id || ':' || i.pursuer_id || ':' || slot, now(),
            jsonb_build_object('code', i.code, 'project_id', i.project_id, 'by', me, 'note', note))
    on conflict (dedupe_key, channel) do nothing;
    if found then n := n + 1; end if;
  end loop;
  if n > 0 then perform im_log_event(i.id, i.code, null, 'reminder', 'pursuer_id', null, i.pursuer_id::text, jsonb_build_object('by', me, 'note', note)); end if;
  return jsonb_build_object('sent', n > 0, 'bale', v_haspr and pr.messenger, 'already', n = 0);
end $$;
revoke all on function im_remind(uuid, text) from public, anon;
grant execute on function im_remind(uuid, text) to authenticated;
