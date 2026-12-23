-- rollback of execution/076_document_review.sql — the comments stay; their place, number, state and trail are removed.
-- Afterwards re-run 074 (comment policy, issue, review, undo, comment functions, notices).
drop table if exists ex_bd_comment_log;
drop function if exists public.ex_bd_log_keep();
drop function if exists public.ex_bd_review_notices() cascade;
drop function if exists public.ex_bd_cycle_native(uuid, text, text);
drop function if exists public.ex_bd_comment_act(uuid, text, text, jsonb);
drop function if exists public.ex_bd_comment_save(uuid, uuid, jsonb);
drop function if exists public.ex_bd_comments_send(uuid, date);
drop function if exists public.ex_bd_reviewer_set(uuid, uuid, text, text, date, text);
drop function if exists public.ex_bd_people(uuid);
drop policy if exists ex_bd_comments_read on ex_bd_comments;
drop policy if exists bd_files_write on storage.objects;
drop table if exists ex_bd_reviewers;
drop function if exists public.ex_bd_is_reviewer(uuid);
drop function if exists public.ex_bd_can_waive(uuid);
drop function if exists public.ex_bd_me();
delete from ex_bd_comments where parent_id is null and status in ('merged', 'dropped', 'internal');
alter table ex_bd_comments drop column if exists doc_id, drop column if exists no, drop column if exists status, drop column if exists sent_at, drop column if exists page, drop column if exists shape, drop column if exists geom, drop column if exists quote,
  drop column if exists topic, drop column if exists discipline, drop column if exists kind, drop column if exists mandatory, drop column if exists priority, drop column if exists lang, drop column if exists std_ref, drop column if exists owner_name, drop column if exists due_on,
  drop column if exists merged_into, drop column if exists conflicts_with, drop column if exists answer_act, drop column if exists answered_at, drop column if exists answered_by, drop column if exists closed_at, drop column if exists closed_by, drop column if exists closed_by_name, drop column if exists waive_reason;
alter table ex_eng_doc_cycles drop column if exists native_path, drop column if exists native_name;
