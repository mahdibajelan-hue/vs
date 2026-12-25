-- A copy whose name is not printed: the letter goes into the person's inbox, and neither the paper nor the other readers of the letter show him.
--   cc_list[].shown = false   chosen by the writer, only for somebody with an account
--   cor_referrals.hidden      the referral made of it, and whatever that person passes on himself
-- Who still sees him: the writer, the signer and the issuer of the letter, those who manage the project's letters, and he himself. For everybody else his referral, his
-- opening of the letter and his steps are left out, also in the certificate of delivery, which is made to be shown to others.
-- Needs 001 to 016. Idempotent; no begin/commit. Undo: rollback/017_quiet_copies.sql.
alter table cor_referrals add column if not exists hidden boolean not null default false;
create or replace function cor_quiet_ok(p_letter uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from cor_letters l where l.id = p_letter and (auth.uid() in (l.created_by, l.signer_id, l.issued_by) or cor_can(l.project_id, 'manage'))) $f$;
create or replace function cor_quiet_users(p_letter uuid) returns setof uuid language sql stable security definer set search_path to 'public' as $f$
  select r.to_user from cor_referrals r join cor_letters l on l.id = r.letter_id where r.letter_id = p_letter and r.hidden and r.to_user is distinct from l.created_by and r.to_user is distinct from l.signer_id
    and not exists (select 1 from cor_referrals o where o.letter_id = p_letter and o.to_user = r.to_user and not o.hidden) $f$;
create or replace function cor_quiet_trg() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin if not new.hidden and new.from_user in (select cor_quiet_users(new.letter_id)) then new.hidden := true; end if; return new; end $f$;
drop trigger if exists cor_quiet on cor_referrals;
create trigger cor_quiet before insert on cor_referrals for each row execute function cor_quiet_trg();

-- the question the policies ask, in a schema the app's address does not reach: over it anybody could try name after name
create schema if not exists farin_private;
create or replace function farin_private.cor_shows(p_letter uuid, p_user uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select p_user is null or p_user = auth.uid() or not exists (select 1 from cor_quiet_users(p_letter) u where u = p_user) or cor_quiet_ok(p_letter) $f$;
revoke all on schema farin_private from public, anon; grant usage on schema farin_private to authenticated;
revoke all on function farin_private.cor_shows(uuid, uuid) from public, anon; grant execute on function farin_private.cor_shows(uuid, uuid) to authenticated;
drop policy if exists cor_referrals_quiet on cor_referrals;
create policy cor_referrals_quiet on cor_referrals as restrictive for select to authenticated using (not hidden or from_user = (select auth.uid()) or farin_private.cor_shows(letter_id, to_user));
drop policy if exists cor_receipts_quiet on cor_receipts;
create policy cor_receipts_quiet on cor_receipts as restrictive for select to authenticated using (user_id is null or farin_private.cor_shows(letter_id, user_id));
drop policy if exists cor_events_quiet on cor_events;
create policy cor_events_quiet on cor_events as restrictive for select to authenticated using (by_user is null or farin_private.cor_shows(letter_id, by_user));

create or replace function cor_cc_for(p_letter uuid, p_list jsonb) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select case when cor_quiet_ok(p_letter) then p_list else coalesce((select jsonb_agg(c order by n) from jsonb_array_elements(p_list) with ordinality z(c, n) where c->'shown' is distinct from 'false'::jsonb or c->>'user' = auth.uid()::text), '[]') end $f$;
create or replace function cor_letter_shut(p_letter uuid) returns text[] language sql stable security definer set search_path to 'public' as $f$
  select case when cor_sees(p_letter) then coalesce((select array_agg(distinct f.full_name) from cor_referrals r join cor_letters l on l.id = r.letter_id join profiles f on f.id = r.to_user where l.id = p_letter and l.project_id in (select cor_closed_for(r.to_user)) and farin_private.cor_shows(l.id, r.to_user)), '{}') end $f$;
create or replace function cor_put_copies(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare l cor_letters;
begin
  select * into l from cor_letters where id = p_id;
  -- an addressee gets the letter itself; somebody who has left the project since stays on the paper only
  insert into cor_referrals (letter_id, to_user, purpose, note, hidden)
    select p_id, x.u, 'info', left(case when x.quiet then 'رونوشت بدون درج نام روی نامه' else 'رونوشت' end || coalesce(': ' || nullif(btrim(x.note), ''), ''), 500), x.quiet from (
      select distinct on (u) u, note, quiet from (select case when c->>'user' ~ '^[0-9a-f-]{36}$' then (c->>'user')::uuid end u, c->>'note' note, c->'shown' is not distinct from 'false'::jsonb quiet, n from jsonb_array_elements(l.cc_list) with ordinality z(c, n) limit 60) q where u is not null order by u, quiet, n) x
    where x.u <> auth.uid() and not x.u = any (l.to_users) and cor_of_project(x.u, l.project_id);
end $f$;
do $$ declare d text; x record; begin
  d := pg_get_functiondef('public.cor_open(uuid)'::regprocedure);
  if position('cor_cc_for' in d) = 0 then
    if position('''cc_list'', l.cc_list' in d) = 0 then raise exception 'cor_open is not the expected version'; end if;
    execute replace(d, '''cc_list'', l.cc_list', '''cc_list'', cor_cc_for(l.id, l.cc_list)');
  end if;
  d := pg_get_functiondef('public.cor_receipt_facts(uuid)'::regprocedure);
  if position('cor_quiet_users' in d) = 0 then
    for x in select * from (values ('on e.id = r.event_id where r.letter_id = p_id', ' and (r.user_id is null or r.user_id not in (select cor_quiet_users(p_id)))'), ('where r.letter_id = p_id and o.status = ''sent''', ' and not r.hidden'), ('from cor_referrals r where r.letter_id = p_id', ' and not r.hidden')) v(a, more) loop
      if position(x.a in d) = 0 then raise exception 'cor_receipt_facts is not the expected version'; end if;
      d := replace(d, x.a, x.a || x.more);
    end loop;
    execute d;
  end if;
end $$;
revoke all on function cor_quiet_ok(uuid), cor_quiet_users(uuid), cor_quiet_trg(), cor_cc_for(uuid, jsonb), cor_put_copies(uuid) from public, anon, authenticated;
notify pgrst, 'reload schema';
