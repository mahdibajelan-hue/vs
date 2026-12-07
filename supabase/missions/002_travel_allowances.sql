-- ============================================================================
-- Missions: travellers, legs, tickets and mission allowances (اقلام مشمول هزینهٔ مأموریت)
-- ============================================================================
-- Extends the existing missions module (schema.sql sections 61–67); nothing is duplicated:
--   * identity of people with a Farin account stays in the user centre: profiles (name, phone, position) and the new
--     user_hr_info (personnel code, national code, birth date, unit), editable only by system admins there. A mission
--     stores only the user id; ms_participant_identity() reads the identity live for the people allowed to see it.
--   * companions without an account are typed once on the mission (ms_participants, checked in the screen).
--   * ms_legs: the outbound and the return trip, each with its own transport and the applicant's PROPOSED time.
--   * ms_tickets: the ticket of each person on each ticketed leg (actual times), by the support officer (new role
--     «support») or Administrative Affairs. Changes stay possible after issuing; ms_change_log keeps every version.
--   * ms_allowance_rules: the meal windows, the lodging check time, day rounding — settings, not code.
--   * ms_allowances: per person, the calculated counts and the final counts (a reason is required when they differ),
--     approved by Administrative Affairs before the claim.
-- Workflow (ms_transition) keeps its steps; the ticket step is skipped when no leg needs a ticket.
-- Rollback: supabase/execution/rollback/missions_002_rollback.sql (by hand only).
-- ============================================================================

-- ── personnel data of a user (user centre) — not in profiles, which every signed-in user can read
create table if not exists user_hr_info (
  user_id uuid primary key references profiles (id) on delete cascade,
  personnel_code text not null default '',
  national_id text not null default '' check (national_id = '' or national_id ~ '^[0-9]{10}$'),
  birth_date date,
  org_unit text not null default '',
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
create unique index if not exists user_hr_info_personnel_code on user_hr_info (personnel_code) where personnel_code <> '';
alter table user_hr_info enable row level security;
drop policy if exists user_hr_info_select on user_hr_info;
create policy user_hr_info_select on user_hr_info for select to authenticated using (user_id = auth.uid() or is_admin_user());
drop policy if exists user_hr_info_write on user_hr_info;
create policy user_hr_info_write on user_hr_info for all to authenticated using (is_admin_user()) with check (is_admin_user());
grant select, insert, update on user_hr_info to authenticated;

-- ── the support officer (tickets); Administrative Affairs may still do it, as before
alter table ms_roles drop constraint if exists ms_roles_role_check;
alter table ms_roles add constraint ms_roles_role_check check (role in ('executive', 'admin_affairs', 'employee', 'support'));
create or replace function ms_is_support()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from ms_roles where user_id = auth.uid() and role in ('support', 'admin_affairs'));
$$;
grant execute on function ms_is_support() to authenticated;
-- the support officer sees the missions that are past approval (to book their tickets), never drafts
create or replace function ms_can_view(p_mission_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from ms_missions m
    where m.id = p_mission_id
      and (m.requester_id = auth.uid() or m.approver_id = auth.uid() or ms_is_manager() or ms_is_admin_affairs()
           or (ms_is_support() and m.status in ('ticketing', 'approved', 'debrief', 'report_review', 'revision_requested', 'ready_for_claim', 'claimed')))
      and (not ms_is_interested(m.id) or m.final_approved_at is not null)
  );
$$;
drop policy if exists "ms_missions_select" on ms_missions;
create policy "ms_missions_select" on ms_missions for select
  using (
    (requester_id = auth.uid() or approver_id = auth.uid() or ms_is_manager() or ms_is_admin_affairs()
     or (ms_is_support() and status in ('ticketing', 'approved', 'debrief', 'report_review', 'revision_requested', 'ready_for_claim', 'claimed')))
    and (requester_id = auth.uid() or final_approved_at is not null or not ms_is_interested(id))
  );

