-- 003 — a stakeholder's concern becomes an issue or a risk, and its answer comes back. A concern was followed up here while the same
-- matter was written again, by hand, among the issues or the risks; closing one told the other nothing. sh_concern_raise() makes the
-- issue or the risk once, keeps the link on both sides, and the end of that work closes the concern with its result. While the
-- issue or the risk is open the concern cannot be closed here.
-- Rollback: rollback/003_rollback.sql
alter table sh_concerns add column if not exists issue_id uuid references im_issues(id) on delete set null;
alter table sh_concerns add column if not exists risk_id uuid references rm_risks(id) on delete set null;
create index if not exists idx_sh_concerns_issue on sh_concerns (issue_id) where issue_id is not null;
create index if not exists idx_sh_concerns_risk on sh_concerns (risk_id) where risk_id is not null;

alter table im_issues drop constraint if exists im_issues_source_check;
alter table im_issues add constraint im_issues_source_check check (source in ('manual','lifecycle_action','mission_debrief','land_acquisition','finance','risk','correspondence','meeting','report','import','api','stakeholder'));
alter table rm_risks drop constraint if exists rm_risks_source_check;
alter table rm_risks add constraint rm_risks_source_check check (source in ('manual','mission_debrief','issue','import','meeting','api','ai','lifecycle','kri','stakeholder'));
alter table im_issue_links drop constraint if exists im_issue_links_target_type_check;
alter table im_issue_links add constraint im_issue_links_target_type_check check (target_type in ('issue','risk','decision','task','project','unit','action','mission','finding','land_parcel','document','change','stakeholder'));

create or replace function sh_concern_open(c sh_concerns) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from im_issues i where i.id = c.issue_id and i.stage not in ('closed', 'cancelled', 'duplicate')) or exists (select 1 from rm_risks r where r.id = c.risk_id and r.status not in ('closed', 'realized'))
$f$;
revoke all on function sh_concern_open(sh_concerns) from public, anon, authenticated;

create or replace function sh_concern_raise(p_concern uuid, p_to text) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare c sh_concerns; s sh_stakeholders; v_project uuid; v_id uuid; v_code text; v_who uuid; v_ref text; v_n int; v_text text; v_cat text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_to not in ('issue', 'risk') then raise exception 'unknown_target'; end if;
  select * into c from sh_concerns where id = p_concern for update;
  if not found or not sh_can_access(c.master_project_id) then raise exception 'concern_not_found'; end if;
  if c.status in ('resolved', 'closed') then raise exception 'concern_is_closed'; end if;
  select * into s from sh_stakeholders where id = c.stakeholder_id;
  perform set_config('sh.rpc', '1', true);
  select source_project_id into v_project from rasta_project_mappings where source_module = case p_to when 'issue' then 'issues' else 'risk' end and master_project_id = c.master_project_id and status = 'confirmed' limit 1;
  if v_project is null then raise exception 'no_mapping'; end if;
  select id into v_who from profiles where c.owner_email <> '' and lower(email) = lower(c.owner_email) and deleted_at is null limit 1;
  v_text := concat_ws(E'\n', nullif(c.description, ''), 'از نگرانی ذی‌نفع: ' || s.name || ' (' || s.code || ')');

  if p_to = 'issue' then
    if not (im_is_project_member(v_project) or is_admin_user()) then raise exception 'not_authorized_for_project'; end if;
    select id, code into v_id, v_code from im_issues where id = c.issue_id and stage not in ('closed', 'cancelled', 'duplicate');
    if v_id is not null then return jsonb_build_object('id', v_id, 'code', v_code, 'created', false); end if;
    select count(*) into v_n from im_issues where source = 'stakeholder' and split_part(source_ref_id, ':', 1) = c.id::text;
    v_ref := c.id::text || case when v_n > 0 then ':' || (v_n + 1) else '' end;
    v_cat := case c.category when 'land' then 'land_right_of_way' when 'environment' then 'hse' when 'safety' then 'hse' when 'payment' then 'finance' when 'technical' then 'engineering' when 'legal' then 'contract_commercial' when 'permit' then 'permits' else 'other' end;
    insert into im_issues (project_id, title, description, priority, severity, urgency, category, deadline_days, source, source_ref_type, source_ref_id, source_snapshot, created_by, pursuer_id, owner_id)
    values (v_project, c.title, v_text, c.priority, c.priority, c.priority, v_cat, greatest(1, coalesce(c.due_date - current_date, 7)), 'stakeholder', 'concern', v_ref,
            jsonb_build_object('stakeholder', s.name, 'stakeholder_code', s.code, 'concern_raised_on', c.raised_on), auth.uid(), v_who, coalesce(v_who, auth.uid()))
    returning id, code into v_id, v_code;
    insert into im_issue_links (issue_id, target_type, target_id, target_label, relation) values (v_id, 'stakeholder', s.id::text, s.code || ' · ' || s.name, 'derived_from') on conflict do nothing;
    update sh_concerns set issue_id = v_id, status = 'in_progress', updated_at = now() where id = c.id;
  else
    if not (rm_can_edit(v_project) or is_admin_user()) then raise exception 'not_authorized_for_project'; end if;
    select id, code into v_id, v_code from rm_risks where id = c.risk_id and status not in ('closed', 'realized');
    if v_id is not null then return jsonb_build_object('id', v_id, 'code', v_code, 'created', false); end if;
    select count(*) into v_n from rm_risks where external_system = 'stakeholders' and split_part(external_id, ':', 1) = c.id::text;
    v_ref := c.id::text || case when v_n > 0 then ':' || (v_n + 1) else '' end;
    v_cat := case c.category when 'land' then 'land' when 'environment' then 'hse' when 'safety' then 'hse' when 'schedule' then 'schedule' when 'payment' then 'cost' when 'technical' then 'engineering' when 'legal' then 'legal' when 'permit' then 'permits' else 'stakeholders' end;
    if not exists (select 1 from rm_categories where key = v_cat) then v_cat := 'other'; end if;
    -- a first figure to be assessed: the chance in the middle, the effect from the concern's priority
    insert into rm_risks (project_id, code, title, description, category, risk_type, owner_id, initial_probability, initial_impact, created_by, cause, source, source_ref_type, source_ref_id, source_snapshot, external_system, external_id, sync_status, synced_at, review_requested_at, review_request_reason)
    values (v_project, '', left(c.title, 300), v_text, v_cat, 'threat', coalesce(v_who, auth.uid()), 3, case c.priority when 'critical' then 5 when 'high' then 4 when 'medium' then 3 else 2 end, auth.uid(), 'نگرانی ' || s.name, 'stakeholder', 'concern', c.id::text,
            jsonb_build_object('stakeholder', s.name, 'stakeholder_code', s.code, 'concern_raised_on', c.raised_on), 'stakeholders', v_ref, 'synced', now(), now(), 'از نگرانی ذی‌نفع ساخته شد؛ احتمال و اثر ارزیابی شود')
    returning id, code into v_id, v_code;
    update sh_concerns set risk_id = v_id, status = 'in_progress', updated_at = now() where id = c.id;
  end if;
  return jsonb_build_object('id', v_id, 'code', v_code, 'created', true);
