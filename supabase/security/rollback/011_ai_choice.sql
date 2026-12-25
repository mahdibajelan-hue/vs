-- Undo of 011_ai_choice.sql: every part goes back to «auto».
drop function if exists ai_choice_set(text, text), ai_choices();
drop table if exists ai_choice;
notify pgrst, 'reload schema';
