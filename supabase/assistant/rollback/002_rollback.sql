-- Undo of assistant/002: the questions' count and the people's own history go with it
drop function if exists asst_use_look();
drop function if exists asst_take(text, text);
drop table if exists asst_talks;
drop table if exists asst_uses;
do $$
begin
  if to_regclass('public.ai_choice') is not null then
    delete from ai_choice where part = 'assistant';
    alter table ai_choice drop constraint if exists ai_choice_part_check;
    alter table ai_choice add constraint ai_choice_part_check check (part in ('letters', 'review', 'films', 'issues', 'missions', 'reports', 'execution', 'competency', 'minutes'));
  end if;
end $$;
notify pgrst, 'reload schema';
