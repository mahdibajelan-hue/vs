-- 096: the shared reference of price lists, the patterns that link site work to their rows, and the minute of price-list rows.
--
-- 1. ex_lib_books / ex_lib_items: price lists read from Excel or PDF, one book per discipline and year, for every project.
--    A project keeps its own copy (ex_price_books), so a new year or an edited price never changes a running contract.
-- 2. ex_lib_rules: approved patterns «this work → this family of rows», learned from what people accept in one contract and read
--    by every other: a counter of a site minute (form:…) or a named work (work:…).
-- 3. ex_row_works: in one contract, the named work each price-list row stands under, so the site finds it in a short list.
-- 4. ex_surcharge_use: what a contract decided about each surcharge row: always with its row, by a minute, or not at all.
-- 5. form «price_rows»: a minute whose rows are price-list rows, for the work no site minute counts; it counts like a work row.
-- 6. the conditions of the older action rules («>=40», «24-36», 48 = 48.0) are read by the server as the app reads them.
-- Rollback: rollback/096_rollback.sql.

create table if not exists public.ex_lib_books (
  id uuid primary key default gen_random_uuid(), discipline text not null default '', title text not null, year int, note text not null default '',
  status text not null default 'active' check (status in ('active','superseded')), source text not null default '', previous_id uuid references public.ex_lib_books(id) on delete set null,
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
create table if not exists public.ex_lib_items (
  id uuid primary key default gen_random_uuid(), book_id uuid not null references public.ex_lib_books(id) on delete cascade, sort int not null default 0,
  item_no text not null, spec text not null default '', chapter text not null default '', chapter_no text not null default '', description text not null, unit text not null default '',
  unit_price numeric not null default 0 check (unit_price >= 0), starred boolean not null default false,
  kind text not null default 'main' check (kind in ('main','surcharge','deduct')), parents text[] not null default '{}', surcharge_pct numeric, condition text not null default '',
  doubt text not null default '', updated_by uuid, updated_at timestamptz not null default now(),
  unique (book_id, item_no, spec)
);
create index if not exists ex_lib_items_book_idx on public.ex_lib_items (book_id, sort);
create table if not exists public.ex_lib_rules (
  id uuid primary key default gen_random_uuid(), source text not null, family text not null, unit text not null default '', factor numeric not null default 1 check (factor > 0), per_line boolean not null default false, codes text[] not null default '{}', sample text not null default '',
  origin text not null default 'person' check (origin in ('person','ai','builtin')), used int not null default 1, active boolean not null default true,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (source, family, unit)
);
create table if not exists public.ex_surcharge_use (
  activity_id uuid primary key references public.ex_activities(id) on delete cascade, project_id uuid not null references public.master_projects(id) on delete cascade,
  mode text not null check (mode in ('always','minute','none')), share numeric not null default 1 check (share > 0 and share <= 1), note text not null default '',
  decided_by uuid default auth.uid(), decided_at timestamptz not null default now()
);
create index if not exists ex_surcharge_use_project_idx on public.ex_surcharge_use (project_id);
create table if not exists public.ex_row_works (
  activity_id uuid primary key references public.ex_activities(id) on delete cascade, project_id uuid not null references public.master_projects(id) on delete cascade,
  work text not null check (length(work) between 2 and 120), origin text not null default 'person' check (origin in ('person','ai','words','library')),
  decided_by uuid default auth.uid(), decided_at timestamptz not null default now()
);
create index if not exists ex_row_works_project_idx on public.ex_row_works (project_id);

-- who keeps the reference: the system's admin, whoever has the «configure» right of execution, and a project's execution manager
create or replace function public.ex_lib_editor()
returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and (is_admin_user() or rasta_has_permission(auth.uid(), 'execution', 'configure')
    or exists (select 1 from ex_project_roles where user_id = auth.uid() and role = 'manager' and active))
$f$;
revoke all on function public.ex_lib_editor() from public, anon;
grant execute on function public.ex_lib_editor() to authenticated;

do $m$ declare t text;
begin
  foreach t in array array['ex_lib_books','ex_lib_items','ex_lib_rules','ex_surcharge_use','ex_row_works'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists app_module_gate on public.%I', t);
    execute format('create policy app_module_gate on public.%I as restrictive for all to authenticated using ((select app_module_open(''execution''))) with check ((select app_module_open(''execution'')))', t);
    if t like 'ex_lib%' then
      execute format('drop policy if exists lib_read on public.%I', t);
      execute format('create policy lib_read on public.%I for select to authenticated using (true)', t);
      execute format('drop policy if exists lib_ins on public.%I', t);
      execute format('create policy lib_ins on public.%I for insert to authenticated with check ((select ex_lib_editor()))', t);
      execute format('drop policy if exists lib_upd on public.%I', t);
      execute format('create policy lib_upd on public.%I for update to authenticated using ((select ex_lib_editor())) with check ((select ex_lib_editor()))', t);
      execute format('drop policy if exists lib_del on public.%I', t);
      execute format('create policy lib_del on public.%I for delete to authenticated using ((select ex_lib_editor()))', t);
    else
      -- a project's own choices: read by whoever sees the project, written by whoever may link its rows, only for its own rows
      execute format('drop policy if exists own_read on public.%I', t);
      execute format('create policy own_read on public.%I for select to authenticated using (ex_can_view(project_id))', t);
      execute format('drop policy if exists own_ins on public.%I', t);
      execute format('create policy own_ins on public.%I for insert to authenticated with check ((ex_can_configure(project_id) or ex_allows(project_id, ''edit_activities'')) and exists (select 1 from ex_activities a where a.id = activity_id and a.project_id = %I.project_id))', t, t);
      execute format('drop policy if exists own_upd on public.%I', t);
      execute format('create policy own_upd on public.%I for update to authenticated using (ex_can_configure(project_id) or ex_allows(project_id, ''edit_activities'')) with check ((ex_can_configure(project_id) or ex_allows(project_id, ''edit_activities'')) and exists (select 1 from ex_activities a where a.id = activity_id and a.project_id = %I.project_id))', t, t);
      execute format('drop policy if exists own_del on public.%I', t);
      execute format('create policy own_del on public.%I for delete to authenticated using (ex_can_configure(project_id) or ex_allows(project_id, ''edit_activities''))', t);
    end if;
  end loop;
end $m$;

-- the links a project accepted become patterns for the next one: whoever may link rows in that project may teach them
create or replace function public.ex_lib_learn(p_project uuid, p_rules jsonb)
returns int language plpgsql security definer set search_path to 'public' as $f$
declare n int := 0; r jsonb;
begin
  if not (ex_can_configure(p_project) or ex_allows(p_project, 'edit_activities')) or not app_module_open('execution') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if jsonb_typeof(p_rules) <> 'array' or jsonb_array_length(p_rules) > 500 then raise exception 'bad_rules'; end if;
  for r in select * from jsonb_array_elements(p_rules) loop
    if length(coalesce(r ->> 'source', '')) not between 3 and 120 or length(coalesce(r ->> 'family', '')) not between 3 and 600 then continue; end if;
    insert into ex_lib_rules as x (source, family, unit, factor, per_line, codes, sample, origin, created_by)
    values (r ->> 'source', r ->> 'family', left(coalesce(r ->> 'unit', ''), 40),
            greatest(coalesce((r ->> 'factor')::numeric, 1), 1e-9), coalesce((r ->> 'per_line')::boolean, false),
            array(select left(c, 40) from jsonb_array_elements_text(case when jsonb_typeof(r -> 'codes') = 'array' then r -> 'codes' else '[]' end) c limit 200),
            left(coalesce(r ->> 'sample', ''), 400), case when r ->> 'origin' in ('person','ai','builtin') then r ->> 'origin' else 'person' end, auth.uid())
    on conflict (source, family, unit) do update set used = x.used + 1, active = true, updated_at = now(), factor = excluded.factor, per_line = excluded.per_line,
      codes = (select coalesce(array_agg(distinct c), '{}') from unnest(x.codes || excluded.codes) c), sample = excluded.sample;
    n := n + 1;
  end loop;
  return n;
end $f$;
revoke all on function public.ex_lib_learn(uuid, jsonb) from public, anon;
grant execute on function public.ex_lib_learn(uuid, jsonb) to authenticated;

-- ── the older rules of the daily actions ────────────────────────────────────
create or replace function public.ex_to_num(p text)
returns numeric language sql immutable set search_path to 'public' as $f$
  select case when t ~ '^[-+]?([0-9]+\.?[0-9]*|\.[0-9]+)$' then t::numeric end
    from (select btrim(regexp_replace(translate(coalesce(p, ''), '۰۱۲۳۴۵۶۷۸۹٫,', '0123456789..'), '["″in]', '', 'gi')) t) x
$f$;
-- the same as conditionMet() in src/modules/execution/lib/workActions.ts
create or replace function public.ex_cond_met(p_value text, p_cond text)
returns boolean language plpgsql immutable set search_path to 'public' as $f$
declare c text := btrim(coalesce(p_cond, '')); raw text := btrim(coalesce(p_value, '')); v numeric; m text[]; a numeric; b numeric;
begin
  if c = '' then return false; end if;
  if raw = c then return true; end if;
  v := ex_to_num(p_value); if v is null then return false; end if;
  m := regexp_match(c, '^(>=|<=|>|<|=)\s*(.+)$');
  if m is not null then
    a := ex_to_num(m[2]); if a is null then return false; end if;
    return case m[1] when '>=' then v >= a when '<=' then v <= a when '>' then v > a when '<' then v < a else v = a end;
  end if;
  m := regexp_match(c, '^(.+?)\s*(?:-|–|تا)\s*(.+)$');
  if m is not null then
    a := ex_to_num(m[1]); b := ex_to_num(m[2]);
    if a is not null and b is not null then return v between least(a, b) and greatest(a, b); end if;
  end if;
  a := ex_to_num(c); return coalesce(a = v, false);
end $f$;

-- the price-list row one older line entered by action feeds: a rule whose condition is met beats the one without a condition
create or replace function public.ex_action_rows(p_project uuid, p_line uuid, p_detail jsonb)
returns table (activity_id uuid, k numeric) language plpgsql stable security definer set search_path to 'public' as $f$
#variable_conflict use_column
declare w ex_welds%rowtype; d jsonb := p_detail;
begin
  if coalesce(p_detail ->> 'actionKey', '') = '' then return; end if;
  if exists (select 1 from ex_action_map x where x.project_id = p_project and x.action_key = p_detail ->> 'actionKey' and (x.when_field like 'central.%' or x.mult_fields like '%central.%')) then
    select e.* into w from ex_line_welds g join ex_welds e on e.id = g.weld_id where g.line_id = p_line limit 1;
    if found then d := d || jsonb_strip_nulls(jsonb_build_object('central.pipe', w.pipe_no, 'central.size', w.c_size, 'central.thk', w.c_thk, 'central.length', w.c_length, 'central.bend', w.c_bend)); end if;
  end if;
  return query
  select q.activity_id, q.factor * ex_mult(d, q.mult_fields)
    from (select x.* from ex_action_map x where x.project_id = p_project and x.action_key = p_detail ->> 'actionKey' and (x.when_field = '' or ex_cond_met(d ->> x.when_field, x.when_value))
           order by (x.when_field <> '') desc, x.created_at, x.id limit 1) q
   where ex_mult(d, q.mult_fields) is not null;
end $f$;
revoke all on function public.ex_action_rows(uuid, uuid, jsonb) from public, anon, authenticated;

-- ── what counts as executed: work rows, rows of a price-list minute and the counters of the site minutes ──
create or replace function public.ex_form_basis(p_project uuid, p_until date default null, p_activity uuid default null)
returns table (activity_id uuid, report_id uuid, qty numeric, employer_qty numeric)
language plpgsql stable security definer set search_path to 'public' as $f$
#variable_conflict use_column
begin
  return query
  with links as materialized (select * from ex_form_activity_map m where m.project_id = p_project),
  want as materialized (select distinct l.form_key from links l where p_activity is null or l.activity_id = p_activity),
  met as materialized (
    select m.* from ex_form_metric() m
    union all
    select c ->> 'key', k ->> 'key', k ->> 'op', coalesce((select string_agg(x, ',') from jsonb_array_elements_text(case when jsonb_typeof(k -> 'fields') = 'array' then k -> 'fields' else '[]' end) x), ''),
           coalesce(k ->> 'groupBy', ''), coalesce(k -> 'where' ->> 'field', ''), coalesce(k -> 'where' ->> 'eq', '')
      from ex_settings s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.values_json -> 'formDefs' -> 'custom') = 'array' then s.values_json -> 'formDefs' -> 'custom' else '[]' end) c
      cross join lateral jsonb_array_elements(case when jsonb_typeof(c -> 'metrics') = 'array' then c -> 'metrics' else '[]' end) k
     where s.project_id = p_project and (c ->> 'key') not in (select f.form_key from ex_form_metric() f)
  ),
  rep as materialized (select r.id, r.form_key, r.report_date, coalesce(r.front, '') front, r.status from ex_counted_reports(p_project) r where r.form_key in ('work','price_rows') or r.form_key in (select w.form_key from want w)),
  sent as materialized (
    select l.source_report_id src, r.report_date, r.front, coalesce(l.activity_id, a.activity_id) act
      from ex_report_lines l join rep r on r.id = l.report_id and r.form_key in ('work','price_rows') and r.status in ('submitted','partially_approved','approved')
      left join lateral ex_action_rows(p_project, l.id, l.detail) a on l.activity_id is null
     where l.status in ('approved','pending')
  ),
  cnt as (
    select r.id, r.report_date, r.front, r.form_key, m.metric_key,
           case when m.group_by = '' then '' else coalesce(nullif(btrim(coalesce(l.detail ->> m.group_by, '')), ''), '—') end grp,
           coalesce(l.employer_status, '') = 'approved' emp,
           sum(case when m.op = 'count' then 1 else (select coalesce(sum(ex_num(l.detail ->> btrim(f))), 0) from unnest(string_to_array(m.fields, ',')) f) end) v
      from rep r join met m on m.form_key = r.form_key join ex_report_lines l on l.report_id = r.id and l.status = 'approved'
     where r.form_key not in ('work','price_rows') and r.status in ('submitted','partially_approved','approved') and (p_until is null or r.report_date <= p_until)
       and exists (select 1 from links k where k.form_key = m.form_key and k.metric_key = m.metric_key)
       and (m.where_field = '' or btrim(coalesce(l.detail ->> m.where_field, '')) = m.where_eq)
       and not exists (select 1 from sent s where s.src = r.id)
     group by 1, 2, 3, 4, 5, 6, 7
  )
  select k.activity_id, c.id, sum(c.v * k.factor), sum(case when c.emp then c.v * k.factor else 0 end)
    from cnt c join links k on k.form_key = c.form_key and k.metric_key = c.metric_key
     and case when exists (select 1 from links o where o.form_key = c.form_key and o.metric_key = c.metric_key and o.group_value <> '' and ex_same_group(o.group_value, c.grp))
              then k.group_value <> '' and ex_same_group(k.group_value, c.grp) else k.group_value = '' end
   where c.v > 0 and (p_activity is null or k.activity_id = p_activity)
     and not exists (select 1 from sent s where s.act = k.activity_id and s.report_date = c.report_date and s.front = c.front)
   group by 1, 2;
