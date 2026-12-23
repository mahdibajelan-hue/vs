-- rollback of execution/077_document_review_demo.sql: the sample comments of KS42-BD-PP-SPC-001 on DEMO-42
do $$ declare d uuid; begin
  select x.id into d from ex_eng_docs x join master_projects p on p.id = x.project_id where p.project_code = 'DEMO-42' and x.doc_no = 'KS42-BD-PP-SPC-001';
  delete from ex_bd_comments where doc_id = d and page is not null and author is null;
  delete from ex_bd_reviewers where cycle_id in (select id from ex_eng_doc_cycles where doc_id = d) and added_by is null;
end $$;
