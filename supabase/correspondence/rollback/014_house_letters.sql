-- Undo of 014_house_letters.sql. The sizes of the templates stay: they are a choice of the app's users by now.
drop function if exists cor_alike(uuid, text, uuid);
drop function if exists cor_words(text);
notify pgrst, 'reload schema';