end $f$;
revoke all on function public.ex_form_basis(uuid, date, uuid) from public, anon, authenticated;

create or replace function public.ex_payable_basis_core(p_project uuid, p_until date, p_activity uuid)
returns table (activity_id uuid, sys_qty numeric, unit_price numeric, base_qty numeric, line_count int)
language plpgsql stable security definer set search_path to 'public' as $f$
declare binding boolean;
begin
  select coalesce(values_json ->> 'employerStep', 'off') = 'binding' into binding from ex_settings where project_id = p_project;
  binding := coalesce(binding, false);
  return query
  with val as (
    select l.id, l.activity_id act, l.detail,
           case when binding then case when l.employer_status = 'approved' then coalesce(l.employer_qty, 0) else 0 end
                else coalesce(l.approved_qty, l.qty) end v
      from ex_report_lines l join ex_counted_reports(p_project) r on r.id = l.report_id
     where r.form_key in ('work','price_rows') and r.status in ('submitted','partially_approved','approved')
       and l.status = 'approved' and r.report_date <= p_until
  ), parts as (
    select val.act, val.v from val where val.act is not null
    union all
    select m.activity_id, val.v * m.k
      from val cross join lateral ex_action_rows(p_project, val.id, val.detail) m
     where val.act is null and coalesce(val.detail ->> 'actionKey', '') <> ''
       and not exists (select 1 from ex_work_actions w where w.project_id = p_project and w.key = val.detail ->> 'actionKey' and w.billable = false)
    union all
    select f.activity_id, case when binding then f.employer_qty else f.qty end from ex_form_basis(p_project, p_until, p_activity) f
  ), basis as (
    select parts.act, sum(parts.v) q, count(*)::int n from parts where p_activity is null or parts.act = p_activity group by parts.act
  )
  select a.id, coalesce(b.q, 0), coalesce(bl.unit_price, a.unit_price), coalesce(bl.base_qty, a.base_qty), coalesce(b.n, 0)
    from ex_activities a
    left join basis b on b.act = a.id
    left join lateral (select x.unit_price, x.base_qty from ex_baseline_lines x join ex_baselines y on y.id = x.baseline_id
                        where y.project_id = p_project and y.status = 'approved' and y.effective_date <= p_until and x.activity_id = a.id
                        order by y.version desc limit 1) bl on true
   where a.project_id = p_project and (p_activity is null or a.id = p_activity);
