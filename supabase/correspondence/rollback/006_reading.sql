drop function if exists cor_letter_signs(uuid), cor_read_set(uuid[], boolean);
drop table if exists cor_reads;
notify pgrst, 'reload schema';
