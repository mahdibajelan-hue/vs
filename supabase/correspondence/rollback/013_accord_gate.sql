-- Undo of 013_accord_gate.sql: nothing is closed any more. The signed agreements stay in cor_accords. Run 011 again afterwards for its own lists and inbox.
drop policy if exists cor_letters_shut on cor_letters;
drop policy if exists cor_referrals_shut on cor_referrals;
do $$ declare d text; begin
  d := pg_get_functiondef('public.cor_can(uuid,text)'::regprocedure); execute replace(d, '(p_project is null or p_project not in (select cor_closed())) and ', '');
  d := pg_get_functiondef('public.cor_sees(uuid)'::regprocedure); execute replace(d, 'not exists (select 1 from cor_letters shut where shut.id = p_id and shut.project_id in (select cor_closed())) and ', '');
  d := pg_get_functiondef('public.cor_accord_guard()'::regprocedure); execute replace(replace(d, 'new.single, ', ''), 'old.single, ', '');
  d := pg_get_functiondef('public.cor_person_save(uuid,uuid,jsonb)'::regprocedure);
  d := replace(replace(d, 'needs_accord, sign_title) values', 'sign_title) values'), '(p->>''needs_accord'')::boolean, btrim(', 'btrim(');
  execute regexp_replace(d, 'if not is_admin_user\(\) and \(p->>''needs_accord''\)::boolean is false then .*?end if;\s*', '');
end $$;
create or replace function cor_my_work() returns jsonb language sql stable security definer set search_path to 'public' as $f$ select cor_work_letters() $f$;
drop function if exists cor_accord_due(boolean), cor_accord_text_save(jsonb), cor_accord_text_look(), cor_letter_shut(uuid), cor_closed_mine(), cor_closed(), cor_closed_for(uuid);
drop table if exists cor_accord_text;
alter table cor_people drop column if exists needs_accord;
notify pgrst, 'reload schema';
