drop function if exists cor_term_save(uuid, jsonb), cor_term_remove(uuid);
drop table if exists cor_terms;
notify pgrst, 'reload schema';