end $f$;
revoke all on function public.ex_payable_basis_core(uuid, date, uuid) from public, anon, authenticated;

create or replace function public.ex_approved_total(p_activity uuid)
returns numeric language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select sum(coalesce(l.approved_qty, l.qty)) from ex_report_lines l join ex_reports r on r.id = l.report_id where l.activity_id = p_activity and r.form_key in ('work','price_rows') and l.status = 'approved'), 0)
       + coalesce((select sum(f.qty) from ex_activities a cross join lateral ex_form_basis(a.project_id, null, a.id) f where a.id = p_activity), 0)
$f$;
revoke all on function public.ex_approved_total(uuid) from public, anon, authenticated;

create or replace function public.ex_lines_guard_trg()
returns trigger language plpgsql set search_path to 'public', 'extensions', 'pg_catalog' as $f$
declare v_status text; v_rep uuid; v_proj uuid; v_date date; v_front text; dup text;
begin
  v_rep := case when tg_op = 'DELETE' then old.report_id else new.report_id end;
  select status, project_id, report_date, front into v_status, v_proj, v_date, v_front from ex_reports where id = v_rep;
  if v_status is null then return coalesce(new, old); end if;
  if coalesce(current_setting('ex.rpc', true), '') <> '1' then
    if v_status in ('submitted','partially_approved','approved','rejected') then raise exception 'report_locked' using errcode = '42501'; end if;
    if tg_op = 'UPDATE' then
      if new.status is distinct from old.status or new.approved_qty is distinct from old.approved_qty or new.review_note is distinct from old.review_note or new.reviewed_by is distinct from old.reviewed_by then
        raise exception 'use_rpc' using errcode = '42501';
      end if;
      if old.status = 'approved' and (new.qty is distinct from old.qty or new.activity_id is distinct from old.activity_id or new.detail is distinct from old.detail or new.km_from is distinct from old.km_from or new.km_to is distinct from old.km_to) then
        raise exception 'line_locked' using errcode = '42501';
      end if;
    end if;
    if tg_op = 'DELETE' and old.status = 'approved' then raise exception 'line_locked' using errcode = '42501'; end if;
  end if;
  if tg_op <> 'DELETE' and new.activity_id is not null and new.qty > 0 then
    select r.report_no into dup from ex_report_lines l join ex_reports r on r.id = l.report_id
     where r.project_id = v_proj and r.form_key in ('work','price_rows') and l.activity_id = new.activity_id and r.report_date = v_date and r.front = v_front
       and coalesce(l.location, '') = coalesce(new.location, '') and coalesce(l.km_from, -1) = coalesce(new.km_from, -1) and coalesce(l.km_to, -1) = coalesce(new.km_to, -1)
       and l.status <> 'rejected' and r.status <> 'rejected' and l.id <> new.id limit 1;
    if dup is not null then raise exception 'duplicate_line:%', dup; end if;
  end if;
  return coalesce(new, old);
