-- 006 — one official schedule. The module opened the version marked «current» even when it was a draft scenario, while the
-- radar, the executive page and the portfolio leave drafts out: two finishes for one project. The mark is now for approved
-- versions; a draft is looked at from the page's own list. The finish kept on a version is the last planned date of its
-- activities at the moment of approval (it was the one of the imported file, also after the draft had been edited).
-- Rollback: rollback/006_rollback.sql
create or replace function sch_set_current(p_version uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare v sch_versions;
begin
  select * into v from sch_versions where id = p_version;
  if v.id is null then raise exception 'not_found'; end if;
  if not sch_can_edit(v.project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v.status <> 'approved' then raise exception 'approve_first'; end if;
  perform set_config('sch.rpc', '1', true);
  update sch_versions set is_current = false where project_id = v.project_id and is_current and id <> p_version;
  update sch_versions set is_current = true where id = p_version;
  insert into sch_history (project_id, version_id, action, detail) values (v.project_id, p_version, 'set_current', jsonb_build_object('label', v.label));
end $f$;

create or replace function sch_version_dates() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if new.status = 'approved' and old.status <> 'approved' then
    select coalesce(min(planned_start), new.project_start), coalesce(max(planned_finish), new.project_finish) into new.project_start, new.project_finish from sch_activities where version_id = new.id and activity_type in ('task', 'milestone');
  end if;
  return new;
end $f$;
create or replace trigger trg_sch_version_dates before update on sch_versions for each row execute function sch_version_dates();
revoke all on function sch_version_dates() from public, anon, authenticated;

update sch_versions v set project_start = coalesce(d.a, v.project_start), project_finish = coalesce(d.b, v.project_finish)
  from (select version_id, min(planned_start) a, max(planned_finish) b from sch_activities where activity_type in ('task', 'milestone') group by 1) d
 where d.version_id = v.id and v.status = 'approved' and (v.project_start, v.project_finish) is distinct from (coalesce(d.a, v.project_start), coalesce(d.b, v.project_finish));
