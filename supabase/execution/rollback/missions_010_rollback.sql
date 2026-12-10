-- rollback missions 010 — the claim's round, the second transfer rate and the account-only rule.
-- ms_sign_step and my_mission_notifications go back to their 005 / 008 versions: re-run
-- supabase/missions/005_sign_to_act_report_privacy.sql and the notification part of 004 + 008 after this file.
begin;
drop trigger if exists ms_claim_stage_follow on ms_missions;
drop function if exists ms_claim_stage_follow();
drop function if exists ms_set_claim_stage(uuid, text, text);
do $$
declare d text;
begin
  select pg_get_functiondef('ms_guard_mission_update()'::regprocedure) into d;
  if position('claim_stage' in d) > 0 then
    execute replace(d, '
     or new.claim_stage is distinct from old.claim_stage then', ' then');
  end if;
  select pg_get_functiondef('ms_transition(uuid,text,text,jsonb)'::regprocedure) into d;
  execute replace(d, 'from ms_participants p where p.mission_id = m.id and p.user_id is not null', 'from ms_participants p where p.mission_id = m.id');
end $$;
alter table ms_missions drop constraint if exists ms_missions_claim_stage_check;
alter table ms_missions drop column if exists claim_stage;
alter table ms_city_rates drop column if exists transfer_site;
alter table ms_allowances add constraint ms_allowances_check check (final = computed or btrim(reason) <> '') not valid;
commit;
