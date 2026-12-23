-- rollback of execution/078_document_review_letters.sql: the confirmed places and the letters are deleted (their files stay in bd-files)
drop function if exists public.ex_bd_letter_act(uuid, text, text, text, text);
drop function if exists public.ex_bd_letter_save(uuid, uuid, jsonb);
drop function if exists public.ex_bd_comment_place(uuid, uuid, text, int, text, jsonb);
drop table if exists ex_bd_letters;
drop table if exists ex_bd_comment_places;
