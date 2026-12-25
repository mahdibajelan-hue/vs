-- Undo of 015_ai_voice.sql: pieces of speech are bound by nothing but the switch of their part.
drop function if exists ai_take_voice(uuid);
notify pgrst, 'reload schema';
