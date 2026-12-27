-- 008 — one risk register. The quantitative analysis kept risks of its own (sch_risk_events) with their own title and chance, so a
-- risk closed or re-assessed in the risk module went on in the simulation with yesterday's figure. The effect on the plan (days,
-- cost, activities) stays here; the title, the chance and whether the risk is still alive are read from the register by risk_id.
-- An event made before and not joined to a risk goes on with its own chance until somebody joins it.
-- Rollback: rollback/008_rollback.sql
update sch_risk_events e set risk_id = null where risk_id is not null and not exists (select 1 from rm_risks r where r.id = e.risk_id);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sch_risk_events_risk_fkey') then
    alter table sch_risk_events add constraint sch_risk_events_risk_fkey foreign key (risk_id) references rm_risks(id) on delete set null;
  end if;
end $$;
create index if not exists idx_sch_risk_events_risk on sch_risk_events (risk_id) where risk_id is not null;

create or replace function sch_risk_event_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if new.risk_id is null or (tg_op = 'UPDATE' and new.risk_id is not distinct from old.risk_id) then return new; end if;
  if not exists (select 1 from rm_risks r join rasta_project_mappings m on m.source_module = 'risk' and m.status = 'confirmed' and m.source_project_id = r.project_id where r.id = new.risk_id and m.master_project_id = new.project_id) then
    raise exception 'risk_of_another_project';
  end if;
  if exists (select 1 from sch_risk_events e where e.project_id = new.project_id and e.risk_id = new.risk_id and e.id <> new.id) then raise exception 'risk_already_in_analysis'; end if;
  return new;
end $f$;
revoke all on function sch_risk_event_guard() from public, anon, authenticated;
create or replace trigger trg_sch_risk_event_guard before insert or update on sch_risk_events for each row execute function sch_risk_event_guard();

-- the register as the simulation needs it, for everyone who may see the project's schedule. The chance is the percentage of the
-- last assessment; without one, the middle of its step on the scale of five.
create or replace function sch_register(p_projects uuid[])
returns table(project_id uuid, risk_id uuid, code text, title text, status text, alive boolean, probability numeric, days integer, cost numeric)
language sql stable security definer set search_path to 'public' as $f$
  select m.master_project_id, r.id, r.code, r.title, r.status, r.status not in ('closed', 'realized'),
    coalesce(case when a.probability_pct is not null then least(100, greatest(0, a.probability_pct)) / 100 end, (coalesce(a.current_probability, r.initial_probability) * 2 - 1) / 10.0)::numeric, r.impact_time_days, r.impact_cost
  from rasta_project_mappings m join rm_risks r on r.project_id = m.source_project_id
  left join lateral (select x.probability_pct, x.current_probability from rm_risk_assessments x where x.risk_id = r.id order by x.review_date desc, x.created_at desc limit 1) a on true
  where m.source_module = 'risk' and m.status = 'confirmed' and m.master_project_id = any(p_projects) and ex_can_view(m.master_project_id) and r.risk_type = 'threat'
  order by r.code
$f$;
revoke all on function sch_register(uuid[]) from public, anon;
grant execute on function sch_register(uuid[]) to authenticated;
