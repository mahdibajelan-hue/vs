-- undo of 011_training.sql (the taught films and networks are lost; the files stay in the bucket)
drop function if exists wq_model_use(uuid, uuid);
drop table if exists wq_models, wq_letter_samples, wq_train_films;
alter table wq_ai_samples drop column if exists patch;
alter table wq_films drop column if exists letters;
do $$ begin
  if to_regclass('public.ai_choice') is null then return; end if;
  delete from ai_choice where part = 'films';
  alter table ai_choice drop constraint if exists ai_choice_part_check;
  alter table ai_choice add constraint ai_choice_part_check check (part in ('letters','review','issues','missions','reports','execution','competency'));
end $$;
notify pgrst, 'reload schema';
