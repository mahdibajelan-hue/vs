-- Supervision 020 — an opinion about a face comparison («خودش است» / «فرد دیگری است») can be corrected, and nothing of it is lost.
-- sv_face_checks keeps the present opinion; every opinion given, the first one too, is a row of sv_face_reviews with the person and the time.
-- Idempotent; no begin/commit. Undo: supabase/supervision/rollback/020_face_review_history.sql
create table if not exists sv_face_reviews (
  id bigint generated always as identity primary key, check_id uuid not null references sv_face_checks(id) on delete cascade,
  master_project_id uuid not null references master_projects(id) on delete cascade, review text not null check (review in ('same', 'other')),
  given_by uuid, by_name text not null default '', given_at timestamptz not null default now());
create index if not exists idx_sv_face_reviews_check on sv_face_reviews (check_id, given_at);
create index if not exists idx_sv_face_reviews_project on sv_face_reviews (master_project_id, given_at desc);
alter table sv_face_reviews enable row level security;
revoke all on sv_face_reviews from anon, authenticated;
grant select on sv_face_reviews to authenticated;
drop policy if exists sv_face_reviews_read on sv_face_reviews;
create policy sv_face_reviews_read on sv_face_reviews for select to authenticated using ((select sv_face_viewer(master_project_id)));
do $$ begin
  if to_regprocedure('public.app_module_open(text)') is not null then
    drop policy if exists app_module_gate on sv_face_reviews;
    create policy app_module_gate on sv_face_reviews as restrictive for all to authenticated using ((select app_module_open('supervision'))) with check ((select app_module_open('supervision')));
  end if;
end $$;
-- the opinions given before today
insert into sv_face_reviews (check_id, master_project_id, review, given_by, by_name, given_at)
  select c.id, c.master_project_id, c.review, c.reviewed_by, coalesce(p.full_name, ''), coalesce(c.reviewed_at, c.created_at)
  from sv_face_checks c left join profiles p on p.id = c.reviewed_by
  where c.review in ('same', 'other') and not exists (select 1 from sv_face_reviews r where r.check_id = c.id);

create or replace function sv_review_face(p_check uuid, p_review text) returns void
language plpgsql security definer set search_path = public as $$
declare c sv_face_checks%rowtype;
begin
  if p_review is null or p_review not in ('same', 'other') then raise exception 'bad_review'; end if;
  select * into c from sv_face_checks where id = p_check for update;
  if not found then raise exception 'not_found'; end if;
  if not sv_face_viewer(c.master_project_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if c.review = p_review then return; end if;   -- a double tap is one opinion
  update sv_face_checks set review = p_review, reviewed_by = auth.uid(), reviewed_at = now() where id = p_check;
  update sv_self_punches set face = p_review where face_check_id = p_check;
  insert into sv_face_reviews (check_id, master_project_id, review, given_by, by_name)
    values (c.id, c.master_project_id, p_review, auth.uid(), coalesce((select full_name from profiles where id = auth.uid()), ''));
end $$;
revoke all on function sv_review_face(uuid, text) from public, anon;
grant execute on function sv_review_face(uuid, text) to authenticated;
notify pgrst, 'reload schema';
