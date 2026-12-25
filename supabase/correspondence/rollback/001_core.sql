-- Undo of 001 (after rollback/002): the register, its referrals and its numbers are lost. Files stay in the bucket «cor-docs».
drop policy if exists cor_docs_read on storage.objects;
drop policy if exists cor_docs_insert on storage.objects;
drop table if exists cor_events, cor_referrals, cor_letters, cor_templates, cor_counters, cor_settings, cor_people cascade;
drop function if exists cor_can(uuid, text), cor_sees(uuid), cor_file_ok(text, text), cor_referred(), cor_of_project(uuid, uuid), cor_file_project(text), cor_today(), cor_jalali_year(date), cor_give_number(uuid), cor_save(uuid, jsonb), cor_step(uuid, text, text), cor_sign_begin(uuid), cor_sign_finish(uuid, text, text, jsonb), cor_cover(uuid, text, date),
  cor_refer(uuid, uuid[], text, text, date), cor_refer_step(uuid, text, text), cor_person_save(uuid, uuid, jsonb), cor_person_remove(uuid), cor_may_design(), cor_template_save(uuid, jsonb), cor_template_remove(uuid), cor_settings_save(jsonb), cor_member(), cor_my_work(), cor_look(text, text);
