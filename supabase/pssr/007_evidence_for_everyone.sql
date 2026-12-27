-- 007 — the warnings of the other modules are the same for everyone who may open PSSR.
-- They were read from each module's own tables, so someone without that module saw «nothing open» where there was something.
-- Only what the page shows is returned: codes, titles and states. Also: the sign chain is replaced in one piece.
-- Rollback: rollback/007_rollback.sql
create or replace function pssr_evidence(p_project uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null or not app_module_open('pssr') or p_project not in (select my_projects()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'ncr', (select coalesce(jsonb_agg(jsonb_build_object('code', code, 'text', description) order by code), '[]') from ex_ncr where project_id = p_project and status not in ('closed', 'void')),
    'docs', (select coalesce(jsonb_agg(jsonb_build_object('code', doc_no, 'text', title, 'category', category) order by doc_no), '[]') from ex_eng_docs where project_id = p_project and status not in ('approved', 'superseded')),
    'moc', (select coalesce(jsonb_agg(jsonb_build_object('code', cr_number, 'text', title, 'status', status) order by cr_number), '[]') from chg_change_requests where master_project_id = p_project and status not in ('closed', 'rejected', 'cancelled', 'implemented')),
    'ht', (select coalesce(jsonb_agg(jsonb_build_object('code', code, 'km_from', km_from, 'km_to', km_to, 'failed', failed) order by seq), '[]') from ht_sections where master_project_id = p_project and (stage <> 'accepted' or failed)),
    -- the hydrotest packages of a station, placed by the station's kilometre
    'ht_packs', (select coalesce(jsonb_agg(jsonb_build_object('code', k.code, 'station', k.station, 'stage', k.stage, 'failed', k.failed,
        'km', coalesce((select s.km from sp_stations s where s.master_project_id = p_project and not s.archived and s.code = k.station limit 1), (select a.km from pdt_assets a where a.master_project_id = p_project and a.tag = k.station limit 1))) order by k.code), '[]')
      from ht_packs k where k.master_project_id = p_project and k.category = 'station' and (k.stage <> 'accepted' or k.failed)),
    'packs', (select coalesce(jsonb_agg(jsonb_build_object('system_id', pssr_system_id, 'code', pack_no, 'status', status, 'punch_a', punch_a) order by pack_no), '[]') from cs_test_packs where project_id = p_project and not archived and pssr_system_id is not null and (status not in ('tested', 'reinstated') or punch_a > 0)),
    'equipment', (select coalesce(jsonb_agg(jsonb_build_object('system_id', pssr_system_id, 'code', tag, 'text', title, 'steps', steps) order by tag), '[]') from cs_equipment where project_id = p_project and not archived and pssr_system_id is not null));
end $f$;

create or replace function pssr_signers_save(p_project uuid, p_rows jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'pssr_chain_missing'; end if;
  delete from pssr_signers where master_project_id = p_project;
  insert into pssr_signers (master_project_id, seq, role_label, person_label, signer_email, step_rule, is_manual)
  select p_project, x.seq, btrim(coalesce(x.role_label, '')), btrim(coalesce(x.person_label, '')), btrim(coalesce(x.signer_email, '')), coalesce(x.step_rule, 'any'), coalesce(x.is_manual, false) from jsonb_populate_recordset(null::pssr_signers, p_rows) x;
end $f$;
revoke all on function pssr_evidence(uuid), pssr_signers_save(uuid, jsonb) from public, anon;
grant execute on function pssr_evidence(uuid), pssr_signers_save(uuid, jsonb) to authenticated;
