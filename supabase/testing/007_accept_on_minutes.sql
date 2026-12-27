-- 007 — a line section is accepted only with the passed minutes of its strength and leak tests (of the same run). Until now the page only warned.
-- Sections already accepted stay as they are. Rollback: rollback/007_rollback.sql
create or replace function ht_stage_set(p_kind text, p_id uuid, p_stage text, p_failed boolean, p_note text default '') returns ht_events language plpgsql security definer set search_path to 'public' as $f$
declare pid uuid; cur text; f boolean; r int; hold numeric; min_bar numeric; st ht_settings; v text; ev ht_events; i int;
  s text[] := case when p_kind = 'pack' then array['planned', 'filling', 'strength', 'stabilization', 'leak', 'dewatering', 'accepted'] else array['planned', 'cleaning', 'filling', 'strength', 'stabilization', 'leak', 'dewatering', 'accepted'] end;
begin
  if p_kind = 'section' then select master_project_id, stage, failed, run into pid, cur, f, r from ht_sections where id = p_id for update;
  elsif p_kind = 'pack' then select master_project_id, stage, failed, run, hold_h, test_pressure_bar into pid, cur, f, r, hold, min_bar from ht_packs where id = p_id for update; end if;
  if pid is null then raise exception 'not_found'; end if;
  if not ht_may_write(pid) then raise exception 'not_allowed' using errcode = '42501'; end if;
  i := array_position(s, cur);
  if p_failed then
    if f or cur in ('planned', 'accepted') or p_stage <> cur then raise exception 'ht_stage_changed'; end if;
    if btrim(coalesce(p_note, '')) = '' then raise exception 'reason_required'; end if;
  elsif f then
    if p_stage <> 'filling' then raise exception 'ht_stage_changed'; end if;
    r := r + 1;
  else
    if i is null or p_stage is distinct from s[i + 1] then raise exception 'ht_stage_changed'; end if;
    select * into st from ht_settings where master_project_id = pid;
    if cur = 'strength' then v := ht_hold_blocker(p_id, r, 'strength', coalesce(hold, st.strength_hold_h, 4), coalesce(st.allowed_drop_bar, 0.5), min_bar);
    elsif cur = 'leak' then v := ht_hold_blocker(p_id, r, 'leak', coalesce(st.leak_hold_h, 24), coalesce(st.allowed_drop_bar, 0.5)); end if;
    if v is not null then raise exception '%', v; end if;
    if p_stage = 'accepted' and exists (select 1 from ht_forms where target_id = p_id and kind in ('strength', 'leak') and result = 'fail') then raise exception 'ht_form_failed'; end if;
    -- a section of the line is accepted on its own signed minutes: strength and leak, passed, of this very run
    if p_stage = 'accepted' and p_kind = 'section' and exists (select 1 from unnest(array['strength', 'leak']) k where not exists (select 1 from ht_forms m where m.target_id = p_id and m.kind = k and m.result = 'pass' and m.run = r)) then raise exception 'ht_form_missing'; end if;
    if p_stage = 'accepted' and p_kind = 'pack' and not (is_admin_user() or ex_can_configure(pid) or rasta_has_permission(auth.uid(), 'testing', 'approve') or rasta_has_permission(auth.uid(), 'weldqc', 'approve')) then
      raise exception 'hydro_acceptance_requires_approver' using errcode = '42501'; end if;
  end if;
  perform set_config('ht.rpc', '1', true);
  if p_kind = 'section' then update ht_sections set stage = p_stage, failed = p_failed, failed_note = case when p_failed then btrim(p_note) else '' end, run = r, updated_at = now() where id = p_id;
  else update ht_packs set stage = p_stage, failed = p_failed, failed_note = case when p_failed then btrim(p_note) else '' end, run = r, updated_at = now() where id = p_id; end if;
  perform set_config('ht.rpc', '', true);
  insert into ht_events (master_project_id, target_kind, target_id, stage, failed, note, by_user) values (pid, p_kind, p_id, p_stage, p_failed, btrim(coalesce(p_note, '')), coalesce((select email from profiles where id = auth.uid()), '')) returning * into ev;
  return ev;
end $f$;
revoke all on function ht_stage_set(text, uuid, text, boolean, text) from public, anon;
grant execute on function ht_stage_set(text, uuid, text, boolean, text) to authenticated;
