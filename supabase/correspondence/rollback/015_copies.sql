-- Undo of 015_copies.sql. The words of the copies stay on the letters («cc»); their rows are forgotten.
do $$ declare d text; begin
  d := pg_get_functiondef('public.cor_save(uuid,jsonb)'::regprocedure);
  d := replace(d, 'cc_list = case when jsonb_typeof(p->''cc_list'') = ''array'' and length((p->''cc_list'')::text) < 20000 then p->''cc_list'' else ''[]''::jsonb end, ', '');
  execute replace(d, ' using detail = cor_names(array(select z from unnest(v_to) z where not cor_of_project(z, v_project)))', '');
  d := pg_get_functiondef('public.cor_open(uuid)'::regprocedure); execute replace(d, ', ''cc_list'', l.cc_list', '');
  d := pg_get_functiondef('public.cor_sign_finish(uuid,text,text,jsonb)'::regprocedure); execute replace(d, ' perform cor_put_copies(p_id);', '');
  d := pg_get_functiondef('public.cor_person_save(uuid,uuid,jsonb)'::regprocedure); execute replace(d, 'not cor_of_project(p_user, p_project)', 'not (coalesce(rasta_project_scope_ok(p_user, p_project), false) or exists (select 1 from profiles where id = p_user and is_admin))');
end $$;
drop function if exists cor_put_copies(uuid), cor_names(uuid[]), cor_addressees(uuid);
create or replace function cor_of_project(p_user uuid, p_project uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from cor_people where user_id = p_user and (project_id is null or project_id = p_project)) or (p_project is not null and coalesce(rasta_project_scope_ok(p_user, p_project), false))
    or exists (select 1 from profiles where id = p_user and (is_admin or p_project is null));
$f$;
alter table cor_letters drop column if exists cc_list;
notify pgrst, 'reload schema';
