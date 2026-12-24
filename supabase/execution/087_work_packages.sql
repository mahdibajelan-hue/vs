-- execution/087: work packages between the documents and the site. A document is no longer tied to a row of the price list by
-- hand: the rows of the project fall into some twenty packages of real work (stringing, welding, crossings, hydrotest …), each
-- package has one start date and the documents it cannot start without.
--   ex_work_packages   one package of a project; start_on is written only when it differs from the schedule of its rows
--   ex_package_acts    which package a row of the price list belongs to (null = to none, on purpose)
--   ex_package_docs    the documents of a package: suggested by the system, confirmed or removed by a person
--   ex_pkg_save(…)     the only way to write them
--   ex_pkg_learned()   what people confirmed and removed in the reviewed packages of other projects: the template of the next
--   ex_pkg_notices()   a warning for the side that holds a confirmed document of work that starts within three weeks
-- The rows of ex_doc_links stay as they are. Needs 012, 043 and 085. Idempotent. Rollback: rollback/execution_087_rollback.sql

create table if not exists ex_work_packages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  key text not null check (key ~ '^[a-z0-9-]{2,40}$'),
  title text not null check (length(btrim(title)) between 1 and 120),
  sort int not null default 0,
  lead_days int not null default 14 check (lead_days between 0 and 365),
  start_on date,
  active boolean not null default true,
  reviewed_at timestamptz,
  reviewed_by uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (project_id, key)
);
create table if not exists ex_package_acts (
  activity_id uuid primary key references ex_activities(id) on delete cascade,
  project_id uuid not null,
  package_id uuid references ex_work_packages(id) on delete set null,
  by_hand boolean not null default false
);
create index if not exists idx_ex_package_acts_project on ex_package_acts (project_id);
create index if not exists idx_ex_package_acts_package on ex_package_acts (package_id);
create table if not exists ex_package_docs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  package_id uuid not null references ex_work_packages(id) on delete cascade,
  doc_id uuid not null references ex_eng_docs(id) on delete cascade,
  state text not null default 'suggested' check (state in ('suggested', 'confirmed', 'removed')),
  source text not null default 'rule' check (source in ('rule', 'learned', 'link', 'hand')),
  decided_by uuid,
  decided_at timestamptz,
  unique (package_id, doc_id)
);
create index if not exists idx_ex_package_docs_project on ex_package_docs (project_id);
create index if not exists idx_ex_package_docs_doc on ex_package_docs (doc_id);

