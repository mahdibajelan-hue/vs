drop function if exists sch_register(uuid[]);
drop trigger if exists trg_sch_risk_event_guard on sch_risk_events;
drop function if exists sch_risk_event_guard();
drop index if exists idx_sch_risk_events_risk;
alter table sch_risk_events drop constraint if exists sch_risk_events_risk_fkey;
