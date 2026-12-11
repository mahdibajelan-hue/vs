-- missions 018: a station planned while the tickets were being bought is not «added on the trip».
-- ms_save_plan marks added_on_trip only once the trip is booked (approved / debrief / revision requested), and stations
-- already marked but created before the trip's first day are corrected.
-- Idempotent; no begin/commit of its own.

create or replace function ms_save_plan(p_mission uuid, p_items jsonb) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare m ms_missions; it jsonb; n int := 0; keep uuid[] := '{}'; v_id uuid; v_day date; trip boolean;
begin
  select * into m from ms_missions where id = p_mission;
  if not found then raise exception 'mission_not_found'; end if;
  if not ms_can_plan(p_mission) then raise exception 'not_allowed' using errcode = '42501'; end if;
  -- «added on the trip» is a station added once the trip is booked (the calendar), not while tickets are being bought
  trip := m.status in ('approved', 'debrief', 'revision_requested');
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if btrim(coalesce(it->>'title', '')) = '' then continue; end if;
    v_day := nullif(it->>'day', '')::date;
    if v_day is null or v_day < m.start_date or v_day > m.end_date then v_day := m.start_date; end if;
    v_id := nullif(it->>'id', '')::uuid;
    if v_id is not null and exists (select 1 from ms_plan_items where id = v_id and mission_id = p_mission) then
      update ms_plan_items set position = n, day = v_day, start_time = coalesce(it->>'startTime', ''), minutes = greatest(5, least(720, coalesce((it->>'minutes')::int, 60))),
        title = left(btrim(it->>'title'), 200), guidance = coalesce(it->>'guidance', ''), note = left(coalesce(it->>'note', note), 4000),
        checklist = case when jsonb_typeof(it->'checklist') = 'array' then it->'checklist' else checklist end,
        evidence = coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(it->'evidence') = 'array' then it->'evidence' else '[]'::jsonb end)), '{}'),
        updated_at = now()
      where id = v_id;
    else
      insert into ms_plan_items (mission_id, position, day, start_time, minutes, title, station_key, template_key, guidance, checklist, evidence, added_on_trip, note)
      values (p_mission, n, v_day, coalesce(it->>'startTime', ''), greatest(5, least(720, coalesce((it->>'minutes')::int, 60))), left(btrim(it->>'title'), 200),
              coalesce(it->>'stationKey', ''), coalesce(it->>'templateKey', ''), coalesce(it->>'guidance', ''),
              case when jsonb_typeof(it->'checklist') = 'array' then it->'checklist' else '[]'::jsonb end,
              coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(it->'evidence') = 'array' then it->'evidence' else '[]'::jsonb end)), '{}'), trip, left(coalesce(it->>'note', ''), 4000))
      returning id into v_id;
    end if;
    keep := keep || v_id; n := n + 1;
  end loop;
  delete from ms_plan_items where mission_id = p_mission and not (id = any (keep));
  return n;
end $$;
revoke all on function ms_save_plan(uuid, jsonb) from public, anon;
grant execute on function ms_save_plan(uuid, jsonb) to authenticated;

update ms_plan_items pi set added_on_trip = false
from ms_missions m
where m.id = pi.mission_id and pi.added_on_trip and (pi.created_at at time zone 'Asia/Tehran')::date < m.start_date;
