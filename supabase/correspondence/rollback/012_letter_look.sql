-- Undo of 012_letter_look.sql.
do $$ declare d text; begin
  d := pg_get_functiondef('public.cor_save(uuid,jsonb)'::regprocedure);
  execute replace(d, 'look = case when jsonb_typeof(p->''look'') = ''object'' and length((p->''look'')::text) < 1000 then p->''look'' else look end, ', '');
  d := pg_get_functiondef('public.cor_open(uuid)'::regprocedure);
  execute replace(d, ', ''look'', l.look', '');
end $$;
drop function if exists cor_slogan_save(uuid, text, date, date), cor_slogan_remove(uuid);
drop table if exists cor_slogans;
alter table cor_letters drop column if exists look;
notify pgrst, 'reload schema';
