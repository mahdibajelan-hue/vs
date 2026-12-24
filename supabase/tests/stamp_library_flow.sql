-- Flow and access test of execution/088 (codes and designs of the stamps). Test database only: it ends with an exception on
-- purpose («RESULT …»), so nothing it does stays. Every «BAD» is a failure.
do $t$
declare pid uuid := '6b25ebd9-e2f7-4385-90e7-c954a0880232'; adm text := '{"sub":"244bc5e5-d9f2-4931-b417-d7eea2ffd444","role":"authenticated"}'; did uuid; cyc uuid; a uuid; o text := ''; j jsonb; st jsonb; h text := repeat('ab', 32);
begin
  perform set_config('request.jwt.claims', '', true);
  select d.id, y.id into did, cyc from ex_eng_docs d join ex_eng_doc_cycles y on y.doc_id = d.id and y.result = 'approved' and y.transmittal_id is not null where d.project_id = pid and d.stream = 'detail' and ex_dd_frozen_in(d.id) is null
    and not exists (select 1 from ex_eng_doc_cycles z where z.doc_id = d.id and z.seq > y.seq) limit 1;
  if did is null then raise exception 'RESULT no approved document'; end if;
  alter table ex_eng_afd disable trigger user; update ex_eng_afd set voided_at = now() where doc_id = did and voided_at is null; alter table ex_eng_afd enable trigger user;
  st := '[{"k":"afd","on":"2026-12-24","style":"band","code":"ST-TESTTEST22","seed":[0.1,0.2,0.3,0.4,0.5,0.6,0.7,0.8],"who":"x","ref":"T-1"}]';
  a := ex_dd_stamp_store(did, cyc, '244bc5e5-d9f2-4931-b417-d7eea2ffd444', 'x/a.pdf', 'a.pdf', 1, h, st);
  begin perform ex_dd_stamp_store(did, cyc, '244bc5e5-d9f2-4931-b417-d7eea2ffd444', 'x/b.pdf', 'b.pdf', 1, h, jsonb_set(st, '{0,code}', '"ST-TESTTEST33"')); o := o || 'BAD stamped twice; '; exception when others then null; end;
  -- a stranger with the code: what is on the paper, nothing of the project or the file
  j := ex_stamp_look('st-testtest22');
  if j->>'state' <> 'ok' or j->>'style' <> 'band' or j->>'mark' <> 'AFC' or j->'seed'->>7 <> '0.8' then o := o || 'BAD look ' || j || '; '; end if;
  if (j->>'can_see')::boolean or j->>'path' is not null or j->>'project' is not null or jsonb_typeof(j->'file') <> 'null' then o := o || 'BAD a stranger sees too much; '; end if;
  if not (ex_stamp_look('ST-TESTTEST22', h)->>'file')::boolean or (ex_stamp_look('ST-TESTTEST22', repeat('cd', 32))->>'file')::boolean then o := o || 'BAD file check; '; end if;
  if ex_stamp_look('', h)->>'code' <> 'ST-TESTTEST22' then o := o || 'BAD not found by its file; '; end if;
  if (ex_stamp_look('ST-NNNNNNNN22')->>'found')::boolean or (ex_stamp_look('%')->>'found')::boolean or (ex_stamp_look(null)->>'found')::boolean then o := o || 'BAD found nothing real; '; end if;
  perform set_config('request.jwt.claims', adm, true); if ex_stamp_look('ST-TESTTEST22')->>'path' <> 'x/a.pdf' then o := o || 'BAD no page for the project; '; end if; perform set_config('request.jwt.claims', '', true);
  -- a newer revision: first under way, then approved; then the copy is voided
  alter table ex_eng_doc_cycles disable trigger user;
  insert into ex_eng_doc_cycles (project_id, doc_id, seq, rev, purpose, submitted_on, result) select pid, did, seq + 1, 'Z9', 'IFA', current_date, 'pending' from ex_eng_doc_cycles where id = cyc;
  if ex_stamp_look('ST-TESTTEST22')->>'state' <> 'review' then o := o || 'BAD review; '; end if;
  update ex_eng_doc_cycles set result = 'approved', result_on = current_date where doc_id = did and rev = 'Z9'; j := ex_stamp_look('ST-TESTTEST22'); if j->>'state' <> 'old' or j->>'newer' <> 'Z9' then o := o || 'BAD old; '; end if;
  delete from ex_eng_doc_cycles where doc_id = did and rev = 'Z9'; alter table ex_eng_doc_cycles enable trigger user;
  alter table ex_eng_afd disable trigger user; update ex_eng_afd set voided_at = now() where id = a; alter table ex_eng_afd enable trigger user;
  if ex_stamp_look('ST-TESTTEST22')->>'state' <> 'void' then o := o || 'BAD void; '; end if;
  if not has_function_privilege('anon', 'public.ex_stamp_look(text,text)', 'execute') then o := o || 'BAD the public page cannot ask; '; end if;
  raise exception 'RESULT %', coalesce(nullif(o, ''), 'all as expected');
end $t$;
