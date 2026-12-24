-- Material control: the places of use of a design row can be completed or corrected in the app (station, line, isometric, drawing, tag, …),
-- and a row that the design wrote as one sum can be divided over several places. The quantity of the item never changes here.
-- Undo: rollback/017_design_places.sql.

-- p_items: [{"line_id": uuid, "places": [{"qty": n, "facility": "", "area": "", "pipeline_no": "", "isometric_no": "", "pid_number": "", "tag_number": "", "front": "", "usage_location": ""}]}]
-- the quantities are in the unit of the design row and add up to it; the first place stays on the row, every other one becomes a row of its own
create or replace function mtl_design_place(p_items jsonb) returns int language plpgsql security definer set search_path to 'public' as $f$
declare it jsonb; pl jsonb; ln mtl_design_lines; r mtl_design_revisions; v_new uuid; v_total numeric; v_first numeric; v_n int; i int; v_done int := 0; v_old text; v_places text;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'no_sources'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into ln from mtl_design_lines where id = (it ->> 'line_id')::uuid for update;
    if ln.id is null then raise exception 'not_found'; end if;
    select * into r from mtl_design_revisions where id = ln.revision_id for share;
    if not mtl_allows(r.master_project_id, 'edit_items') then raise exception 'not_allowed' using errcode = '42501'; end if;
    if r.status = 'superseded' then raise exception 'design_superseded'; end if;
    v_n := coalesce(jsonb_array_length(it -> 'places'), 0);
    select sum((x ->> 'qty')::numeric) into v_total from jsonb_array_elements(it -> 'places') x;
    if v_n = 0 or v_total is null or abs(v_total - ln.qty) > 0.000001 * greatest(1, ln.qty)
       or (v_n > 1 and exists (select 1 from jsonb_array_elements(it -> 'places') x where coalesce((x ->> 'qty')::numeric, 0) <= 0)) then raise exception 'design_place_sum'; end if;
    v_old := concat_ws(' · ', nullif(ln.facility, ''), nullif(ln.area, ''), nullif(ln.front, ''), nullif(ln.pipeline_no, ''), nullif(ln.tag_number, ''), nullif(ln.usage_location, ''), nullif(ln.isometric_no, ''), nullif(ln.pid_number, ''));
    v_places := ''; v_first := ln.qty;
    for i in 0 .. v_n - 1 loop
      pl := it -> 'places' -> i;
      if i = 0 then v_new := ln.id;
      else
        insert into mtl_design_lines (revision_id, row_no, sig, state, how, material_code, description, size, rating, spec, unit, qty, group_code, need_date, decided_by, decided_at)
        values (ln.revision_id, ln.row_no, ln.sig, ln.state, ln.how, ln.material_code, ln.description, ln.size, ln.rating, ln.spec, ln.unit, (pl ->> 'qty')::numeric, ln.group_code, ln.need_date, ln.decided_by, ln.decided_at) returning id into v_new;
        -- the same share of every item the row is joined to; what is moved leaves the first row, so the sums stay exactly the same
        insert into mtl_design_links (line_id, material_id, qty, factor) select v_new, material_id, round(qty * (pl ->> 'qty')::numeric / ln.qty, 9), factor from mtl_design_links where line_id = ln.id;
        v_first := v_first - (pl ->> 'qty')::numeric;
      end if;
      update mtl_design_lines set facility = btrim(coalesce(pl ->> 'facility', '')), area = btrim(coalesce(pl ->> 'area', '')), pipeline_no = btrim(coalesce(pl ->> 'pipeline_no', '')), isometric_no = btrim(coalesce(pl ->> 'isometric_no', '')),
        pid_number = btrim(coalesce(pl ->> 'pid_number', '')), tag_number = btrim(coalesce(pl ->> 'tag_number', '')), front = btrim(coalesce(pl ->> 'front', '')), usage_location = btrim(coalesce(pl ->> 'usage_location', '')) where id = v_new;
      v_places := v_places || case when i > 0 then ' | ' else '' end || (select concat_ws(' · ', nullif(facility, ''), nullif(area, ''), nullif(front, ''), nullif(pipeline_no, ''), nullif(tag_number, ''), nullif(usage_location, ''), nullif(isometric_no, ''), nullif(pid_number, '')) from mtl_design_lines where id = v_new);
    end loop;
    if v_n > 1 then
      update mtl_design_links k set qty = k.qty - (select sum(round(k.qty * (x.v ->> 'qty')::numeric / ln.qty, 9)) from jsonb_array_elements(it -> 'places') with ordinality x(v, o) where x.o > 1) where k.line_id = ln.id;
      update mtl_design_lines set qty = v_first where id = ln.id;
    end if;
    -- in the history of every item the row belongs to
    if v_old <> v_places then
      insert into mtl_audit (table_name, row_id, master_project_id, action, old_row, new_row)
      select 'mtl_design_lines', k.material_id, r.master_project_id, 'UPDATE', jsonb_build_object('محل مصرف', v_old), jsonb_build_object('محل مصرف', v_places) from mtl_design_links k where k.line_id = ln.id;
    end if;
    v_done := v_done + v_n;
  end loop;
  return v_done;
end $f$;

-- a station, section, front, place or line that was renamed in the lists of the project gets its new name in the design rows too
create or replace function mtl_design_rename_place(p_project uuid, p_kind text, p_old text, p_new text) returns int language plpgsql security definer set search_path to 'public' as $f$
declare n int; v_col text := case p_kind when 'facility' then 'facility' when 'area' then 'area' when 'front' then 'front' when 'usage' then 'usage_location' when 'pipeline' then 'pipeline_no' end;
begin
  if not (mtl_allows(p_project, 'edit_items') or mtl_can_configure()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v_col is null or btrim(coalesce(p_old, '')) = '' or btrim(coalesce(p_new, '')) = '' then return 0; end if;
  execute format('update mtl_design_lines l set %1$I = $1 where l.%1$I = $2 and l.revision_id in (select id from mtl_design_revisions where master_project_id = $3 and status <> ''superseded'')', v_col) using btrim(p_new), p_old, p_project;
  get diagnostics n = row_count;
  return n;
end $f$;

revoke all on function mtl_design_place(jsonb), mtl_design_rename_place(uuid, text, text, text) from public, anon;
grant execute on function mtl_design_place(jsonb), mtl_design_rename_place(uuid, text, text, text) to authenticated;