-- the request's travel part may be edited by the applicant while it is a draft / returned, or by a manager
create or replace function ms_can_edit_request(p_mission uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from ms_missions m where m.id = p_mission
    and ((m.requester_id = auth.uid() and m.status in ('draft', 'returned')) or ms_is_manager()));
$$;
grant execute on function ms_can_edit_request(uuid) to authenticated;
create or replace function ms_mission_status(p_mission uuid)
returns text language sql stable security definer set search_path = public as $$ select status from ms_missions where id = p_mission $$;

-- ── travellers: the applicant (one row, created automatically) and the companions
create table if not exists ms_participants (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references ms_missions (id) on delete cascade,
  role text not null default 'companion' check (role in ('requester', 'companion')),
  user_id uuid references profiles (id),
  -- typed only for people without an account; for user_id rows they stay empty (the user centre is the source)
  full_name text not null default '',
  personnel_code text not null default '',
  national_id text not null default '' check (national_id = '' or national_id ~ '^[0-9]{10}$'),
  birth_date date,
  phone text not null default '',
  job_title text not null default '',
  org_unit text not null default '',
  sort int not null default 0,
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
create unique index if not exists ms_participants_one_requester on ms_participants (mission_id) where role = 'requester';
create unique index if not exists ms_participants_user on ms_participants (mission_id, user_id) where user_id is not null;
create index if not exists ms_participants_mission on ms_participants (mission_id);
create or replace function ms_participant_clean() returns trigger language plpgsql as $$
begin
  if new.user_id is not null then
    new.full_name := ''; new.personnel_code := ''; new.national_id := ''; new.birth_date := null; new.phone := ''; new.job_title := ''; new.org_unit := '';
  elsif btrim(new.full_name) = '' then
    raise exception 'participant_name_required';
  end if;
  return new;
end $$;
drop trigger if exists trg_ms_participant_clean on ms_participants;
create trigger trg_ms_participant_clean before insert or update on ms_participants for each row execute function ms_participant_clean();

-- the applicant is a traveller of every mission, from the moment it is created
create or replace function ms_add_requester_participant() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into ms_participants (mission_id, role, user_id, sort) values (new.id, 'requester', new.requester_id, 0) on conflict do nothing;
  return new;
end $$;
drop trigger if exists trg_ms_add_requester on ms_missions;
create trigger trg_ms_add_requester after insert on ms_missions for each row execute function ms_add_requester_participant();

-- ── the two trips
create table if not exists ms_legs (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references ms_missions (id) on delete cascade,
  direction text not null check (direction in ('out', 'back')),
  origin text not null default '',
  destination text not null default '',
  transport text check (transport in ('air', 'rail', 'bus', 'company_car', 'contractor_car')),
  proposed_date date,
  proposed_time text check (proposed_time is null or proposed_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  note text not null default '',
  vehicle jsonb not null default '{}'::jsonb,       -- supplier, vehicleType, plate, driver (company / contractor car)
  updated_by uuid default auth.uid(), updated_at timestamptz not null default now(),
  unique (mission_id, direction)
);

-- ── tickets: one per person per leg
create table if not exists ms_tickets (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references ms_missions (id) on delete cascade,
  leg_id uuid not null references ms_legs (id) on delete cascade,
  participant_id uuid not null references ms_participants (id) on delete cascade,
  carrier text not null default '',
  ticket_no text not null default '',
  seat text not null default '',
  depart_date date,
  depart_time text check (depart_time is null or depart_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  arrive_date date,
  arrive_time text check (arrive_time is null or arrive_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  price numeric check (price is null or price >= 0),
  file_path text,
  note text not null default '',
  updated_by uuid default auth.uid(), updated_at timestamptz not null default now(),
  unique (leg_id, participant_id)
);
create index if not exists ms_tickets_mission on ms_tickets (mission_id);

-- ── the rules of the calculation (one row)
create table if not exists ms_allowance_rules (
  id int primary key default 1 check (id = 1),
  rules jsonb not null default '{}'::jsonb,
  updated_by uuid default auth.uid(), updated_at timestamptz not null default now()
);
insert into ms_allowance_rules (id, rules) values (1, '{
  "breakfast": {"from": "06:00", "to": "09:00"},
  "lunch": {"from": "12:00", "to": "15:00"},
  "dinner": {"from": "18:00", "to": "24:00"},
  "lodgingCheck": "01:00", "dayMode": "ceil", "endBasis": "departure"}'::jsonb) on conflict (id) do nothing;

-- ── allowances per person: calculated and final kept apart
create table if not exists ms_allowances (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references ms_missions (id) on delete cascade,
  participant_id uuid not null references ms_participants (id) on delete cascade,
  computed jsonb not null,                -- {days, breakfast, lunch, dinner, lodging}
  final jsonb not null,
  lodging_type text check (lodging_type in ('hotel', 'guesthouse', 'caravan')),
  reason text not null default '',
  explanation jsonb not null default '{}'::jsonb,   -- start, end, hours, lines, the rules used
  status text not null default 'draft' check (status in ('draft', 'approved')),
  approved_by uuid, approved_at timestamptz,
  updated_by uuid default auth.uid(), updated_at timestamptz not null default now(),
  unique (participant_id),
  check (final = computed or btrim(reason) <> '')
);
create index if not exists ms_allowances_mission on ms_allowances (mission_id);

-- ── change log: who changed what, before and after
create table if not exists ms_change_log (
  id bigserial primary key,
  mission_id uuid not null,
  table_name text not null,
  row_id uuid,
  op text not null,
  before jsonb, after jsonb,
  actor_id uuid default auth.uid(),
  at timestamptz not null default now()
);
create index if not exists ms_change_log_mission on ms_change_log (mission_id, at);
create or replace function ms_change_log_fn() returns trigger language plpgsql security definer set search_path = public as $$
declare v_old jsonb; v_new jsonb; v_mid uuid; v_id uuid;
begin
  v_old := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_mid := coalesce((v_new ->> 'mission_id'), (v_old ->> 'mission_id'), (v_new ->> 'id'), (v_old ->> 'id'))::uuid;
  v_id := coalesce((v_new ->> 'id'), (v_old ->> 'id'))::uuid;
  if tg_op = 'UPDATE' then
    -- only the fields that changed (bookkeeping columns left out)
    select jsonb_object_agg(k, v_old -> k), jsonb_object_agg(k, v_new -> k) into v_old, v_new
      from jsonb_object_keys(v_new) k
     where (v_new -> k) is distinct from (v_old -> k) and k not in ('updated_at', 'updated_by');
    if v_new is null then return new; end if;
  end if;
  insert into ms_change_log (mission_id, table_name, row_id, op, before, after) values (v_mid, tg_table_name, v_id, lower(tg_op), v_old, v_new);
  return case when tg_op = 'DELETE' then old else new end;
end $$;
do $$ declare t text; begin
  foreach t in array array['ms_participants', 'ms_legs', 'ms_tickets', 'ms_allowances'] loop
    execute format('drop trigger if exists trg_%1$s_log on %1$s', t);
    execute format('create trigger trg_%1$s_log after insert or update or delete on %1$s for each row execute function ms_change_log_fn()', t);
  end loop;
end $$;
drop trigger if exists trg_ms_missions_log on ms_missions;
create trigger trg_ms_missions_log after update on ms_missions for each row execute function ms_change_log_fn();
create or replace function ms_touch() returns trigger language plpgsql as $$ begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end $$;
do $$ declare t text; begin
  foreach t in array array['ms_legs', 'ms_tickets', 'ms_allowances'] loop
    execute format('drop trigger if exists trg_%1$s_touch on %1$s', t);
    execute format('create trigger trg_%1$s_touch before update on %1$s for each row execute function ms_touch()', t);
  end loop;
end $$;

-- ── access
alter table ms_participants enable row level security;
alter table ms_legs enable row level security;
alter table ms_tickets enable row level security;
alter table ms_allowance_rules enable row level security;
alter table ms_allowances enable row level security;
alter table ms_change_log enable row level security;

drop policy if exists ms_participants_sel on ms_participants;
create policy ms_participants_sel on ms_participants for select to authenticated using (ms_can_view(mission_id));
drop policy if exists ms_participants_write on ms_participants;
create policy ms_participants_write on ms_participants for all to authenticated
  using (ms_can_edit_request(mission_id) and role = 'companion') with check (ms_can_edit_request(mission_id) and role = 'companion');

drop policy if exists ms_legs_sel on ms_legs;
create policy ms_legs_sel on ms_legs for select to authenticated using (ms_can_view(mission_id));
drop policy if exists ms_legs_write on ms_legs;
create policy ms_legs_write on ms_legs for all to authenticated using (ms_can_edit_request(mission_id)) with check (ms_can_edit_request(mission_id));
-- the support officer completes the car details (plate, driver) after approval
drop policy if exists ms_legs_support on ms_legs;
create policy ms_legs_support on ms_legs for update to authenticated
  using (ms_is_support() and ms_mission_status(mission_id) in ('ticketing', 'approved', 'debrief'))
  with check (ms_is_support() and ms_mission_status(mission_id) in ('ticketing', 'approved', 'debrief'));

drop policy if exists ms_tickets_sel on ms_tickets;
create policy ms_tickets_sel on ms_tickets for select to authenticated using (ms_can_view(mission_id));
drop policy if exists ms_tickets_write on ms_tickets;
create policy ms_tickets_write on ms_tickets for all to authenticated
  using (ms_is_support() and ms_mission_status(mission_id) in ('ticketing', 'approved', 'debrief', 'report_review', 'revision_requested', 'ready_for_claim'))
  with check (ms_is_support() and ms_mission_status(mission_id) in ('ticketing', 'approved', 'debrief', 'report_review', 'revision_requested', 'ready_for_claim'));

drop policy if exists ms_allowance_rules_sel on ms_allowance_rules;
create policy ms_allowance_rules_sel on ms_allowance_rules for select to authenticated using (true);
drop policy if exists ms_allowance_rules_write on ms_allowance_rules;
create policy ms_allowance_rules_write on ms_allowance_rules for update to authenticated using (is_admin_user()) with check (is_admin_user());

-- allowances are written by the mission's approver / a manager or Administrative Affairs, never by the applicant;
-- once approved only Administrative Affairs may change them (and the change is logged)
drop policy if exists ms_allowances_sel on ms_allowances;
create policy ms_allowances_sel on ms_allowances for select to authenticated using (ms_can_view(mission_id));
drop policy if exists ms_allowances_write on ms_allowances;
create policy ms_allowances_write on ms_allowances for all to authenticated
  using (ms_is_admin_affairs() or (status = 'draft' and (ms_is_manager() or exists (select 1 from ms_missions m where m.id = mission_id and m.approver_id = auth.uid()))))
  with check (ms_is_admin_affairs() or (status = 'draft' and (ms_is_manager() or exists (select 1 from ms_missions m where m.id = mission_id and m.approver_id = auth.uid()))));

drop policy if exists ms_change_log_sel on ms_change_log;
create policy ms_change_log_sel on ms_change_log for select to authenticated using (ms_can_view(mission_id));

grant select, insert, update, delete on ms_participants, ms_legs, ms_tickets to authenticated;
grant select, insert, update on ms_allowances to authenticated;
grant select, update on ms_allowance_rules to authenticated;
grant select on ms_change_log to authenticated;

-- ── identity of the travellers, for the people who may see the mission (reports, ticket requests)
create or replace function ms_participant_identity(p_mission uuid)
returns table (participant_id uuid, role text, user_id uuid, full_name text, personnel_code text, national_id text, birth_date date, phone text, job_title text, org_unit text, sort int)
language sql stable security definer set search_path = public as $$
  select p.id, p.role, p.user_id,
         case when p.user_id is null then p.full_name else coalesce(pr.full_name, '') end,
         case when p.user_id is null then p.personnel_code else coalesce(h.personnel_code, '') end,
         case when p.user_id is null then p.national_id else coalesce(h.national_id, '') end,
         case when p.user_id is null then p.birth_date else h.birth_date end,
         case when p.user_id is null then p.phone else coalesce(pr.phone, '') end,
         case when p.user_id is null then p.job_title else coalesce(pr.position_title, '') end,
         case when p.user_id is null then p.org_unit else coalesce(nullif(h.org_unit, ''), pr.organization, '') end,
         p.sort
    from ms_participants p
    left join profiles pr on pr.id = p.user_id
    left join user_hr_info h on h.user_id = p.user_id
   where p.mission_id = p_mission and ms_can_view(p_mission)
   order by p.role desc, p.sort, p.created_at;
$$;
revoke all on function ms_participant_identity(uuid) from public, anon;
grant execute on function ms_participant_identity(uuid) to authenticated;

-- ── Administrative Affairs approves the allowances of every traveller of a mission
create or replace function ms_approve_allowances(p_mission uuid)
returns int language plpgsql security definer set search_path = public as $$
declare m ms_missions%rowtype; n int;
begin
  if not ms_is_admin_affairs() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into m from ms_missions where id = p_mission;
  if not found then raise exception 'mission_not_found'; end if;
  if m.requester_id = auth.uid() and not is_admin_user() then raise exception 'cannot_approve_own'; end if;
  if exists (select 1 from ms_participants p where p.mission_id = p_mission and not exists (select 1 from ms_allowances a where a.participant_id = p.id)) then
    raise exception 'allowances_incomplete';
  end if;
  update ms_allowances set status = 'approved', approved_by = auth.uid(), approved_at = now() where mission_id = p_mission and status = 'draft';
  get diagnostics n = row_count;
  insert into ms_events (mission_id, actor_id, event, comment, detail) values (p_mission, auth.uid(), 'approve_allowances', '', jsonb_build_object('rows', n));
  return n;
end $$;
revoke all on function ms_approve_allowances(uuid) from public, anon;
grant execute on function ms_approve_allowances(uuid) to authenticated;

-- ── ticket files: private bucket «ms-tickets», path «<mission id>/<file>»
insert into storage.buckets (id, name, public, file_size_limit) values ('ms-tickets', 'ms-tickets', false, 10485760) on conflict (id) do nothing;
create or replace function ms_path_mission(p_name text) returns uuid language plpgsql immutable set search_path to 'public' as $f$
begin return split_part(p_name, '/', 1)::uuid; exception when others then return null; end $f$;
drop policy if exists ms_tickets_obj_read on storage.objects;
create policy ms_tickets_obj_read on storage.objects for select to authenticated using (bucket_id = 'ms-tickets' and ms_can_view(ms_path_mission(name)));
drop policy if exists ms_tickets_obj_write on storage.objects;
create policy ms_tickets_obj_write on storage.objects for insert to authenticated with check (bucket_id = 'ms-tickets' and ms_is_support());

-- ── workflow: same steps; the travel part is checked when the request is sent and when the ticket is issued
create or replace function ms_transition(p_mission_id uuid, p_action text, p_comment text default '', p_data jsonb default '{}'::jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare
  m ms_missions%rowtype;
  v_new text;
  v_is_req boolean;
  v_is_mgr boolean;
  v_is_aa boolean;
  v_is_sup boolean;
  v_interested boolean;
  v_has_legs boolean;
  v_needs boolean;
begin
  select * into m from ms_missions where id = p_mission_id for update;
  if not found then raise exception 'mission_not_found'; end if;
  v_is_req := m.requester_id = auth.uid();
  v_interested := ms_is_interested(p_mission_id);
  v_is_mgr := (ms_is_manager() or m.approver_id = auth.uid()) and not v_interested;
  v_is_aa := ms_is_admin_affairs();
  v_is_sup := ms_is_support();
  if v_interested and not v_is_req then raise exception 'conflict_of_interest'; end if;
  if not (v_is_req or v_is_mgr or v_is_aa or v_is_sup) then raise exception 'forbidden'; end if;
  -- only legs planned through the new form (transport chosen) count; backfilled legacy legs keep the old behaviour
  v_has_legs := exists (select 1 from ms_legs where mission_id = m.id and transport is not null);
  v_needs := case when v_has_legs then exists (select 1 from ms_legs where mission_id = m.id and transport in ('air', 'rail', 'bus')) else m.needs_ticket end;

  if p_action = 'submit_request' and v_is_req and m.status in ('draft', 'returned') then
    if not exists (select 1 from ms_objectives where mission_id = m.id) then raise exception 'objectives_required'; end if;
    if (select count(*) from ms_legs l where l.mission_id = m.id and l.origin <> '' and l.destination <> '' and l.transport is not null
          and l.proposed_date is not null and l.proposed_time is not null) < 2 then raise exception 'legs_incomplete'; end if;
    v_new := 'pending_approval';
  elsif p_action = 'approve_request' and v_is_mgr and m.status = 'pending_approval' then
    if m.requester_id = auth.uid() and not is_admin_user() then raise exception 'cannot_approve_own'; end if;
    v_new := case when v_needs then 'ticketing' else 'approved' end;
  elsif p_action = 'return_request' and v_is_mgr and m.status = 'pending_approval' then v_new := 'returned';
  elsif p_action = 'reject_request' and v_is_mgr and m.status = 'pending_approval' then v_new := 'rejected';
  elsif p_action = 'issue_ticket' and (v_is_aa or v_is_sup) and m.status = 'ticketing' then
    if v_has_legs and exists (
      select 1 from ms_legs l join ms_participants p on p.mission_id = l.mission_id
       where l.mission_id = m.id and l.transport in ('air', 'rail', 'bus')
         and not exists (select 1 from ms_tickets t where t.leg_id = l.id and t.participant_id = p.id and t.depart_date is not null and t.depart_time is not null)
    ) then raise exception 'tickets_incomplete'; end if;
    v_new := 'approved';
  elsif p_action = 'return_ticket' and (v_is_aa or v_is_sup) and m.status = 'ticketing' then v_new := 'returned';
  elsif p_action = 'start_debrief' and v_is_req and m.status = 'approved' then v_new := 'debrief';
  elsif p_action = 'submit_report' and v_is_req and m.status in ('debrief', 'revision_requested') then
    if not exists (select 1 from ms_reports where mission_id = m.id) then raise exception 'report_required'; end if;
    if not exists (select 1 from user_signatures where user_id = auth.uid()) then raise exception 'signature_required'; end if;
    v_new := 'report_review';
  elsif p_action = 'return_report' and v_is_mgr and m.status = 'report_review' then v_new := 'revision_requested';
  elsif p_action = 'approve_report' and v_is_mgr and m.status = 'report_review' then
    if m.requester_id = auth.uid() and not is_admin_user() then raise exception 'cannot_approve_own'; end if;
    v_new := 'ready_for_claim';
  elsif p_action = 'approve_claim' and v_is_aa and m.status = 'ready_for_claim' then
    if m.requester_id = auth.uid() and not is_admin_user() then raise exception 'cannot_approve_own'; end if;
    if v_has_legs and exists (select 1 from ms_participants p where p.mission_id = m.id
         and not exists (select 1 from ms_allowances a where a.participant_id = p.id and a.status = 'approved')) then
      raise exception 'allowances_not_approved';
    end if;
    v_new := 'claimed';
  elsif p_action = 'cancel' and (v_is_req or v_is_mgr) and m.status in ('draft', 'pending_approval', 'returned', 'ticketing', 'approved') then v_new := 'cancelled';
  else
    raise exception 'invalid_transition';
  end if;

  perform set_config('ms.transition', 'on', true);
  update ms_missions set
    status = v_new,
    needs_ticket = v_needs,
    manager_comment = case when p_action in ('approve_request', 'return_request', 'reject_request', 'return_report', 'approve_report') then coalesce(p_comment, '') else manager_comment end,
    admin_comment = case when p_action in ('issue_ticket', 'return_ticket', 'approve_claim') then coalesce(p_comment, '') else admin_comment end,
    ticket = case when p_action = 'issue_ticket' and p_data <> '{}'::jsonb then p_data else ticket end,
    ticket_issued_at = case when p_action = 'issue_ticket' then now() else ticket_issued_at end,
    ticket_issued_by = case when p_action = 'issue_ticket' then auth.uid() else ticket_issued_by end,
    submitted_at = case when p_action = 'submit_request' then now() else submitted_at end,
    approved_at = case when p_action = 'approve_request' then now() else approved_at end,
    approver_id = case when p_action = 'approve_request' and approver_id is null then auth.uid() else approver_id end,
    debrief_started_at = case when p_action = 'start_debrief' then now() else debrief_started_at end,
    report_submitted_at = case when p_action = 'submit_report' then now() else report_submitted_at end,
    final_approved_at = case when p_action = 'approve_report' then now() else final_approved_at end,
    claimed_at = case when p_action = 'approve_claim' then now() else claimed_at end,
    claim_approved_by = case when p_action = 'approve_claim' then auth.uid() else claim_approved_by end
  where id = m.id;

  if p_action = 'submit_report' then
    update ms_reports set status = 'submitted', submitted_at = now(),
           signature = jsonb_build_object(
             'image', (select image from user_signatures where user_id = auth.uid()),
             'name', coalesce((select full_name from profiles where id = auth.uid()), ''),
             'position', m.requester_position,
             'signedAt', now())
     where mission_id = m.id and version = (select max(version) from ms_reports where mission_id = m.id);
  elsif p_action = 'return_report' then
    update ms_reports set status = 'returned'
     where mission_id = m.id and version = (select max(version) from ms_reports where mission_id = m.id);
  elsif p_action = 'approve_report' then
    update ms_reports set status = 'approved'
     where mission_id = m.id and version = (select max(version) from ms_reports where mission_id = m.id);
  end if;

  insert into ms_events (mission_id, actor_id, event, comment, detail)
  values (m.id, auth.uid(), p_action, coalesce(p_comment, ''), jsonb_build_object('from', m.status, 'to', v_new));
  perform set_config('ms.transition', 'off', true);
  return v_new;
end;
$$;
revoke execute on function ms_transition(uuid, text, text, jsonb) from public;
grant execute on function ms_transition(uuid, text, text, jsonb) to authenticated;

-- ── missions created before this change: the applicant as a traveller, the companions' names, the two trips
insert into ms_participants (mission_id, role, user_id, sort)
select m.id, 'requester', m.requester_id, 0 from ms_missions m
 where not exists (select 1 from ms_participants p where p.mission_id = m.id and p.role = 'requester');
insert into ms_participants (mission_id, role, full_name, sort)
select m.id, 'companion', btrim(c.value #>> '{}'), c.ordinality::int from ms_missions m, jsonb_array_elements(coalesce(m.companions, '[]'::jsonb)) with ordinality c
 where jsonb_typeof(m.companions) = 'array' and btrim(c.value #>> '{}') <> ''
   and not exists (select 1 from ms_participants p where p.mission_id = m.id and p.role = 'companion');
insert into ms_legs (mission_id, direction, origin, destination, transport, proposed_date)
select m.id, d.dir, case d.dir when 'out' then m.origin_city else coalesce(nullif(m.destination_city, ''), m.destination) end,
       case d.dir when 'out' then coalesce(nullif(m.destination_city, ''), m.destination) else m.origin_city end,
       null, case d.dir when 'out' then m.start_date else m.end_date end   -- the old request did not say how; left for the applicant
  from ms_missions m cross join (values ('out'), ('back')) d(dir)
 where not exists (select 1 from ms_legs l where l.mission_id = m.id)
on conflict (mission_id, direction) do nothing;