end $f$;

create or replace function public.ex_report_submit_core(p_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $f$
declare r ex_reports; x record; tol numeric; blockb boolean; total numeric; base numeric;
begin
  select * into r from ex_reports where id = p_id;
  if r.id is null then raise exception 'not_found'; end if;
  if r.status not in ('draft','returned','incomplete') then raise exception 'bad_state'; end if;
  if not exists (select 1 from ex_report_lines where report_id = p_id) and r.data = '{}'::jsonb then raise exception 'empty_report'; end if;
  if exists (select 1 from ex_sign_slots s where s.project_id = r.project_id and s.form_key = r.form_key and s.active and s.required and s.party = 'contractor'
             and not exists (select 1 from ex_report_signatures g where g.report_id = p_id and g.slot_key = s.slot_key)) then raise exception 'signature_required'; end if;
  -- a minute of price-list rows is money: it is never sent in a project whose signers of it are not set although others' are
  if r.form_key = 'price_rows' and not exists (select 1 from ex_sign_slots s where s.project_id = r.project_id and s.form_key = 'price_rows' and s.active)
     and exists (select 1 from ex_sign_slots s where s.project_id = r.project_id and s.active) then raise exception 'signature_required'; end if;
  select coalesce((values_json ->> 'overBasePct')::numeric, 0), coalesce((values_json ->> 'blockOverBase')::boolean, true) into tol, blockb from ex_settings where project_id = r.project_id;
  tol := coalesce(tol, 0); blockb := coalesce(blockb, true);
  if r.form_key in ('work','price_rows') and blockb then
    for x in select l.activity_id, sum(l.qty) q from ex_report_lines l where l.report_id = p_id and l.activity_id is not null group by l.activity_id loop
      select coalesce((select bl.base_qty from ex_baseline_lines bl join ex_baselines b on b.id = bl.baseline_id where b.project_id = r.project_id and b.status = 'approved' and bl.activity_id = x.activity_id order by b.version desc limit 1), (select base_qty from ex_activities where id = x.activity_id)) into base;
      select coalesce(sum(l.qty), 0) into total from ex_report_lines l join ex_reports rr on rr.id = l.report_id
        where l.activity_id = x.activity_id and rr.form_key in ('work','price_rows') and rr.id <> p_id and rr.status in ('submitted','partially_approved','approved') and l.status in ('pending','approved');
      if base > 0 and total + x.q > base * (1 + tol / 100) + 1e-9 then
        raise exception 'exceeds_base:%', (select item_no || ' ' || title from ex_activities where id = x.activity_id);
      end if;
    end loop;
  end if;
  perform set_config('ex.rpc', '1', true);
  update ex_report_lines set status = 'pending', review_note = case when status = 'returned' then review_note else '' end where report_id = p_id and status in ('returned','pending');
  update ex_reports set status = 'submitted', submitted_by = auth.uid(), submitted_at = now(), missing = '[]'::jsonb where id = p_id;
  perform ex_hist(p_id, 'submit', '');
end $f$;
revoke all on function public.ex_report_submit_core(uuid) from public, anon, authenticated;

-- the new minute is signed by the signers of the site-status report until the project's signing roles are saved again
insert into public.ex_sign_slots select (jsonb_populate_record(s, jsonb_build_object('id', gen_random_uuid(), 'form_key', 'price_rows'))).*
  from public.ex_sign_slots s where s.form_key = 'work' and s.project_id::text not like '53ea4e50%' and s.project_id::text not like '07b39e09%'
   and not exists (select 1 from public.ex_sign_slots x where x.project_id = s.project_id and x.form_key = 'price_rows' and x.slot_key = s.slot_key);
