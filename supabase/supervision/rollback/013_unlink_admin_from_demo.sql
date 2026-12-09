-- rollback 013 — link the demo supervisors back to the accounts they had
begin;
update master_project_team t set user_id = u.user_id from sv_demo_unlinked u where u.team_id = t.id and t.user_id is null;
drop table if exists sv_demo_unlinked;
commit;
