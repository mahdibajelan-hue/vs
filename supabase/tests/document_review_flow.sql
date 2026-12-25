-- Flow and access test of execution/076 with separate employer, designer, expert and approver users. Test database only:
-- it ends with an exception on purpose («RESULT …»), so nothing it does stays. Every «BAD» in the result is a failure.
do $t$
declare u uuid[]; em uuid; dg uuid; rv uuid; ap uuid; pid uuid; cyc uuid; did uuid; tr uuid; a uuid; b uuid; c2 uuid; o text := ''; n int; f text;
begin
  -- the number and the signer of a letter (correspondence/003) have their own test: supabase/tests/correspondence_flow.sql
  if to_regprocedure('cor_design_pack_trg()') is not null then alter table ex_bd_letters disable trigger trg_cor_guard; end if;
  select t.project_id, c.id, c.doc_id, c.transmittal_id into pid, cyc, did, tr from ex_eng_doc_cycles c join ex_bd_transmittals t on t.id = c.transmittal_id
    where c.result = 'pending' and t.status in ('issued', 'received') limit 1;
  select array_agg(id) into u from (select p.id from profiles p where not coalesce(p.is_admin, false) and not exists (select 1 from ex_project_roles x where x.user_id = p.id and x.project_id = pid) order by p.id limit 4) q;
  if pid is null or array_length(u, 1) < 4 then raise exception 'RESULT no data to test with'; end if;
  update ex_bd_transmittals set mode = 'comments' where id = tr;
  em := u[1]; dg := u[2]; rv := u[3]; ap := u[4];
  insert into ex_project_roles (project_id, user_id, role, active) values (pid, em, 'employer', true), (pid, dg, 'designer', true), (pid, rv, 'viewer', true), (pid, ap, 'approver', true);
  insert into rasta_user_module_access (user_id, module_key, has_access) select x, 'basicdesign', true from unnest(u) x on conflict (user_id, module_key) do update set has_access = true, expires_at = null;
  perform set_config('request.jwt.claims', json_build_object('sub', em, 'role', 'authenticated')::text, true);
  o := o || format('open=%s appr=%s; ', app_module_open('basicdesign'), ex_bd_can_approve(pid));
  begin perform ex_bd_reviewer_set(cyc, dg, 'add'); o := o || 'BAD designer as reviewer; '; exception when others then null; end;
  perform ex_bd_reviewer_set(cyc, rv, 'add', 'Piping', current_date + 3);
  perform set_config('request.jwt.claims', json_build_object('sub', rv, 'role', 'authenticated')::text, true);
  a := ex_bd_comment_save(cyc, null, '{"body":"شیر PSV-101 طبق API 520 بازبینی شود","page":1,"shape":"cloud","geom":[[0.1,0.2],[0.4,0.5]],"kind":"error","mandatory":true,"lang":"mixed"}');
  b := ex_bd_comment_save(cyc, null, '{"body":"duplicate","mandatory":false,"kind":"improve","lang":"en"}');
  begin perform ex_bd_comment_save(cyc, null, '{"body":"x","page":1}'); o := o || 'BAD page without shape; '; exception when others then null; end;
  begin perform ex_bd_comment_act(a, 'internal'); o := o || 'BAD expert coordinates; '; exception when others then null; end;
  perform ex_bd_reviewer_set(cyc, null, 'done');
  perform set_config('request.jwt.claims', json_build_object('sub', dg, 'role', 'authenticated')::text, true);
  begin perform ex_bd_comment_save(cyc, null, '{"body":"x"}'); o := o || 'BAD designer comments; '; exception when others then null; end;
  execute 'set local role authenticated';
  select count(*) into n from ex_bd_comments where cycle_id = cyc; if n > 0 then o := o || 'BAD designer sees drafts; '; end if;
  select count(*) into n from ex_bd_comment_log where internal; if n > 0 then o := o || 'BAD designer sees internal log; '; end if;
  begin update ex_bd_comments set body = 'x' where id = a; o := o || 'BAD direct update; '; exception when others then null; end;
  begin perform ex_bd_comments_send(cyc, null); o := o || 'BAD direct send; '; exception when others then null; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', em, 'role', 'authenticated')::text, true);
  c2 := ex_bd_comment_save(cyc, null, '{"body":"advisory","mandatory":false}');
  perform ex_bd_comment_act(c2, 'conflict', '', jsonb_build_object('with', a));
  begin perform ex_bd_review(tr, jsonb_build_array(jsonb_build_object('cycle_id', cyc, 'result', 'commented')), true); o := o || 'BAD conflict sent; '; exception when others then o := o || sqlerrm || ' '; end;
  perform ex_bd_comment_act(c2, 'conflict');
  perform ex_bd_comment_act(b, 'merge', '', jsonb_build_object('with', a));
  begin perform ex_bd_review(tr, jsonb_build_array(jsonb_build_object('cycle_id', cyc, 'result', 'approved')), true); o := o || 'BAD approved over a mandatory comment; '; exception when others then o := o || sqlerrm || ' '; end;
  perform ex_bd_review(tr, jsonb_build_array(jsonb_build_object('cycle_id', cyc, 'result', 'commented', 'due', current_date + 10)), true);
  select string_agg(concat_ws('/', no, status), ' ' order by no nulls last) into f from ex_bd_comments where cycle_id = cyc; o := o || '[sent: ' || f || '] ';
  begin perform ex_bd_comment_act(a, 'close'); o := o || 'BAD mandatory closed unanswered; '; exception when others then null; end;
  begin perform ex_bd_comment_act(a, 'waive', 'این مورد طبق صورت‌جلسه پذیرفته شد'); o := o || 'BAD employer waives; '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', dg, 'role', 'authenticated')::text, true);
  begin perform ex_bd_comment_act(a, 'answer', '', '{"answer":"not_fixed"}'); o := o || 'BAD no reason given; '; exception when others then null; end;
  if not exists (select 1 from jsonb_array_elements(ex_bd_review_notices()) x where x->>'id' like 'bd-cm-%') then o := o || 'BAD designer has no notice; '; end if;
  perform ex_bd_comment_act(a, 'answer', 'اصلاح شد', '{"answer":"fixed"}');
  begin perform ex_bd_comment_act(a, 'close'); o := o || 'BAD designer closes; '; exception when others then null; end;
  execute 'set local role authenticated';
  select count(*) into n from ex_bd_comments where cycle_id = cyc; if n <> 3 then o := o || 'BAD designer sees ' || n || ' rows; '; end if;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', em, 'role', 'authenticated')::text, true);
  if not exists (select 1 from jsonb_array_elements(my_engineering_notifications()) x where x->>'id' like 'bd-an-%') then o := o || 'BAD employer has no notice; '; end if;
  begin perform ex_bd_comment_act(a, 'reopen'); o := o || 'BAD reopened without a reason; '; exception when others then null; end;
  perform ex_bd_comment_act(a, 'reopen', 'کامل نیست');
  perform set_config('request.jwt.claims', json_build_object('sub', ap, 'role', 'authenticated')::text, true);
  perform ex_bd_comment_act(a, 'waive', 'طبق صورت‌جلسهٔ ۱۲ پذیرفته شد');
  perform ex_bd_comment_act(c2, 'close', 'نیازی نیست');
  select string_agg(status, ' ') into f from ex_bd_comments where cycle_id = cyc and parent_id is null; o := o || '[end: ' || f || '] ';
  begin update ex_bd_comment_log set note = 'x' where comment_id = a; o := o || 'BAD log changed; '; exception when others then null; end;
  begin delete from ex_bd_comment_log where comment_id = a; o := o || 'BAD log deleted; '; exception when others then null; end;
  -- letters and places (078)
  if to_regprocedure('public.ex_bd_letter_save(uuid,uuid,jsonb)') is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', dg, 'role', 'authenticated')::text, true);
    begin perform ex_bd_letter_save(cyc, null, '{"body":"x"}'); o := o || 'BAD designer writes a letter; '; exception when others then null; end;
    begin perform ex_bd_comment_place(a, cyc, 'gone'); o := o || 'BAD place in its own revision; '; exception when others then null; end;
    perform set_config('request.jwt.claims', json_build_object('sub', em, 'role', 'authenticated')::text, true);
    b := ex_bd_letter_save(cyc, null, jsonb_build_object('letter_no', 'T-1', 'letter_date', current_date, 'recipient', 'r', 'subject', 's', 'body', 'b', 'signer_name', 'n', 'comment_ids', jsonb_build_array(a)));
    begin perform ex_bd_letter_act(b, 'issue'); o := o || 'BAD issued without a file; '; exception when others then null; end;
    begin perform ex_bd_letter_save(cyc, b, jsonb_build_object('comment_ids', jsonb_build_array(gen_random_uuid()))); o := o || 'BAD foreign comment in a letter; '; exception when others then null; end;
    perform set_config('request.jwt.claims', json_build_object('sub', dg, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from ex_bd_letters where id = b; if n > 0 then o := o || 'BAD designer sees a draft letter; '; end if;
    execute 'reset role';
    update ex_bd_letters set status = 'issued' where id = b;
    execute 'set local role authenticated';
    select count(*) into n from ex_bd_letters where id = b; if n <> 1 then o := o || 'BAD designer does not see an issued letter; '; end if;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', em, 'role', 'authenticated')::text, true);
    begin perform ex_bd_letter_save(cyc, b, '{"body":"changed"}'); o := o || 'BAD issued letter changed; '; exception when others then null; end;
    begin perform ex_bd_letter_act(b, 'delete'); o := o || 'BAD issued letter deleted; '; exception when others then null; end;
    o := o || '[letters ok] ';
  end if;
  raise exception 'RESULT %', o;
end $t$;
