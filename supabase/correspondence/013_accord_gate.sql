-- The agreement as a gate: the project managers of contractors and consultants sign it once, alone, before the letters of their project open to them.
--   cor_accord_text        the standing text. Written and switched on by the system admin; the signed agreements come to him («owner»)
--   cor_people.needs_accord  empty: by position (the contractor's, the consultant's and the designer's project manager) · true: this person too · false: not him
--   cor_closed             the projects whose letters are closed to the signed-in person until he signs. cor_can, cor_sees and the lists obey it, so nothing
--                          is reached by another way either. An agreement that ends closes them again
--   cor_accord_due         called when he enters: puts the text before him, one agreement for each project
-- The agreements themselves are the rows of cor_accords (011): same lock, same chain, same paper; «single» ones carry one signature, the party's.
-- Needs 001 to 012, usermgmt/012. Idempotent; no begin/commit. Undo: rollback/013_accord_gate.sql.
alter table cor_people add column if not exists needs_accord boolean;
alter table cor_accords add column if not exists single boolean not null default false, add column if not exists owner_seen_at timestamptz;
create table if not exists cor_accord_text (
  id int primary key default 1 check (id = 1), active boolean not null default false, title text not null, body text not null,
  owner uuid not null references profiles (id), owner_title text not null default '', org text not null, updated_at timestamptz not null default now()
);
alter table cor_accord_text enable row level security;
revoke all on cor_accord_text from public, anon, authenticated;

create or replace function cor_closed_for(p_user uuid) returns setof uuid language sql stable security definer set search_path to 'public' as $f$
  select x.project_id from (
      select p.project_id from cor_people p where p.user_id = p_user and p.project_id is not null and p.needs_accord
      union select t.project_id from master_project_team t where t.user_id = p_user and t.position_key in ('contractor_pm','consultant_pm','design_consultant_pm')
        and not exists (select 1 from cor_people q where q.user_id = p_user and q.project_id = t.project_id and q.needs_accord = false)) x
  where exists (select 1 from cor_accord_text s where s.active and s.owner <> p_user) and not exists (select 1 from profiles where id = p_user and is_admin)
    and not exists (select 1 from cor_accords a where a.party = p_user and a.status = 'accepted' and (a.project_id is null or a.project_id = x.project_id)) $f$;
create or replace function cor_closed() returns setof uuid language sql stable security definer set search_path to 'public' as $f$ select cor_closed_for(auth.uid()) $f$;
-- of those, the ones where letters are really his affair: he was given access, or a letter was put before him
create or replace function cor_closed_mine() returns setof uuid language sql stable security definer set search_path to 'public' as $f$
  select c from cor_closed() c where exists (select 1 from cor_people where user_id = auth.uid() and (project_id = c or project_id is null)) or exists (select 1 from cor_referrals r join cor_letters l on l.id = r.letter_id where r.to_user = auth.uid() and l.project_id = c) $f$;

do $$ declare d text; a text := 'auth.uid() is not null and '; begin
  d := pg_get_functiondef('public.cor_can(uuid,text)'::regprocedure);
  if position('cor_closed' in d) = 0 then
    if position(a in d) = 0 then raise exception 'cor_can is not the expected version'; end if;
    execute regexp_replace(d, 'auth\.uid\(\) is not null and ', a || '(p_project is null or p_project not in (select cor_closed())) and ');
  end if;
  d := pg_get_functiondef('public.cor_sees(uuid)'::regprocedure);
  if position('cor_closed' in d) = 0 then
    if position(a in d) = 0 then raise exception 'cor_sees is not the expected version'; end if;
    execute regexp_replace(d, 'auth\.uid\(\) is not null and ', a || 'not exists (select 1 from cor_letters shut where shut.id = p_id and shut.project_id in (select cor_closed())) and ');
  end if;
  d := pg_get_functiondef('public.cor_accord_guard()'::regprocedure);
  if position('new.single' in d) = 0 then
    if position('(new.id, new.sent_at,' in d) = 0 or position('(old.id, old.sent_at,' in d) = 0 then raise exception 'cor_accord_guard is not the expected version'; end if;
    execute replace(replace(d, '(new.id, new.sent_at,', '(new.id, new.single, new.sent_at,'), '(old.id, old.sent_at,', '(old.id, old.single, old.sent_at,');
  end if;
  d := pg_get_functiondef('public.cor_person_save(uuid,uuid,jsonb)'::regprocedure);
  if position('needs_accord' in d) = 0 then
    if position('sees_secret, sign_title) values' in d) = 0 or position('btrim(coalesce(p->>''sign_title'', '''')))' in d) = 0 or position('delete from cor_people' in d) = 0 then raise exception 'cor_person_save is not the expected version'; end if;
    d := replace(d, 'sees_secret, sign_title) values', 'sees_secret, needs_accord, sign_title) values');
    d := replace(d, 'btrim(coalesce(p->>''sign_title'', '''')))', '(p->>''needs_accord'')::boolean, btrim(coalesce(p->>''sign_title'', '''')))');
    -- who does not have to sign is decided by the administrator alone
    execute replace(d, 'delete from cor_people', 'if not is_admin_user() and (p->>''needs_accord'')::boolean is false then raise exception ''admin_only'' using errcode = ''42501''; end if;
  delete from cor_people');
  end if;
end $$;
drop policy if exists cor_letters_shut on cor_letters;
create policy cor_letters_shut on cor_letters as restrictive for select to authenticated using (project_id is null or project_id not in (select cor_closed()));
drop policy if exists cor_referrals_shut on cor_referrals;
create policy cor_referrals_shut on cor_referrals as restrictive for select to authenticated using ((select count(*) from cor_closed()) = 0 or cor_sees(letter_id));

-- ───────────── the standing text
create or replace function cor_accord_text_look() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return jsonb_build_object('text', (select to_jsonb(s) || jsonb_build_object('owner_name', (select full_name from profiles where id = s.owner)) from cor_accord_text s where s.id = 1),
    -- who has access to letters and has not signed yet
    'pending', coalesce((select jsonb_agg(jsonb_build_object('user', u.id, 'name', f.full_name, 'title', f.position_title, 'project_id', c, 'project', m.official_name) order by f.full_name) from (select distinct p.user_id id from cor_people p union select distinct r.to_user from cor_referrals r) u
      cross join lateral cor_closed_for(u.id) c join profiles f on f.id = u.id join master_projects m on m.id = c
      where exists (select 1 from cor_people q where q.user_id = u.id and (q.project_id = c or q.project_id is null)) or exists (select 1 from cor_referrals r join cor_letters l on l.id = r.letter_id where r.to_user = u.id and l.project_id = c)), '[]'));
end $f$;
create or replace function cor_accord_text_save(p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if length(btrim(coalesce(p->>'title', ''))) not between 3 and 200 or length(btrim(coalesce(p->>'body', ''))) not between 100 and 20000 or btrim(coalesce(p->>'org', '')) = '' then raise exception 'accord_incomplete'; end if;
  insert into cor_accord_text (id, active, title, body, owner, owner_title, org) values (1, coalesce((p->>'active')::boolean, false), btrim(p->>'title'), btrim(p->>'body'), auth.uid(), left(btrim(coalesce(p->>'owner_title', '')), 200), left(btrim(p->>'org'), 200))
    on conflict (id) do update set active = excluded.active, title = excluded.title, body = excluded.body, owner = excluded.owner, owner_title = excluded.owner_title, org = excluded.org, updated_at = now();
  -- a text that waits unsigned gives way to the new one
  update cor_accords a set status = 'withdrawn', ended_at = clock_timestamp(), ended_by = auth.uid(), end_reason = 'متن پایه تغییر کرد' from cor_accord_text s where a.single and a.status = 'waiting' and (a.body, a.title, a.sender, a.sender_org) is distinct from (s.body, s.title, s.owner, s.org);
  perform esg_log(null, null, 'cor_accord_text', jsonb_build_object('active', coalesce((p->>'active')::boolean, false), 'sha256', esg_sha256(btrim(p->>'body'))));
end $f$;

-- the person has entered: what he has to sign, for each closed project. «again»: he refused before and wants to look once more
create or replace function cor_accord_due(p_again boolean default false) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare s cor_accord_text; c uuid; a cor_accords; f profiles; o profiles; v_org text; v_out jsonb := '[]';
begin
  if auth.uid() is null then return v_out; end if;
  select * into s from cor_accord_text where id = 1 and active; if s.id is null then return v_out; end if;
  select * into f from profiles where id = auth.uid(); select * into o from profiles where id = s.owner;
  for c in select cor_closed_mine() loop
    select * into a from cor_accords where party = auth.uid() and project_id = c order by sent_at desc limit 1;
    if a.id is null or a.status in ('withdrawn','ended') or (a.status = 'refused' and p_again) then
      select coalesce(nullif((select g.name from master_project_team t join organizations g on g.id = t.organization_id where t.user_id = auth.uid() and t.project_id = c limit 1), ''), to_jsonb(f)->>'organization', '') into v_org;
      insert into cor_accords (code, project_id, single, title, body, sender, sender_name, sender_title, sender_org, sent_method, party, party_name, party_title, party_org)
        values ('AG-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)), c, true, s.title, s.body, s.owner, coalesce(o.full_name, ''), coalesce(nullif(s.owner_title, ''), to_jsonb(o)->>'position_title', ''), s.org, '',
          auth.uid(), coalesce(f.full_name, ''), coalesce((select nullif(t.position_title, '') from master_project_team t where t.user_id = auth.uid() and t.project_id = c limit 1), to_jsonb(f)->>'position_title', ''), v_org)
        on conflict do nothing returning * into a;
      if a.id is null then select * into a from cor_accords where party = auth.uid() and project_id = c and status = 'waiting';
      else perform cor_accord_log(a, 'offered'); end if;
    end if;
    v_out := v_out || jsonb_build_object('id', a.id, 'status', a.status, 'project_id', c, 'project', (select official_name from master_projects where id = c), 'answered_at', a.answered_at);
  end loop;
  return v_out;
end $f$;

-- the signed or refused agreement comes to its owner's inbox until he opens it
create or replace function cor_accord_open(p_id uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare a cor_accords;
begin
  select * into a from cor_accords where id = p_id for update;
  if a.id is null or auth.uid() is null or not (a.party = auth.uid() or cor_accord_keeps(a)) then raise exception 'not_found'; end if;
  if a.party = auth.uid() and a.opened_at is null then update cor_accords set opened_at = clock_timestamp() where id = p_id returning * into a; perform cor_accord_log(a, 'opened'); end if;
  if a.sender = auth.uid() and a.single and a.answered_at is not null and a.owner_seen_at is null then update cor_accords set owner_seen_at = clock_timestamp() where id = p_id returning * into a; end if;
  return to_jsonb(a) || jsonb_build_object('project', (select official_name from master_projects where id = a.project_id), 'mine', a.party = auth.uid(), 'keeps', cor_accord_keeps(a), 'print', cor_accord_print(a));
end $f$;
create or replace function cor_my_work() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  with shut as (select c from cor_closed() c), due as (select c from cor_closed_mine() c), extra as (
    select jsonb_build_object('kind', case when a.party = auth.uid() then 'accord' else 'accord_in' end, 'letter_id', a.id, 'due', null, 'since', coalesce(a.answered_at, a.sent_at), 'note', case a.status when 'refused' then 'نپذیرفت' when 'accepted' then 'پذیرفت و امضا کرد' else '' end,
        'by', case when a.party = auth.uid() then a.sender_name else a.party_name end, 'no', '', 'subject', a.title, 'urgent', false, 'secret', false, 'dir', 'in', 'project_id', a.project_id,
        'project', coalesce((select official_name from master_projects where id = a.project_id), 'همهٔ پروژه‌ها'), 'party', case when a.party = auth.uid() then a.sender_org else a.party_org end) j, coalesce(a.answered_at, a.sent_at) o
      from cor_accords a where (a.party = auth.uid() and a.status = 'waiting') or (a.sender = auth.uid() and a.single and a.status in ('accepted','refused') and a.owner_seen_at is null)
    -- he has access, but has not come in yet
    union all select jsonb_build_object('kind', 'accord', 'letter_id', d.c, 'due', null, 'since', now(), 'note', '', 'by', '', 'no', '', 'subject', s.title, 'urgent', false, 'secret', false, 'dir', 'in', 'project_id', d.c, 'project', (select official_name from master_projects where id = d.c), 'party', s.org), now()
      from due d, cor_accord_text s where not exists (select 1 from cor_accords a where a.party = auth.uid() and a.project_id = d.c and a.status in ('waiting','refused')))
  select w || jsonb_build_object('items', coalesce((select jsonb_agg(j order by o) from extra), '[]') || coalesce((select jsonb_agg(i order by n) from jsonb_array_elements(w->'items') with ordinality q(i, n) where (i->>'project_id') is null or (i->>'project_id')::uuid not in (select c from shut)), '[]'))
  from (select cor_work_letters() w) x where w is not null $f$;

create or replace function cor_accords_look(p_project uuid default null, p_all boolean default true) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'code', a.code, 'project_id', a.project_id, 'title', a.title, 'status', a.status, 'single', a.single, 'sender_name', a.sender_name, 'sender_org', a.sender_org, 'party', a.party, 'party_name', a.party_name, 'party_title', a.party_title, 'party_org', a.party_org,
      'sent_at', a.sent_at, 'opened_at', a.opened_at, 'answered_at', a.answered_at, 'ended_at', a.ended_at, 'mine', a.party = auth.uid(), 'keeps', cor_accord_keeps(a)) order by (a.status = 'waiting') desc, coalesce(a.answered_at, a.sent_at) desc)
    from cor_accords a where auth.uid() is not null and (a.party = auth.uid() or cor_accord_keeps(a)) and not (a.single and a.status = 'withdrawn') and (p_all or a.project_id is null or a.project_id is not distinct from p_project)), '[]') $f$;
-- the addressees of a letter to whom the letters of its project are still closed: they have been told, but cannot read it
create or replace function cor_letter_shut(p_letter uuid) returns text[] language sql stable security definer set search_path to 'public' as $f$
  select case when cor_sees(p_letter) then coalesce((select array_agg(distinct f.full_name) from cor_referrals r join cor_letters l on l.id = r.letter_id join profiles f on f.id = r.to_user where l.id = p_letter and l.project_id in (select cor_closed_for(r.to_user))), '{}') end $f$;

revoke all on function cor_closed_for(uuid), cor_closed_mine(), cor_closed(), cor_accord_text_look(), cor_accord_text_save(jsonb), cor_accord_due(boolean), cor_letter_shut(uuid) from public, anon, authenticated;
grant execute on function cor_closed(), cor_accord_text_look(), cor_accord_text_save(jsonb), cor_accord_due(boolean), cor_letter_shut(uuid) to authenticated;
notify pgrst, 'reload schema';