do $d$ declare t text; begin
  foreach t in array array['ex_work_packages', 'ex_package_acts', 'ex_package_docs'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_sel', t);
    execute format('create policy %I on %I for select to authenticated using (ex_can_view(project_id))', t || '_sel', t);
    execute format('revoke all on %I from anon', t);
    execute format('revoke insert, update, delete, truncate on %I from authenticated', t); -- ex_pkg_save writes
    execute format('grant select on %I to authenticated', t);
  end loop;
  foreach t in array array['ex_work_packages', 'ex_package_docs'] loop
    execute format('drop trigger if exists trg_ex_audit on %I', t);
    execute format('create trigger trg_ex_audit after insert or update or delete on %I for each row execute function ex_audit_trg()', t);
  end loop;
end $d$;

create or replace function ex_pkg_can(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(ex_allows(p, 'edit_activities') or ex_can_configure(p), false) $f$;

/* {packs:[{key,title,sort,lead,start,active}], acts:[{id,key,hand}], docs:[{key,id,state,src}], soft, review:[key], reopen:[key]}
   — a field that is not sent stays; soft = leave the documents that are already in a package as they are */
create or replace function ex_pkg_save(p_project uuid, p_in jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare r record; n_p int := 0; n_a int := 0; n_d int := 0;
begin
  if not ex_pkg_can(p_project) then raise exception 'not_allowed' using errcode = '42501'; end if;
  for r in select x from jsonb_array_elements(coalesce(p_in->'packs', '[]')) x loop
    insert into ex_work_packages (project_id, key, title, sort, lead_days, start_on)
      values (p_project, r.x->>'key', coalesce(r.x->>'title', r.x->>'key'), coalesce((r.x->>'sort')::int, 0), coalesce((r.x->>'lead')::int, 14), nullif(r.x->>'start', '')::date)
      on conflict (project_id, key) do update set
        title = coalesce(r.x->>'title', ex_work_packages.title), sort = coalesce((r.x->>'sort')::int, ex_work_packages.sort),
        lead_days = coalesce((r.x->>'lead')::int, ex_work_packages.lead_days),
        start_on = case when r.x ? 'start' then nullif(r.x->>'start', '')::date else ex_work_packages.start_on end,
        active = coalesce((r.x->>'active')::boolean, ex_work_packages.active);
    n_p := n_p + 1;
  end loop;
  insert into ex_package_acts (activity_id, project_id, package_id, by_hand)
    select a.id, p_project, w.id, coalesce((x->>'hand')::boolean, false) from jsonb_array_elements(coalesce(p_in->'acts', '[]')) x
      join ex_activities a on a.id = (x->>'id')::uuid and a.project_id = p_project
      left join ex_work_packages w on w.project_id = p_project and w.key = x->>'key'
    on conflict (activity_id) do update set package_id = excluded.package_id, by_hand = excluded.by_hand;
  get diagnostics n_a = row_count;
  insert into ex_package_docs as t (project_id, package_id, doc_id, state, source, decided_by, decided_at)
    select distinct on (w.id, d.id) p_project, w.id, d.id, coalesce(x->>'state', 'suggested'), coalesce(x->>'src', 'rule'),
        case when coalesce(x->>'state', 'suggested') <> 'suggested' then auth.uid() end, case when coalesce(x->>'state', 'suggested') <> 'suggested' then now() end
      from jsonb_array_elements(coalesce(p_in->'docs', '[]')) x
      join ex_work_packages w on w.project_id = p_project and w.key = x->>'key'
      join ex_eng_docs d on d.id = (x->>'id')::uuid and d.project_id = p_project and d.stream <> 'basic'
    on conflict (package_id, doc_id) do update set state = excluded.state, decided_by = excluded.decided_by, decided_at = excluded.decided_at
      where not coalesce((p_in->>'soft')::boolean, false);
  get diagnostics n_d = row_count;
  update ex_package_docs t set state = 'confirmed', decided_by = auth.uid(), decided_at = now() from ex_work_packages w
    where w.id = t.package_id and w.project_id = p_project and t.state = 'suggested' and w.key in (select jsonb_array_elements_text(coalesce(p_in->'review', '[]')));
  update ex_work_packages set reviewed_at = now(), reviewed_by = auth.uid() where project_id = p_project and key in (select jsonb_array_elements_text(coalesce(p_in->'review', '[]')));
  update ex_work_packages set reviewed_at = null, reviewed_by = null where project_id = p_project and key in (select jsonb_array_elements_text(coalesce(p_in->'reopen', '[]')));
  return jsonb_build_object('packs', n_p, 'acts', n_a, 'docs', n_d);
end $f$;

/* the names of documents and rows only, never their files or numbers; a project's own name goes to those who may see it */
create or replace function ex_pkg_learned(p_project uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not ex_pkg_can(p_project) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'projects', coalesce((select jsonb_agg(jsonb_build_object('id', q.project_id, 'n', q.n, 'name', case when ex_can_view(q.project_id) then coalesce(m.short_name, m.official_name) end)) from
        (select project_id, count(*) n from ex_work_packages where reviewed_at is not null and active and project_id <> p_project group by 1) q left join master_projects m on m.id = q.project_id), '[]'),
    'packs', coalesce((select jsonb_agg(jsonb_build_object('p', project_id, 'k', key, 't', title, 'l', lead_days, 's', sort)) from ex_work_packages where reviewed_at is not null and active and project_id <> p_project), '[]'),
    'docs', coalesce((select jsonb_agg(jsonb_build_object('p', w.project_id, 'k', w.key, 't', d.title, 'y', t.state = 'confirmed')) from ex_package_docs t join ex_work_packages w on w.id = t.package_id and w.reviewed_at is not null and w.active
        join ex_eng_docs d on d.id = t.doc_id where w.project_id <> p_project and t.state <> 'suggested'), '[]'),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('p', x.project_id, 'k', w.key, 'i', a.item_no, 't', a.title)) from ex_package_acts x join ex_activities a on a.id = x.activity_id
        left join ex_work_packages w on w.id = x.package_id where x.by_hand and x.project_id <> p_project and exists (select 1 from ex_work_packages r where r.project_id = x.project_id and r.reviewed_at is not null)), '[]'));
