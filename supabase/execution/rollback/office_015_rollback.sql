-- Rollback for supabase/office/015_personal_meetings.sql
-- 1) re-run, in this order, the earlier definitions the 015 file replaced:
--    supabase/office/001_core.sql          (ofc_stamp, ofc_busy)
--    supabase/office/002_bot_gcal.sql      (ofc_google_status)
--    the newest file that defines each of: ofc_meetings_rules, ofc_invites_set, ofc_queue_invites, ofc_bot_invite_reply,
--    ofc_notifications_for, ofc_directive_items, ofc_queue_brief, ofc_mn_can_create (supabase/office/0xx),
--    ofc_invite_directory (011 or the newest that defines it), ofc_meeting_staff_outbox (014), ofc_sms_queue (supabase/security/005_sms_meeting_notices.sql)
-- 2) then:
delete from ofc_invites where meeting_id in (select id from ofc_meetings where scope = 'personal');
update ofc_minutes set office_meeting_id = null where office_meeting_id in (select id from ofc_meetings where scope = 'personal');
delete from ofc_meetings where scope = 'personal';
drop policy if exists ofc_invites_sel_own on ofc_invites;
drop policy if exists ofc_meetings_sel on ofc_meetings;
create policy ofc_meetings_sel on ofc_meetings for select to authenticated using (ofc_role() is not null and ((not confidential) or ofc_role() in ('executive', 'admin') or created_by = auth.uid()));
drop policy if exists ofc_meetings_ins on ofc_meetings;
create policy ofc_meetings_ins on ofc_meetings for insert to authenticated with check (ofc_role() is not null);
drop policy if exists ofc_meetings_upd on ofc_meetings;
create policy ofc_meetings_upd on ofc_meetings for update to authenticated using (ofc_role() is not null and ((not confidential) or ofc_role() in ('executive', 'admin') or created_by = auth.uid())) with check (ofc_role() is not null);
drop function if exists ofc_is_invited(uuid);
drop function if exists ofc_owns_meeting(uuid);
drop index if exists ofc_meetings_personal_idx;
alter table ofc_meetings drop constraint if exists ofc_meetings_scope_chk;
alter table ofc_meetings drop column if exists scope;
update rasta_modules set label_fa = 'سامانه هوشمند مدیریت دفتر مجری طرح' where key = 'office';
