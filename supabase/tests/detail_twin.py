import re,sys
# Makes the flow tests of detailed design (ex_dd_*, execution/085) from those of basic design: python3 supabase/tests/detail_twin.py OUT_DIR, then run the files it writes.
# Test database only; each ends with an exception on purpose («RESULT …») and every «BAD» in it is a failure.
for n in ['design_freeze_flow','technical_validity_flow','review_routing_flow']:
    s=open(f'supabase/tests/{n}.sql',encoding='utf8').read()
    s=s.replace('ex_bd_','ex_dd_').replace("'basic'","'detail'").replace("'basicdesign'","'engineering'").replace('-BD-','-DD-').replace("'design_consultant_pm'","'contractor_pm'").replace("'engineering_head'","'consultant_pm'")
    s=re.sub(r"'bd([A-Z])",r"'dd\1",s).replace("'bd-","'dd-").replace("'dd-files'","'bd-files'")
    # the parties' roles in the team (the sides of the experts keep their names)
    s=re.sub(r"(insert into ex_project_roles[^;]*;)",lambda m:m[1].replace("'employer'","'consultant'").replace("'designer'","'contractor'").replace("'viewer'","'supervision'"),s)
    s=s.replace("select credits into cr from ex_dd_contracts where project_id = pid; cr := coalesce(cr,","cr := coalesce(cr,")
    s=re.sub(r"\nbegin\n","\nbegin\n  update ex_eng_docs set list_weight = weight where stream = 'detail' and project_id = '6b25ebd9-e2f7-4385-90e7-c954a0880232';\n",s,1)
    if n=='review_routing_flow': # a sent comment to answer; the register of the test project has its cycles without comments
        s=s.replace("\n  select d.project_id, d.id,","\n  update ex_eng_doc_cycles c set result = 'commented' from ex_eng_docs d where d.id = c.doc_id and d.stream = 'detail' and d.project_id = '6b25ebd9-e2f7-4385-90e7-c954a0880232' and c.result = 'rejected';\n  insert into ex_dd_comments (project_id, doc_id, cycle_id, side, body, status, sent_at, author_name) select d.project_id, d.id, c.id, 'employer', 'sample', 'open', now(), 'x' from ex_eng_docs d join lateral (select * from ex_eng_doc_cycles y where y.doc_id = d.id and y.result <> 'withdrawn' order by seq desc limit 1) c on c.result in ('commented', 'approved_as_noted') where d.stream = 'detail' and d.project_id = '6b25ebd9-e2f7-4385-90e7-c954a0880232' limit 1;\n  select d.project_id, d.id,",1)
    open(f'{sys.argv[1]}/dd_{n}.sql','w',encoding='utf8').write(s)
