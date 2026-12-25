-- Undo of 017_quiet_copies.sql. Careful: whoever was kept out of sight is shown again to every reader of the letter.
drop policy if exists cor_referrals_quiet on cor_referrals;
drop policy if exists cor_receipts_quiet on cor_receipts;
drop policy if exists cor_events_quiet on cor_events;
drop trigger if exists cor_quiet on cor_referrals;
do $$ declare d text; begin
  d := pg_get_functiondef('public.cor_open(uuid)'::regprocedure); execute replace(d, 'cor_cc_for(l.id, l.cc_list)', 'l.cc_list');
  d := pg_get_functiondef('public.cor_receipt_facts(uuid)'::regprocedure); execute replace(replace(d, ' and (r.user_id is null or r.user_id not in (select cor_quiet_users(p_id)))', ''), ' and not r.hidden', '');
end $$;
create or replace function cor_put_copies(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters;
begin
  select * into l from cor_letters where id = p_id;
  -- an addressee gets the letter itself; somebody who has left the project since stays on the paper only
  insert into cor_referrals (letter_id, to_user, purpose, note)
    select p_id, x.u, 'info', left('رونوشت' || coalesce(': ' || nullif(btrim(x.note), ''), ''), 500) from (
      select distinct on (u) u, note from (select case when c->>'user' ~ '^[0-9a-f-]{36}$' then (c->>'user')::uuid end u, c->>'note' note, n from jsonb_array_elements(l.cc_list) with ordinality z(c, n) limit 60) q where u is not null order by u, n) x
    where x.u <> auth.uid() and not x.u = any (l.to_users) and cor_of_project(x.u, l.project_id);
end $f$;
create or replace function cor_letter_shut(p_letter uuid) returns text[] language sql stable security definer set search_path to 'public' as $f$
  select case when cor_sees(p_letter) then coalesce((select array_agg(distinct f.full_name) from cor_referrals r join cor_letters l on l.id = r.letter_id join profiles f on f.id = r.to_user where l.id = p_letter and l.project_id in (select cor_closed_for(r.to_user))), '{}') end $f$;
drop function if exists farin_private.cor_shows(uuid, uuid);
drop function if exists cor_quiet_trg(), cor_cc_for(uuid, jsonb), cor_quiet_users(uuid), cor_quiet_ok(uuid);
alter table cor_referrals drop column if exists hidden;
notify pgrst, 'reload schema';