end $f$;

/* one line for a project and a side: how many documents it holds that stop work starting within three weeks, and the first */
create or replace function ex_pkg_notices() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare v jsonb := '[]'; r record; dg constant text := '۰۱۲۳۴۵۶۷۸۹';
begin
  if auth.uid() is null or not app_module_open('engineering') then return v; end if;
  for r in
    with pr as (select p.project_id, ex_dd_can_write(p.project_id) mk, ex_dd_can_approve(p.project_id) rv from (select distinct project_id from ex_work_packages where active and reviewed_at is not null) p),
    ln as materialized (select l.activity_id, sum(coalesce(l.approved_qty, l.qty)) q from ex_report_lines l join ex_package_acts x on x.activity_id = l.activity_id join pr on pr.project_id = x.project_id and (pr.mk or pr.rv) where l.status = 'approved' group by 1),
    /* the start: the date somebody wrote, else the earliest planned start of the rows; surcharges say nothing about it */
    due as (select w.id, w.project_id, w.title, pr.mk, pr.rv, coalesce(w.start_on, min(a.planned_start) filter (where a.approval = 'approved' and a.parent_activity_id is null and btrim(a.title) !~ '^اضافه[ ‌]?بها')) st, bool_or(ln.q > 0) begun
      from ex_work_packages w join pr on pr.project_id = w.project_id and (pr.mk or pr.rv) join ex_package_acts x on x.package_id = w.id join ex_activities a on a.id = x.activity_id and a.active left join ln on ln.activity_id = a.id
      where w.active and w.reviewed_at is not null group by w.id, pr.mk, pr.rv
      having bool_or(a.base_qty > coalesce(ln.q, 0)) /* work that is finished waits for nothing */),
    od as (select k.project_id, k.title pack, k.st, k.mk, k.rv, d.id, exists (select 1 from ex_eng_doc_cycles c where c.doc_id = d.id and c.result = 'pending') review from due k
      join ex_package_docs t on t.package_id = k.id and t.state = 'confirmed' join ex_eng_docs d on d.id = t.doc_id
      where (k.begun or k.st <= current_date + 21) and k.st is not null and d.status not in ('approved', 'restricted', 'superseded') and not (d.target_issue = 'IFI' and d.status in ('issued', 'pending_approval')))
    select o.project_id, coalesce(m.short_name, m.official_name, '') pname, count(distinct o.id) n, min(o.st) st, (array_agg(o.pack order by o.st, o.pack))[1] pack
      from od o left join master_projects m on m.id = o.project_id where case when o.review then o.rv else o.mk end group by 1, 2 limit 25
  loop
    v := v || jsonb_build_object('id', 'dd-pk-' || r.project_id || '-' || r.n || '-' || r.st, 'source', 'engineering', 'module', 'engineering', 'severity', 'warn',
      'title', translate(r.n::text, '0123456789', dg) || ' مدرک مانع کار کارگاه — ' || r.pname,
      'body', 'نخستین کار: ' || r.pack || case when r.st > current_date then '؛ شروع تا ' || translate((r.st - current_date)::text, '0123456789', dg) || ' روز دیگر' else '؛ موعد شروع آن رسیده است' end, 'at', now());
  end loop;
  return v;
end $f$;

do $g$ declare f text; b text; begin
  foreach f in array array['ex_pkg_can(uuid)', 'ex_pkg_save(uuid,jsonb)', 'ex_pkg_learned(uuid)', 'ex_pkg_notices()'] loop
    execute 'revoke all on function ' || f || ' from public, anon'; execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
  -- the bell of detailed design reads them with its own
  b := pg_get_functiondef('ex_dd_notices()'::regprocedure);
  if position('ex_pkg_notices' in b) = 0 then
    if position('ex_dd_freeze_notices()' in b) = 0 then raise exception 'ex_dd_notices has changed'; end if;
    execute replace(b, 'ex_dd_freeze_notices()', 'ex_dd_freeze_notices() || ex_pkg_notices()');
  end if;
end $g$;
notify pgrst, 'reload schema';
