-- missions 017: the problems written in the station reports become findings of the mission (kind «issue», with their
-- severity), once each — so they enter the final report, its «still missing» round for high / critical ones, and the
-- executive's review, from where they are moved to Issue management as any other finding.
-- A problem is known by its station and its text (details.source = 'station', details.key); edited text adds a new one.
-- Idempotent; no begin/commit of its own.

create or replace function ms_station_findings_sync(p_mission uuid) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare n int := 0; it record; x jsonb; k text; txt text; sev text; topic text;
begin
  if not ms_can_write(p_mission) then return 0; end if;
  for it in
    select pi.id, pi.title, pi.report, pi.checklist, coalesce(t.discipline, '') as discipline
    from ms_plan_items pi left join ms_plan_templates t on t.key = pi.template_key
    where pi.mission_id = p_mission and pi.status <> 'skipped'
  loop
    topic := case when it.discipline in ('hse', 'quality', 'engineering', 'procurement', 'legal', 'finance', 'hr_admin') then it.discipline else 'issues_risks' end;
    -- written problems, with their severity
    for x in select * from jsonb_array_elements(case when jsonb_typeof(it.report->'issues') = 'array' then it.report->'issues' else '[]'::jsonb end) loop
      txt := btrim(coalesce(x->>'text', ''));
      if txt = '' then continue; end if;
      sev := case when x->>'severity' in ('low', 'medium', 'high', 'critical') then x->>'severity' else 'medium' end;
      k := it.id::text || ':' || md5(txt);
      if exists (select 1 from ms_findings where mission_id = p_mission and details->>'key' = k) then continue; end if;
      insert into ms_findings (mission_id, kind, topic_key, title, description, details, severity, confidence, user_confirmed)
      values (p_mission, 'issue', topic, left(txt, 200), 'ایستگاه «' || it.title || '»: ' || txt,
              jsonb_build_object('source', 'station', 'key', k, 'station', it.title), sev, 1, true);
      n := n + 1;
    end loop;
    -- checklist lines marked «مشکل دارد»
    for x in select * from jsonb_array_elements(case when jsonb_typeof(it.checklist) = 'array' then it.checklist else '[]'::jsonb end) loop
      if coalesce(x->>'result', '') <> 'issue' then continue; end if;
      txt := btrim(coalesce(x->>'text', '')) || case when btrim(coalesce(x->>'note', '')) <> '' then ': ' || btrim(x->>'note') else '' end;
      if txt = '' then continue; end if;
      k := it.id::text || ':' || md5(txt);
      if exists (select 1 from ms_findings where mission_id = p_mission and details->>'key' = k) then continue; end if;
      insert into ms_findings (mission_id, kind, topic_key, title, description, details, severity, confidence, user_confirmed)
      values (p_mission, 'issue', topic, left(txt, 200), 'ایستگاه «' || it.title || '» (چک‌لیست): ' || txt,
              jsonb_build_object('source', 'station', 'key', k, 'station', it.title), 'medium', 1, true);
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function ms_station_findings_sync(uuid) from public, anon;
grant execute on function ms_station_findings_sync(uuid) to authenticated;
