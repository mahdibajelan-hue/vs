-- Flow and access test of execution/087 (work packages). Test database only: it ends with an exception on purpose
-- («RESULT …»), so nothing it does stays. Every «BAD» is a failure.
do $t$
declare u uuid[]; hd uuid; pm uuid; out_ uuid; pid uuid := '6b25ebd9-e2f7-4385-90e7-c954a0880232'; oth uuid := '5aa1afc2-c569-4546-a07f-2ca4160c2e63'; a uuid[]; d uuid[]; od uuid; o text := ''; j jsonb; k uuid; v text;
begin
  delete from ex_work_packages where project_id in (pid, oth); delete from ex_package_acts where project_id in (pid, oth);
  select array_agg(id) into u from (select p.id from profiles p where not coalesce(p.is_admin, false) and not exists (select 1 from ex_project_roles x where x.user_id = p.id and x.project_id = pid)
    and not rasta_has_permission(p.id, 'execution', 'configure') and not exists (select 1 from master_project_team t where t.user_id = p.id and t.project_id = pid) order by p.id limit 3) q;
  hd := u[1]; pm := u[2]; out_ := u[3];
  insert into rasta_user_module_access (user_id, module_key, has_access) select x, 'engineering', true from unnest(u) x on conflict (user_id, module_key) do update set has_access = true, expires_at = null;
  insert into ex_project_roles (project_id, user_id, role, active) values (pid, hd, 'consultant', true), (pid, pm, 'contractor', true) on conflict (project_id, user_id, role) do update set active = true;
  select array_agg(id) into a from (select id from ex_activities where project_id = pid and active and approval = 'approved' and parent_activity_id is null and title !~ '^اضافه' and base_qty > 0 order by planned_start limit 3) q;
  select array_agg(id) into d from (select id from ex_eng_docs x where project_id = pid and stream = 'detail' and status = 'required' and not exists (select 1 from ex_eng_doc_cycles c where c.doc_id = x.id) order by doc_no limit 4) q;
  select id into od from ex_eng_docs where project_id = oth and stream = 'detail' limit 1;
  -- a stranger neither reads nor writes
  perform set_config('request.jwt.claims', json_build_object('sub', out_, 'role', 'authenticated')::text, true);
  begin perform ex_pkg_save(pid, '{}'); o := o || 'BAD stranger writes; '; exception when others then null; end;
  begin perform ex_pkg_learned(pid); o := o || 'BAD stranger learns; '; exception when others then null; end;
  if has_table_privilege('authenticated', 'ex_package_docs', 'insert') then o := o || 'BAD direct write; '; end if;
  if has_function_privilege('anon', 'public.ex_pkg_save(uuid,jsonb)', 'execute') then o := o || 'BAD anon; '; end if;
  -- the admin makes a package
  perform set_config('request.jwt.claims', json_build_object('sub', '244bc5e5-d9f2-4931-b417-d7eea2ffd444', 'role', 'authenticated')::text, true);
  j := ex_pkg_save(pid, jsonb_build_object('packs', '[{"key":"weld","title":"جوش","sort":4}]'::jsonb, 'acts', (select jsonb_agg(jsonb_build_object('id', x, 'key', 'weld')) from unnest(a) x),
    'docs', (select jsonb_agg(jsonb_build_object('id', x, 'key', 'weld')) from unnest(d || od) x)));
  if (j->>'docs')::int <> 4 then o := o || 'BAD a document of another project got in ' || (j->>'docs') || '; '; end if;
  select id into k from ex_work_packages where project_id = pid and key = 'weld';
  -- nothing is said to anybody before the review
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'role', 'authenticated')::text, true);
  if ex_pkg_notices()::text like '%dd-pk-' || pid || '%' then o := o || 'BAD warned before the review; '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', '244bc5e5-d9f2-4931-b417-d7eea2ffd444', 'role', 'authenticated')::text, true);
  perform ex_pkg_save(pid, jsonb_build_object('docs', jsonb_build_array(jsonb_build_object('id', d[1], 'key', 'weld', 'state', 'removed', 'src', 'rule'))));
  perform ex_pkg_save(pid, jsonb_build_object('packs', jsonb_build_array(jsonb_build_object('key', 'weld', 'start', current_date + 5)), 'review', '["weld"]'::jsonb));
  if (select title || lead_days from ex_work_packages where id = k) <> 'جوش14' then o := o || 'BAD a field that was not sent changed; '; end if;
  if (select string_agg(state, ',' order by state) from ex_package_docs where package_id = k) <> 'confirmed,confirmed,confirmed,removed' then o := o || 'BAD review; '; end if;
  -- a fresh suggestion leaves the decisions alone
  perform ex_pkg_save(pid, jsonb_build_object('soft', true, 'docs', jsonb_build_array(jsonb_build_object('id', d[1], 'key', 'weld'))));
  if (select state from ex_package_docs where package_id = k and doc_id = d[1]) <> 'removed' then o := o || 'BAD a decision was lost; '; end if;
  -- the contractor holds three; one goes to review and is the consultant's
  perform set_config('request.jwt.claims', json_build_object('sub', pm, 'role', 'authenticated')::text, true);
  v := ex_pkg_notices()::text; if v not like '%۳ مدرک مانع%' or v not like '%۵ روز دیگر%' then o := o || 'BAD contractor: ' || v || '; '; end if;
  if my_engineering_notifications()::text not like '%dd-pk-%' then o := o || 'BAD not in the bell; '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated')::text, true);
  if ex_pkg_notices()::text like '%dd-pk-' || pid || '%' then o := o || 'BAD consultant warned for nothing; '; end if;
  perform set_config('request.jwt.claims', '', true); alter table ex_eng_doc_cycles disable trigger user;
  insert into ex_eng_doc_cycles (project_id, doc_id, seq, rev, purpose, submitted_on, result) values (pid, d[2], 1, 'A', 'IFA', current_date, 'pending'); alter table ex_eng_doc_cycles enable trigger user;
  perform set_config('request.jwt.claims', json_build_object('sub', hd, 'role', 'authenticated')::text, true);
  if exists (select 1 from master_project_team where project_id = pid and position_key in ('consultant_pm', 'senior_supervisor') and user_id is not null) then null; -- the head decides there
  elsif ex_pkg_notices()::text not like '%۱ مدرک مانع%' then o := o || 'BAD consultant not warned; '; end if;
  -- the next project learns from this one
  perform set_config('request.jwt.claims', json_build_object('sub', '244bc5e5-d9f2-4931-b417-d7eea2ffd444', 'role', 'authenticated')::text, true);
  j := ex_pkg_learned(oth); if (select count(*) from jsonb_array_elements(j->'docs') x where x->>'p' = pid::text and (x->>'y')::boolean) <> 3 then o := o || 'BAD learned; '; end if;
  if (select count(*) from jsonb_array_elements(ex_pkg_learned(pid)->'docs') x where x->>'p' = pid::text) <> 0 then o := o || 'BAD learns from itself; '; end if;
  raise exception 'RESULT %', coalesce(nullif(o, ''), 'all as expected');
end $t$;
