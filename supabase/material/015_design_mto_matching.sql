-- Material control: the detail-design MTO is kept as its own rows (every row with its place of use and its revision) and joined to the
-- contract items of the bank by what the goods are. mtl_materials.detail_qty becomes the sum of the joined rows, in the contract unit.
-- A design is delivered in parts (whole design, one station, …); each part has one current revision, older ones are kept.
-- The matching itself is done in the app (src/modules/material/lib/control/mto.ts); this file stores the decisions and does the sums.
-- Undo: rollback/015_design_mto_matching.sql.

create table if not exists mtl_design_revisions (
  id uuid primary key default gen_random_uuid(),
  master_project_id uuid not null references master_projects (id) on delete cascade,
  part text not null default '',
  rev text not null,
  file_name text not null default '',
  covers_all boolean not null default false, -- the whole design: a contract item without a design row is «not in the design» (zero), not «unknown»
  status text not null default 'draft' check (status in ('draft','current','superseded')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  activated_by uuid,
  activated_at timestamptz,
  unique (master_project_id, part, rev)
);
create unique index if not exists mtl_design_revisions_current on mtl_design_revisions (master_project_id, part) where status = 'current';

create table if not exists mtl_design_lines (
  id uuid primary key default gen_random_uuid(),
  revision_id uuid not null references mtl_design_revisions (id) on delete cascade,
  row_no int not null default 0,
  sig text not null default '', -- the goods as written (lib/control/mto.ts → signature); decisions are taken once per signature
  state text not null default 'open' check (state in ('open','linked','outside')),
  how text check (how in ('auto','memory','manual')),
  material_code text not null default '', description text not null default '', size text not null default '', rating text not null default '', spec text not null default '', unit text not null default '',
  qty numeric not null check (qty >= 0),
  group_code text not null default '', facility text not null default '', area text not null default '', pipeline_no text not null default '', isometric_no text not null default '', pid_number text not null default '', tag_number text not null default '',
  front text not null default '', usage_location text not null default '', need_date date,
  decided_by uuid, decided_at timestamptz
);
create index if not exists mtl_design_lines_rev on mtl_design_lines (revision_id, row_no);

create table if not exists mtl_design_links (
  id uuid primary key default gen_random_uuid(),
  line_id uuid not null references mtl_design_lines (id) on delete cascade,
  material_id uuid not null references mtl_materials (id) on delete cascade,
  qty numeric not null check (qty >= 0),              -- the share of the design row, in the design unit
  factor numeric not null default 1 check (factor > 0), -- contract units in one design unit
  unique (line_id, material_id)
);
create index if not exists mtl_design_links_material on mtl_design_links (material_id);

-- the app already reads and writes these four, but no file of this repository creates them
alter table mtl_materials
  add column if not exists detail_spec text,
  add column if not exists detail_unit text,
  add column if not exists detail_code text,
  add column if not exists detail_location text;

-- reading: members of the project; writing: only the functions below
alter table mtl_design_revisions enable row level security;
alter table mtl_design_lines enable row level security;
alter table mtl_design_links enable row level security;
revoke all on mtl_design_revisions, mtl_design_lines, mtl_design_links from anon;
revoke insert, update, delete, truncate on mtl_design_revisions, mtl_design_lines, mtl_design_links from authenticated;
grant select on mtl_design_revisions, mtl_design_lines, mtl_design_links to authenticated;
drop policy if exists mtl_design_revisions_sel on mtl_design_revisions;
create policy mtl_design_revisions_sel on mtl_design_revisions for select to authenticated using ((select is_admin_user()) or rasta_user_can_access_master_project(master_project_id));
drop policy if exists mtl_design_lines_sel on mtl_design_lines;
create policy mtl_design_lines_sel on mtl_design_lines for select to authenticated using (revision_id in (select r.id from mtl_design_revisions r));
drop policy if exists mtl_design_links_sel on mtl_design_links;
create policy mtl_design_links_sel on mtl_design_links for select to authenticated using (material_id in (select m.id from mtl_materials m where (select is_admin_user()) or rasta_user_can_access_master_project(m.master_project_id)));
drop trigger if exists trg_mtl_audit on mtl_design_revisions;
create trigger trg_mtl_audit after insert or update or delete on mtl_design_revisions for each row execute function mtl_audit_trg();

-- ───────────── the sums: detail_qty of every item the current design says something about. p_also = items that just lost a link
create or replace function mtl_design_recalc(p_project uuid, p_also uuid[] default '{}') returns void language plpgsql security definer set search_path to 'public' as $f$
declare v_all boolean;
begin
  select coalesce(bool_or(covers_all), false) into v_all from mtl_design_revisions where master_project_id = p_project and status = 'current';
  with s as (
    select k.material_id, sum(k.qty * k.factor) as q,
           nullif(left(string_agg(distinct l.spec, ' / ') filter (where l.how = 'manual' and l.spec <> '' and lower(btrim(l.spec)) <> lower(btrim(m.spec))), 400), '') as spec
      from mtl_design_links k join mtl_design_lines l on l.id = k.line_id join mtl_design_revisions r on r.id = l.revision_id join mtl_materials m on m.id = k.material_id
     where r.master_project_id = p_project and r.status = 'current' and l.state <> 'open' group by k.material_id
  ), gone as ( -- was in an earlier revision and is in none of the current ones
    select distinct k.material_id from mtl_design_links k join mtl_design_lines l on l.id = k.line_id join mtl_design_revisions r on r.id = l.revision_id
     where r.master_project_id = p_project and r.status = 'superseded'
  ), n as (
    select m.id, s.spec, (s.material_id is not null) as has,
      case when s.material_id is not null then s.q
           when v_all or m.id in (select material_id from gone) then 0
           when m.id = any (p_also) then case when m.contract_qty is null then 0 end -- outside the contract: zero, so it never reads as a contract quantity
           else m.detail_qty end as q
      from mtl_materials m left join s on s.material_id = m.id where m.master_project_id = p_project
  )
  update mtl_materials m set
    -- old items hold the contract quantity only in mto_quantity; keep it before the design quantity arrives
    contract_qty = case when m.contract_qty is null and m.detail_qty is null and m.mto_quantity > 0 then m.mto_quantity else m.contract_qty end,
    detail_qty = n.q,
    detail_status = case when n.q is null then 'none' when m.detail_qty is not distinct from n.q and m.detail_status <> 'none' then m.detail_status else 'draft' end,
    detail_spec = case when n.has then n.spec else m.detail_spec end,
    detail_unit = case when n.has then null else m.detail_unit end, detail_code = case when n.has then null else m.detail_code end, detail_location = case when n.has then null else m.detail_location end
  from n where n.id = m.id and (m.detail_qty is distinct from n.q or (n.has and (m.detail_spec is distinct from n.spec or m.detail_unit is not null or m.detail_code is not null or m.detail_location is not null)));
end $f$;

-- goods a person declared «outside the contract» become items of the bank with no contract quantity and no price, one per signature
create or replace function mtl_design_outside(p_revision uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare g record; v_project uuid; v_mat uuid;
begin
  select master_project_id into v_project from mtl_design_revisions where id = p_revision;
  for g in
    select l.sig, min(l.material_code) code, min(l.description) descr, min(l.size) size, min(l.rating) rating, min(l.spec) spec, min(l.unit) unit, min(nullif(l.group_code, '')) grp, min(l.need_date) need,
           case when count(distinct l.facility) = 1 then min(l.facility) else '' end facility, array_agg(l.id) ids
      from mtl_design_lines l where l.revision_id = p_revision and l.state = 'outside' and not exists (select 1 from mtl_design_links k where k.line_id = l.id) group by l.sig
  loop
    -- the same goods may already be outside the contract through another part of the design
    select k.material_id into v_mat from mtl_design_links k join mtl_design_lines l on l.id = k.line_id join mtl_design_revisions r on r.id = l.revision_id join mtl_materials m on m.id = k.material_id
     where r.master_project_id = v_project and l.sig = g.sig and l.state = 'outside' and m.contract_qty is null limit 1;
    if v_mat is null then
      insert into mtl_materials (master_project_id, material_code, description, size, rating, spec, unit, facility, need_date, group_id, contract_qty, detail_qty, detail_status)
      values (v_project, g.code, g.descr, g.size, g.rating, g.spec, g.unit, g.facility, g.need, (select id from mtl_groups where code = g.grp or title = g.grp order by sort limit 1), null, 0, 'draft') returning id into v_mat;
    end if;
    insert into mtl_design_links (line_id, material_id, qty, factor) select l.id, v_mat, l.qty, 1 from mtl_design_lines l where l.id = any (g.ids);
  end loop;
end $f$;

-- one decision for a set of rows: [{line_id, state, how, links: [{material_id, qty, factor}]}]
create or replace function mtl_design_put(p_revision uuid, p_items jsonb) returns uuid[] language plpgsql security definer set search_path to 'public' as $f$
declare it jsonb; k jsonb; ln mtl_design_lines; v_project uuid; v_lost uuid[] := '{}'; v_state text; v_sum numeric;
begin
  select master_project_id into v_project from mtl_design_revisions where id = p_revision;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into ln from mtl_design_lines where id = (it ->> 'line_id')::uuid and revision_id = p_revision for update;
    if ln.id is null then raise exception 'not_found'; end if;
    v_state := it ->> 'state';
    if v_state is null or v_state not in ('open','linked','outside') then raise exception 'invalid_decision'; end if;
    v_lost := v_lost || coalesce((select array_agg(material_id) from mtl_design_links where line_id = ln.id), '{}');
    delete from mtl_design_links where line_id = ln.id;
    if v_state = 'linked' then
      v_sum := 0;
      for k in select * from jsonb_array_elements(coalesce(it -> 'links', '[]')) loop
        if not exists (select 1 from mtl_materials where id = (k ->> 'material_id')::uuid and master_project_id = v_project) then raise exception 'not_found'; end if;
        insert into mtl_design_links (line_id, material_id, qty, factor) values (ln.id, (k ->> 'material_id')::uuid, (k ->> 'qty')::numeric, (k ->> 'factor')::numeric);
        v_sum := v_sum + (k ->> 'qty')::numeric;
      end loop;
      if not exists (select 1 from mtl_design_links where line_id = ln.id) or abs(v_sum - ln.qty) > 0.000001 * greatest(1, ln.qty) then raise exception 'design_split_wrong'; end if;
    end if;
    update mtl_design_lines set state = v_state, how = case when v_state = 'open' then null else coalesce(it ->> 'how', 'manual') end,
      decided_by = case when v_state = 'open' then null else auth.uid() end, decided_at = case when v_state = 'open' then null else now() end where id = ln.id;
  end loop;
  return v_lost;
end $f$;

-- ───────────── what the app calls
create or replace function mtl_design_import(p_project uuid, p_part text, p_rev text, p_file text, p_covers_all boolean, p_rows jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare v_rev uuid;
begin
  if not mtl_allows(p_project, 'edit_items') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if btrim(coalesce(p_rev, '')) = '' then raise exception 'design_rev_required'; end if;
  if p_rows is null or jsonb_array_length(p_rows) = 0 then raise exception 'no_sources'; end if;
  if exists (select 1 from mtl_design_revisions where master_project_id = p_project and part = btrim(coalesce(p_part, '')) and rev = btrim(p_rev)) then raise exception 'design_rev_exists'; end if;
  insert into mtl_design_revisions (master_project_id, part, rev, file_name, covers_all) values (p_project, btrim(coalesce(p_part, '')), btrim(p_rev), coalesce(p_file, ''), coalesce(p_covers_all, false)) returning id into v_rev;
  insert into mtl_design_lines (id, revision_id, row_no, sig, material_code, description, size, rating, spec, unit, qty, group_code, facility, area, pipeline_no, isometric_no, pid_number, tag_number, front, usage_location, need_date)
  select x.id, v_rev, coalesce(x.row_no, 0), coalesce(x.sig, ''), coalesce(x.material_code, ''), coalesce(x.description, ''), coalesce(x.size, ''), coalesce(x.rating, ''), coalesce(x.spec, ''), coalesce(x.unit, ''), x.qty, coalesce(x.group_code, ''), coalesce(x.facility, ''), coalesce(x.area, ''),
         coalesce(x.pipeline_no, ''), coalesce(x.isometric_no, ''), coalesce(x.pid_number, ''), coalesce(x.tag_number, ''), coalesce(x.front, ''), coalesce(x.usage_location, ''), x.need_date
    from jsonb_to_recordset(p_rows) as x(id uuid, row_no int, sig text, material_code text, description text, size text, rating text, spec text, unit text, qty numeric, group_code text, facility text, area text, pipeline_no text, isometric_no text, pid_number text, tag_number text, front text, usage_location text, need_date date);
  perform mtl_design_put(v_rev, coalesce((select jsonb_agg(jsonb_build_object('line_id', r ->> 'id', 'state', 'linked', 'how', r ->> 'how', 'links', r -> 'links')) from jsonb_array_elements(p_rows) r where jsonb_array_length(coalesce(r -> 'links', '[]')) > 0), '[]'));
  return v_rev;
end $f$;

create or replace function mtl_design_decide(p_revision uuid, p_items jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare r mtl_design_revisions; v_lost uuid[];
begin
  select * into r from mtl_design_revisions where id = p_revision for update;
  if r.id is null then raise exception 'not_found'; end if;
  if not mtl_allows(r.master_project_id, 'edit_items') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if r.status = 'superseded' then raise exception 'design_superseded'; end if;
  if r.status = 'current' and exists (select 1 from jsonb_array_elements(p_items) i where i ->> 'state' = 'open') then raise exception 'design_open_lines'; end if;
  v_lost := mtl_design_put(p_revision, p_items);
  if r.status = 'current' then perform mtl_design_outside(p_revision); perform mtl_design_recalc(r.master_project_id, v_lost); end if;
end $f$;

create or replace function mtl_design_activate(p_revision uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare r mtl_design_revisions;
begin
  select * into r from mtl_design_revisions where id = p_revision for update;
  if r.id is null then raise exception 'not_found'; end if;
  if not mtl_allows(r.master_project_id, 'edit_items') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if r.status <> 'draft' then raise exception 'not_pending'; end if;
  -- a linked row whose item was deleted from the bank is open again
  if exists (select 1 from mtl_design_lines l where l.revision_id = p_revision and (l.state = 'open' or (l.state = 'linked' and not exists (select 1 from mtl_design_links k where k.line_id = l.id)))) then raise exception 'design_open_lines'; end if;
  perform mtl_design_outside(p_revision);
  update mtl_design_revisions set status = 'superseded' where master_project_id = r.master_project_id and part = r.part and status = 'current';
  update mtl_design_revisions set status = 'current', activated_by = auth.uid(), activated_at = now() where id = p_revision;
  perform mtl_design_recalc(r.master_project_id);
end $f$;

create or replace function mtl_design_discard(p_revision uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare r mtl_design_revisions;
begin
  select * into r from mtl_design_revisions where id = p_revision for update;
  if r.id is null then raise exception 'not_found'; end if;
  if not mtl_allows(r.master_project_id, 'edit_items') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if r.status <> 'draft' then raise exception 'not_pending'; end if;
  delete from mtl_design_revisions where id = p_revision;
end $f$;

revoke all on function mtl_design_recalc(uuid, uuid[]), mtl_design_outside(uuid), mtl_design_put(uuid, jsonb) from public, anon, authenticated;
revoke all on function mtl_design_import(uuid, text, text, text, boolean, jsonb), mtl_design_decide(uuid, jsonb), mtl_design_activate(uuid), mtl_design_discard(uuid) from public, anon;
grant execute on function mtl_design_import(uuid, text, text, text, boolean, jsonb), mtl_design_decide(uuid, jsonb), mtl_design_activate(uuid), mtl_design_discard(uuid) to authenticated;