end $f$;
revoke all on function sh_concern_raise(uuid, text) from public, anon;
grant execute on function sh_concern_raise(uuid, text) to authenticated;

-- where the issues and risks of a project's concerns stand, also for those who only work with the stakeholders
create or replace function sh_concern_work(p_project uuid) returns table(concern_id uuid, target text, ref_id uuid, code text, state text, done boolean) language sql stable security definer set search_path to 'public' as $f$
  select c.id, 'issue', i.id, i.code, i.stage, i.stage in ('closed', 'cancelled', 'duplicate') from sh_concerns c join im_issues i on i.id = c.issue_id where c.master_project_id = p_project and sh_can_access(p_project)
  union all
  select c.id, 'risk', r.id, r.code, r.status, r.status in ('closed', 'realized') from sh_concerns c join rm_risks r on r.id = c.risk_id where c.master_project_id = p_project and sh_can_access(p_project)
$f$;
revoke all on function sh_concern_work(uuid) from public, anon;
grant execute on function sh_concern_work(uuid) to authenticated;

create or replace function sh_concern_answer() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare c sh_concerns; j jsonb := to_jsonb(new); v_answer text; v_back boolean;
begin
  if tg_table_name = 'im_issues' then
    if j->>'stage' not in ('closed', 'reopened', 'returned') then return null; end if;
    v_back := j->>'stage' <> 'closed'; v_answer := concat_ws('؛ ', 'مانع ' || (j->>'code') || ' بسته شد', nullif(trim(j->>'resolution_summary'), ''));
  else
    if j->>'status' = 'closed' then v_back := false; elsif to_jsonb(old)->>'status' = 'closed' then v_back := true; else return null; end if;
    v_answer := concat_ws('؛ ', 'ریسک ' || (j->>'code') || ' بسته شد', nullif(trim(j->>'closed_reason'), ''));
  end if;
  for c in select * from sh_concerns where case when tg_table_name = 'im_issues' then issue_id = new.id else risk_id = new.id end loop
    if v_back then
      update sh_concerns set status = 'in_progress', resolved_on = null, updated_at = now() where id = c.id and status in ('resolved', 'closed');
    elsif c.status in ('open', 'in_progress') and not sh_concern_open(c) then
      update sh_concerns set status = 'resolved', resolved_on = current_date, resolution = concat_ws(E'\n', nullif(trim(resolution), ''), v_answer), updated_at = now() where id = c.id;
    end if;
  end loop;
  return null;
end $f$;
revoke all on function sh_concern_answer() from public, anon, authenticated;
create or replace trigger trg_sh_concern_answer after update on im_issues for each row when (old.stage is distinct from new.stage) execute function sh_concern_answer();
create or replace trigger trg_sh_concern_answer after update on rm_risks for each row when (old.status is distinct from new.status) execute function sh_concern_answer();

create or replace function sh_concern_guard() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  -- the links are written by sh_concern_raise() (and cleared when the issue or the risk is deleted), never by hand
  if coalesce(current_setting('sh.rpc', true), '') <> '1' and (
       (new.issue_id is not null and (tg_op = 'INSERT' or new.issue_id is distinct from old.issue_id)) or (new.risk_id is not null and (tg_op = 'INSERT' or new.risk_id is distinct from old.risk_id))
    or (tg_op = 'UPDATE' and ((new.issue_id is null and exists (select 1 from im_issues where id = old.issue_id)) or (new.risk_id is null and exists (select 1 from rm_risks where id = old.risk_id))))) then raise exception 'link_by_hand'; end if;
  if tg_op = 'INSERT' then return new; end if;
  if new.status in ('resolved', 'closed') and old.status in ('open', 'in_progress') and sh_concern_open(new) then raise exception 'concern_work_is_open'; end if;
  return new;
end $f$;
revoke all on function sh_concern_guard() from public, anon, authenticated;
create or replace trigger trg_sh_concern_guard before insert or update on sh_concerns for each row execute function sh_concern_guard();
