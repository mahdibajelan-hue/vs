-- missions 023 — phase 4 of the visit plan: what is still open before a visit, handing a whole report's findings to
-- Issue management at once, and learning the plan templates from the trips already made.
--
--   ms_previsit(mission)            the open items of earlier visits to the same project (or, without a project, the
--                                   same destination), for the plan and the kickoff station of the new visit:
--                                     issue    a finding handed to Issue management whose issue is not closed yet
--                                     finding  a high / critical problem of an earlier report not handed over yet
--                                     station  a station of a finished trip that was left planned / partial
--   ms_transfer_findings_bulk(mission, target)
--                                   hands every not rejected, not yet transferred, not confidential finding of one kind (issues → Issue
--                                   management) over through the existing ms_transfer_finding, one by one; a finding
--                                   that cannot go (no project mapping …) is reported back, the others still go.
--   ms_template_learning()          what the trips say about the templates: stations people add by hand again and again
--                                   (candidates to add), and template stations that are mostly left undone
--                                   (candidates to drop). The template owners apply them in «قالب‌های برنامه».
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/missions_023_rollback.sql

create or replace function ms_previsit(p_mission uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m ms_missions; r jsonb;
begin
  select * into m from ms_missions where id = p_mission;
  if not found then raise exception 'mission_not_found'; end if;
  if not (ms_can_view(p_mission) or ms_can_plan(p_mission)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  with prev as (
    select x.* from ms_missions x
     where x.id <> m.id and x.status <> 'cancelled'
       and x.start_date <= coalesce(m.start_date, current_date)
       and (case when m.master_project_id is not null then x.master_project_id = m.master_project_id
                 else x.master_project_id is null and btrim(lower(x.destination)) = btrim(lower(m.destination)) end)
  )
  select coalesce(jsonb_agg(row order by row->>'rank', row->>'date' desc), '[]'::jsonb) into r from (
    -- handed to Issue management, still open there
    select jsonb_build_object('kind', 'issue', 'rank', '1', 'id', f.id, 'title', f.title, 'severity', f.severity,
             'status', i.status, 'linked_id', i.id, 'mission', p.code, 'mission_id', p.id, 'date', p.start_date) as row
      from prev p join ms_findings f on f.mission_id = p.id
      join im_issues i on i.id = f.transferred_id
     where f.transferred_to = 'issue' and i.status not in ('closed', 'cancelled', 'duplicate')
    union all
    -- serious problems written but never handed over
    select jsonb_build_object('kind', 'finding', 'rank', '2', 'id', f.id, 'title', f.title, 'severity', f.severity,
             'status', f.approval, 'mission', p.code, 'mission_id', p.id, 'date', p.start_date)
      from prev p join ms_findings f on f.mission_id = p.id
     where f.kind in ('issue', 'risk') and f.transferred_id is null and f.severity in ('high', 'critical')
       and coalesce(f.confidential, false) = false
    union all
    -- stations left undone on a finished trip
    select jsonb_build_object('kind', 'station', 'rank', '3', 'id', pi.id, 'title', pi.title, 'severity', null,
             'status', pi.status, 'note', pi.note, 'mission', p.code, 'mission_id', p.id, 'date', p.start_date,
             'template_key', pi.template_key, 'station_key', pi.station_key, 'minutes', pi.minutes, 'guidance', pi.guidance)
      from prev p join ms_plan_items pi on pi.mission_id = p.id
     where pi.status in ('planned', 'partial')
       and p.status in ('debrief', 'report_review', 'revision_requested', 'ready_for_claim', 'claimed')
  ) q;
  return r;
end $$;
revoke all on function ms_previsit(uuid) from public, anon;
grant execute on function ms_previsit(uuid) to authenticated;

create or replace function ms_transfer_findings_bulk(p_mission uuid, p_target text default 'issue', p_params jsonb default '{}'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare f record; ok int := 0; failed jsonb := '[]'::jsonb; v_kind text;
begin
  if not ms_is_manager() then raise exception 'manager_only' using errcode = '42501'; end if;
  v_kind := case p_target when 'issue' then 'issue' when 'risk' then 'risk' when 'action' then 'action' else null end;
  if v_kind is null then raise exception 'unknown_target'; end if;
  for f in select id, title from ms_findings
            where mission_id = p_mission and ms_findings.kind = v_kind and transferred_id is null and coalesce(approval, '') <> 'rejected'
              and coalesce(confidential, false) = false
            order by created_at loop
    begin
      perform ms_transfer_finding(f.id, p_target, p_params);
      ok := ok + 1;
    exception when others then
      failed := failed || jsonb_build_object('id', f.id, 'title', f.title, 'error', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('transferred', ok, 'failed', failed);
end $$;
revoke all on function ms_transfer_findings_bulk(uuid, text, jsonb) from public, anon;
grant execute on function ms_transfer_findings_bulk(uuid, text, jsonb) to authenticated;

create or replace function ms_template_learning()
returns jsonb language sql stable security definer set search_path = public as $$
  with done_trips as (
    select id, coalesce(discipline, '') as discipline, coalesce(visit_type, '') as visit_type from ms_missions
     where status in ('debrief', 'report_review', 'revision_requested', 'ready_for_claim', 'claimed')
  ),
  custom as (   -- stations written by hand (not from a template), by their normalised title
    select regexp_replace(lower(btrim(pi.title)), '\s+', ' ', 'g') as norm, min(pi.title) as title,
           count(distinct pi.mission_id) as trips, round(avg(pi.minutes)) as minutes,
           mode() within group (order by t.discipline) as discipline,
           (select mode() within group (order by o.template_key) from ms_plan_items o
             where o.mission_id = any (array_agg(pi.mission_id)) and o.template_key <> '') as template_key,
           (array_agg(pi.guidance order by length(pi.guidance) desc))[1] as guidance
      from ms_plan_items pi join done_trips t on t.id = pi.mission_id
     where pi.template_key = '' and pi.status in ('done', 'partial')
     group by 1
    having count(distinct pi.mission_id) >= 2
  ),
  used as (     -- template stations and how often they were left undone
    select pi.template_key, pi.station_key, min(pi.title) as title,
           count(*) as uses, count(*) filter (where pi.status = 'planned') as undone
      from ms_plan_items pi join done_trips t on t.id = pi.mission_id
     where pi.template_key <> '' and pi.station_key <> ''
     group by 1, 2
  )
  select jsonb_build_object(
    'add', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'trips', trips, 'minutes', minutes, 'discipline', discipline,
             'template_key', template_key, 'guidance', coalesce(guidance, '')) order by trips desc, title) from custom), '[]'::jsonb),
    'drop', coalesce((select jsonb_agg(jsonb_build_object('template_key', template_key, 'station_key', station_key, 'title', title,
             'uses', uses, 'undone', undone) order by undone::numeric / uses desc)
             from used where uses >= 3 and undone::numeric / uses >= 0.6), '[]'::jsonb));
$$;
revoke all on function ms_template_learning() from public, anon;
grant execute on function ms_template_learning() to authenticated;
