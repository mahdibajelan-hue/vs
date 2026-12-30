-- Undo 020: the opinion is kept as before, without its history (the present opinion stays in sv_face_checks).
create or replace function sv_review_face(p_check uuid, p_review text) returns void
language plpgsql security definer set search_path = public as $$
declare v_project uuid;
begin
  if p_review not in ('same', 'other') then raise exception 'bad_review'; end if;
  select master_project_id into v_project from sv_face_checks where id = p_check;
  if v_project is null then raise exception 'not_found'; end if;
  if not sv_face_viewer(v_project) then raise exception 'not_allowed' using errcode = '42501'; end if;
  update sv_face_checks set review = p_review, reviewed_by = auth.uid(), reviewed_at = now() where id = p_check;
  update sv_self_punches set face = p_review where face_check_id = p_check;
end $$;
drop table if exists sv_face_reviews;
notify pgrst, 'reload schema';
