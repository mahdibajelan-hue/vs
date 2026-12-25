drop function if exists cor_learn(jsonb), cor_lessons();
drop table if exists cor_lessons_log;
notify pgrst, 'reload schema';
