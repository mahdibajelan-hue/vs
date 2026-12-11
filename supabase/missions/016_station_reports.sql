-- missions 016: a report per station of the visit plan, written on the trip calendar by the trip's team.
--   ms_plan_items.report   {kind, answers{}, actions[{what,who,due}], issues[{text,severity}], photos[{path,caption,mime}],
--                           reason, reportedAt, reportedBy} — the result itself stays in status / checklist / note
--   ms_station_report(…)   saves result + checklist answers + report in one call (anyone who may plan the trip)
--   station photos         mission-evidence/<mission>/station/<item>/<file>: the trip's team may add and read them
--   ms_station_evidence_sync(mission)  copies station photos into the mission's evidence (for the final report)
-- Idempotent; no begin/commit of its own.

alter table ms_plan_items add column if not exists report jsonb not null default '{}'::jsonb;

create or replace function ms_station_report(p_item uuid, p_status text, p_checklist jsonb, p_report jsonb) returns void
language plpgsql volatile security definer set search_path = public as $$
declare it ms_plan_items;
begin
  select * into it from ms_plan_items where id = p_item;
  if not found then raise exception 'item_not_found'; end if;
  if not ms_can_plan(it.mission_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_status not in ('planned', 'done', 'partial', 'not_done') then raise exception 'bad_status'; end if;
  update ms_plan_items set
    status = p_status,
    checklist = case when jsonb_typeof(p_checklist) = 'array' then p_checklist else checklist end,
    report = case when jsonb_typeof(p_report) = 'object'
      then p_report || jsonb_build_object('reportedAt', now(), 'reportedBy', auth.uid()) else report end,
    done_at = case when p_status = 'planned' then null else now() end,
    done_by = case when p_status = 'planned' then null else auth.uid() end,
    updated_at = now()
  where id = p_item;
end $$;
revoke all on function ms_station_report(uuid, text, jsonb, jsonb) from public, anon;
grant execute on function ms_station_report(uuid, text, jsonb, jsonb) to authenticated;

-- photos of a station: the trip's team (not only the applicant) adds them during the trip and sees them
drop policy if exists "mission_station_photo_insert" on storage.objects;
create policy "mission_station_photo_insert" on storage.objects for insert
  with check (bucket_id = 'mission-evidence' and auth.uid() is not null and (storage.foldername(name))[2] = 'station'
              and ms_can_plan(((storage.foldername(name))[1])::uuid));
drop policy if exists "mission_station_photo_read" on storage.objects;
create policy "mission_station_photo_read" on storage.objects for select
  using (bucket_id = 'mission-evidence' and auth.uid() is not null and (storage.foldername(name))[2] = 'station'
         and (ms_can_view(((storage.foldername(name))[1])::uuid) or ms_is_participant(((storage.foldername(name))[1])::uuid)));
drop policy if exists "mission_station_photo_delete" on storage.objects;
create policy "mission_station_photo_delete" on storage.objects for delete
  using (bucket_id = 'mission-evidence' and auth.uid() is not null and (storage.foldername(name))[2] = 'station'
         and ms_can_plan(((storage.foldername(name))[1])::uuid));

-- the final report: each station photo becomes a row of the mission's evidence once (titled with its station)
create or replace function ms_station_evidence_sync(p_mission uuid) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare n int := 0; it record; ph jsonb;
begin
  if not (ms_can_write(p_mission) or ms_can_plan(p_mission)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  for it in select id, title, report from ms_plan_items where mission_id = p_mission and jsonb_typeof(report->'photos') = 'array' loop
    for ph in select * from jsonb_array_elements(it.report->'photos') loop
      if coalesce(ph->>'path', '') = '' or exists (select 1 from ms_evidence where mission_id = p_mission and file_path = ph->>'path') then continue; end if;
      insert into ms_evidence (mission_id, topic_key, kind, title, note, file_path, mime)
      values (p_mission, 'evidence', case when coalesce(ph->>'mime', '') like 'image/%' then 'photo' else 'file' end,
              left(it.title, 200), left(coalesce(ph->>'caption', ''), 2000), ph->>'path', coalesce(ph->>'mime', ''));
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function ms_station_evidence_sync(uuid) from public, anon;
grant execute on function ms_station_evidence_sync(uuid) to authenticated;
