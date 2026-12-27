-- run by hand: takes back 006 (the stored dates stay: they are the ones of the activities)
drop trigger if exists trg_sch_version_dates on sch_versions; drop function if exists sch_version_dates();
create or replace function sch_set_current(p_version uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare v sch_versions;
begin
  select * into v from sch_versions where id = p_version;
  if v.id is null then raise exception 'not_found'; end if;
  if not sch_can_edit(v.project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform set_config('sch.rpc', '1', true);
  update sch_versions set is_current = false where project_id = v.project_id and is_current and id <> p_version;
  update sch_versions set is_current = true where id = p_version;
  insert into sch_history (project_id, version_id, action, detail) values (v.project_id, p_version, 'set_current', jsonb_build_object('label', v.label));
end $f$;
