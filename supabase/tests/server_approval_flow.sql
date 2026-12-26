-- PSSR signatures and permit (pssr/006): run on the TEST database as its owner; everything is rolled back.
-- Needs the demo project 5aa1afc2… with its system ST-01 and one ordinary member who can open the module.
begin;
do $$ declare pr uuid := '5aa1afc2-c569-4546-a07f-2ca4160c2e63'; s uuid; u uuid; e text; n int; m uuid;
begin
  select id into s from pssr_systems where code = 'ST-01' and master_project_id = pr;
  select t.user_id, lower(p.email) into u, e from master_project_team t join profiles p on p.id = t.user_id where t.project_id = pr and not coalesce(p.is_admin, false) and p.email <> '' and um_module_open_for(p.id, 'pssr', true) limit 1;
  update sec_settings set sign_2fa = false where id = 1;
  delete from pssr_signoffs where system_id = s; delete from pssr_gasin_permits where system_id = s;
  update pssr_signers set signer_email = 'someone.else@example.com' where master_project_id = pr;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); set local role authenticated;
  begin insert into pssr_signoffs (system_id, seq, role_label, decision, signed_by) values (s, 1, 'x', 'sign', 'y'); raise exception 'FAIL 1: written past the function'; exception when insufficient_privilege then null; end;
  begin perform pssr_sign(s, 1, 'سرپرست کارگاه', 'sign'); raise exception 'FAIL 2'; exception when others then if sqlerrm <> 'pssr_not_signer' then raise; end if; end;
  begin insert into pssr_gasin_permits (system_id, status) values (s, 'approved'); raise exception 'FAIL 3'; exception when others then if sqlerrm <> 'use_rpc' then raise; end if; end;
  insert into pssr_gasin_permits (system_id, ptw_no) values (s, 'P-1');
  begin perform pssr_permit_set(s, 'approved'); raise exception 'FAIL 4'; exception when others then if sqlerrm <> 'pssr_rfsu_missing' then raise; end if; end;
  -- the chain is an administrator's: the e-mails are set as the server itself
  reset role; perform set_config('request.jwt.claims', '', true); update pssr_signers set signer_email = e where master_project_id = pr;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); set local role authenticated;
  perform pssr_sign(s, 1, 'سرپرست کارگاه', 'sign');
  begin perform pssr_sign(s, 3, 'مسئول HSE طرح', 'sign'); raise exception 'FAIL 5: a step was skipped'; exception when others then if sqlerrm <> 'pssr_not_turn' then raise; end if; end;
  reset role;
  -- goods with a ledger, and a project with records, stay
  select material_id into m from mtl_txns limit 1; update mtl_materials set is_demo = false where id = m;
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from profiles where is_admin limit 1), 'role', 'authenticated')::text, true); set local role authenticated;
  begin delete from mtl_materials where id = m; raise exception 'FAIL 6'; exception when others then if sqlerrm <> 'item_has_records' then raise; end if; end;
  begin delete from master_projects where id = pr; raise exception 'FAIL 7'; exception when others then if sqlerrm <> 'project_has_records' then raise; end if; end;
  reset role; raise notice 'server approval flow: ok';
end $$;
rollback;
