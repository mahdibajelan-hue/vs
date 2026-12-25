-- «رونوشت» to people who have an account here, and who can be written to at all.
--   cor_of_project     a member of the project's team («داده‌های پایه ← تیم پروژه») belongs to it as well, not only somebody with a scope of access: he was offered in
--                      the list of addressees and then refused with «این شخص به این پروژه دسترسی ندارد». It lets nobody read more by itself: a person sees only what is put before him
--   cor_addressees     who may be chosen for a project, so that the list and the check are one
--   cor_letters.cc_list  the copies row by row: {user, honor, name, title, note}; user is empty for somebody outside the system. The printed words stay in «cc»
--   at the signature   the letter goes into the inbox of those with an account, «جهت اطلاع»
-- Needs 001 to 014. Idempotent; no begin/commit. Undo: rollback/015_copies.sql.
create or replace function cor_of_project(p_user uuid, p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from cor_people where user_id = p_user and (project_id is null or project_id = p_project)) or (p_project is not null and coalesce(rasta_project_scope_ok(p_user, p_project), false))
    or exists (select 1 from master_project_team where user_id = p_user and project_id = p_project)
    or exists (select 1 from profiles where id = p_user and (is_admin or p_project is null));
$f$;
create or replace function cor_addressees(p_project uuid) returns setof uuid language sql stable security definer set search_path to 'public' as $f$
  select id from profiles where cor_member() and cor_of_project(id, p_project) $f$;
create or replace function cor_names(p uuid[]) returns text language sql stable security definer set search_path to 'public' as $f$ select string_agg(coalesce(nullif(btrim(full_name), ''), 'بدون نام'), '، ' order by full_name) from profiles where id = any (p) $f$;

alter table cor_letters add column if not exists cc_list jsonb not null default '[]';
do $$ declare d text; a text; begin
  d := pg_get_functiondef('public.cor_save(uuid,jsonb)'::regprocedure);
  if position('cc_list' in d) = 0 then
    a := 'cc = coalesce(p->>''cc'', '''')'; if position(a in d) = 0 then raise exception 'cor_save is not the expected version'; end if;
    d := replace(d, a, 'cc_list = case when jsonb_typeof(p->''cc_list'') = ''array'' and length((p->''cc_list'')::text) < 20000 then p->''cc_list'' else ''[]''::jsonb end, ' || a);
    -- who it is, not only that somebody is
    a := 'exists (select 1 from unnest(v_to) z where not cor_of_project(z, v_project)) then raise exception ''person_not_in_project'''; if position(a in d) = 0 then raise exception 'cor_save is not the expected version'; end if;
    execute replace(d, a, a || ' using detail = cor_names(array(select z from unnest(v_to) z where not cor_of_project(z, v_project)))');
  end if;
  d := pg_get_functiondef('public.cor_open(uuid)'::regprocedure);
  if position('cc_list' in d) = 0 then
    a := '''to_users'', to_jsonb(l.to_users)'; if position(a in d) = 0 then raise exception 'cor_open is not the expected version'; end if;
    execute replace(d, a, a || ', ''cc_list'', l.cc_list');
  end if;
  d := pg_get_functiondef('public.cor_sign_finish(uuid,text,text,jsonb)'::regprocedure);
  if position('cor_put_copies' in d) = 0 then
    a := 'insert into cor_events (letter_id, step) values (p_id, ''issue'');'; if position(a in d) = 0 then raise exception 'cor_sign_finish is not the expected version'; end if;
    execute replace(d, a, a || ' perform cor_put_copies(p_id);');
  end if;
  -- the same people can be given access to the letters
  d := pg_get_functiondef('public.cor_person_save(uuid,uuid,jsonb)'::regprocedure);
  if position('cor_of_project' in d) = 0 then
    a := 'not (coalesce(rasta_project_scope_ok(p_user, p_project), false) or exists (select 1 from profiles where id = p_user and is_admin))'; if position(a in d) = 0 then raise exception 'cor_person_save is not the expected version'; end if;
    execute replace(d, a, 'not cor_of_project(p_user, p_project)');
  end if;
end $$;
create or replace function cor_put_copies(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters;
begin
  select * into l from cor_letters where id = p_id;
  -- an addressee gets the letter itself; somebody who has left the project since stays on the paper only
  insert into cor_referrals (letter_id, to_user, purpose, note)
    select p_id, x.u, 'info', left('رونوشت' || coalesce(': ' || nullif(btrim(x.note), ''), ''), 500) from (
      select distinct on (u) u, note from (select case when c->>'user' ~ '^[0-9a-f-]{36}$' then (c->>'user')::uuid end u, c->>'note' note, n from jsonb_array_elements(l.cc_list) with ordinality z(c, n) limit 60) q where u is not null order by u, n) x
    where x.u <> auth.uid() and not x.u = any (l.to_users) and cor_of_project(x.u, l.project_id);
end $f$;
revoke all on function cor_addressees(uuid), cor_names(uuid[]), cor_put_copies(uuid) from public, anon, authenticated;
grant execute on function cor_addressees(uuid) to authenticated;
notify pgrst, 'reload schema';
