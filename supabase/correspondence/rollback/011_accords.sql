-- Undo of 011_accords.sql. The agreements themselves stay as evidence in cor_accords_kept.
drop trigger if exists cor_receipt_answer on cor_referrals;
drop function if exists cor_receipt_answer_trg(), cor_accord_send(uuid, uuid[], jsonb), cor_accords_look(uuid, boolean), cor_accord_open(uuid), cor_accord_answer(uuid, boolean, text), cor_accord_end(uuid, text), cor_accord_facts(uuid), cor_accord_certified(uuid, uuid, text), cor_letter_accords(uuid);
do $$ declare d text; begin
  if to_regprocedure('public.cor_work_letters()') is not null then
    d := pg_get_functiondef('public.cor_work_letters()'::regprocedure);
    execute replace(d, 'FUNCTION public.cor_work_letters()', 'FUNCTION public.cor_my_work()'); drop function cor_work_letters();
  end if;
end $$;
create or replace function cor_member() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select auth.uid() is not null and (is_admin_user() or exists (select 1 from cor_people where user_id = auth.uid()) or exists (select 1 from cor_referrals where to_user = auth.uid())) $f$;
do $$ begin if to_regclass('public.cor_accords') is not null then create table if not exists cor_accords_kept as select * from cor_accords; revoke all on cor_accords_kept from public, anon, authenticated; alter table cor_accords_kept enable row level security; end if; end $$;
drop table if exists cor_accords cascade;
drop index if exists esg_events_accord;
drop function if exists cor_accord_guard(), cor_accord_tell(uuid, text, jsonb), cor_accord_code();
notify pgrst, 'reload schema';
