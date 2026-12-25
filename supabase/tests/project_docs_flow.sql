-- Access test of correspondence/007: the list of documents shows a person what the modules themselves would show, no more.
-- Test database only: it ends with an exception on purpose («RESULT …»), so nothing it does stays. Every «BAD» is a failure.
do $t$
declare adm uuid; p uuid := '6b25ebd9-e2f7-4385-90e7-c954a0880232'; u uuid; ex uuid; o text := ''; n int; k text;
begin
  select id into adm from profiles where is_admin and coalesce(account_status, 'active') = 'active' limit 1;
  insert into ex_bd_freezes (project_id, no, code, status, note, signers) values (p, 99, 'FZ-T', 'frozen', 'n', '[]'), (p, 98, 'FZ-P', 'preparing', 'n', '[]');
  select r.user_id into ex from ex_project_roles r join profiles f on f.id = r.user_id where r.project_id = p and r.active and not coalesce(f.is_admin, false) and not rasta_has_permission(f.id, 'execution', 'configure') limit 1;
  select f.id into u from profiles f where not coalesce(f.is_admin, false) and not exists (select 1 from ex_project_roles r where r.user_id = f.id) and not exists (select 1 from master_project_team t where t.user_id = f.id) and not rasta_has_permission(f.id, 'execution', 'configure') limit 1;
  delete from rasta_user_module_access where user_id = ex; insert into rasta_user_module_access (user_id, module_key, has_access, updated_by) select ex, m, false, adm from unnest(array['change', 'basicdesign', 'finance']) m;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', adm, 'role', 'authenticated')::text, true); set local role authenticated;
  if (select count(*) from cor_docs(p) where kind = 'bd_freeze') <> 1 then o := o || 'BAD certificates (a draft is not one); '; end if;
  if exists (select 1 from cor_docs(p) where kind in ('ex_report', 'wq_joint')) then o := o || 'BAD the kinds of the hundreds without being asked; '; end if;
  select coalesce(sum(d.n), 0) into n from cor_doc_days(p) d where d.kind = 'ex_report'; if n <> (select count(*) from ex_reports where project_id = p and status = 'approved') then o := o || 'BAD days; '; end if;
  if exists (select 1 from cor_docs(p, 'ex_report', '2026-11-01', '2026-11-30') where on_date not between '2026-11-01' and '2026-11-30' or kind <> 'ex_report') then o := o || 'BAD month; '; end if;
  if not exists (select 1 from cor_docs(p, null, null, null, 'گواهی fz-t')) or exists (select 1 from cor_docs(p, null, null, null, 'گواهی fz-t nothing')) then o := o || 'BAD search; '; end if; reset role;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated')::text, true); set local role authenticated;
  if exists (select 1 from cor_docs(p)) or exists (select 1 from cor_doc_days(p)) or exists (select 1 from cor_docs(p, null, null, null, '1')) then o := o || 'BAD outsider; '; end if; reset role;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', ex, 'role', 'authenticated')::text, true); set local role authenticated;
  select string_agg(distinct kind, ',') into k from cor_docs(p) where kind in ('change', 'claim', 'bd_freeze', 'bd_statement'); if k is not null then o := o || 'BAD closed modules: ' || k; end if; reset role;
  raise exception 'RESULT % ok', o;
end $t$;
