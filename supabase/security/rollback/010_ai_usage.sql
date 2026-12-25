drop function if exists ai_note(text, text, text, bigint, bigint, int), ai_usage_look(int);
drop table if exists ai_usage;
notify pgrst, 'reload schema';
