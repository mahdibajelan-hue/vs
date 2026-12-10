-- 015 — a supervisor sees their own attendance, facilities and the food menu; meal ratings are asked for and explained.
--
-- 1. Reading for a supervisor's own account (on top of sv_can_read, which stays with those who run the project):
--      sv_people        their own row
--      sv_attendance    their own days
--      sv_vehicles      the car that serves them, and its days (sv_vehicle_days)
--      sv_settings, sv_menu, sv_month_signoffs   of the projects they belong to (rules, menu, closed months)
--    Writing is unchanged: only the head of supervision / managers record or correct attendance.
-- 2. Meal ratings: a meal is rated only by someone who was at the site that day (not on mission, rest, leave, sick or
--    absent); a low score may carry a short note (what was wrong), which the head of supervision reads on the menu page.
-- 3. The bell asks each linked supervisor, after each meal, «غذای امروز چطور بود؟» until they have rated it.
-- Idempotent. Rollback: rollback/015_member_own_view.sql

-- ── 1. own rows
create or replace function sv_my_people() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from sv_people where user_id = auth.uid();
$$;
create or replace function sv_my_projects() returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct master_project_id from sv_people where user_id = auth.uid() and active;
$$;
create or replace function sv_my_vehicles() returns setof uuid
language sql stable security definer set search_path = public as $$
  select v.id from sv_vehicles v where v.person_id in (select id from sv_people where user_id = auth.uid());
$$;
revoke all on function sv_my_people(), sv_my_projects(), sv_my_vehicles() from public, anon;
grant execute on function sv_my_people(), sv_my_projects(), sv_my_vehicles() to authenticated;

drop policy if exists sv_people_own on sv_people;
create policy sv_people_own on sv_people for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists sv_attendance_own on sv_attendance;
create policy sv_attendance_own on sv_attendance for select to authenticated using (person_id in (select sv_my_people()));
drop policy if exists sv_vehicles_own on sv_vehicles;
create policy sv_vehicles_own on sv_vehicles for select to authenticated using (id in (select sv_my_vehicles()));
drop policy if exists sv_vehicle_days_own on sv_vehicle_days;
create policy sv_vehicle_days_own on sv_vehicle_days for select to authenticated using (vehicle_id in (select sv_my_vehicles()));
drop policy if exists sv_settings_own on sv_settings;
create policy sv_settings_own on sv_settings for select to authenticated using (master_project_id in (select sv_my_projects()));
drop policy if exists sv_menu_own on sv_menu;
create policy sv_menu_own on sv_menu for select to authenticated using (master_project_id in (select sv_my_projects()));
drop policy if exists sv_month_signoffs_own on sv_month_signoffs;
create policy sv_month_signoffs_own on sv_month_signoffs for select to authenticated using (master_project_id in (select sv_my_projects()));

-- ── 2. rating a meal: only on a day at the site; a note may go with it
create or replace function sv_rate_meal(p_menu uuid, p_score int, p_comment text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); m sv_menu%rowtype; v_person uuid; v_today date := (now() at time zone 'Asia/Tehran')::date; v_status text;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_score not between 1 and 5 then raise exception 'bad_score'; end if;
  select * into m from sv_menu where id = p_menu;
  if not found then raise exception 'no_menu'; end if;
  select id into v_person from sv_people where master_project_id = m.master_project_id and user_id = v_uid and active;
  if v_person is null then raise exception 'not_linked' using errcode = '42501'; end if;
  -- a meal is rated on its day or within the next two days, never in advance
  if m.day > v_today or m.day < v_today - 2 then raise exception 'out_of_window'; end if;
  -- only someone who was at the site that day
  select status into v_status from sv_attendance where person_id = v_person and day = m.day;
  if v_status in ('mission', 'rest', 'leave', 'sick', 'absent') then raise exception 'not_on_site'; end if;
  -- the dish is kept with the rating: if the menu cell is changed later, the old ratings do not count for the new dish
  insert into sv_meal_ratings (menu_id, master_project_id, person_id, user_id, score, comment, dish)
  values (m.id, m.master_project_id, v_person, v_uid, p_score, left(btrim(coalesce(p_comment, '')), 200), m.main)
  on conflict (menu_id, user_id) do update set score = excluded.score, comment = excluded.comment, dish = excluded.dish, at = now();
  return (select jsonb_build_object('avg', round(avg(score)::numeric, 2), 'n', count(*)) from sv_meal_ratings where menu_id = m.id and dish = m.main);
end $$;
grant execute on function sv_rate_meal(uuid, int, text) to authenticated;

-- ── 3. the bell asks for today's meals once they have been served
do $$
declare d text; tail text := E'  end loop;\n  return v;\nend $function$';
begin
  select pg_get_functiondef('my_supervision_notifications()'::regprocedure) into d;
  if position('sv-rate-' in d) = 0 and position(tail in d) > 0 then
    d := replace(d, tail, E'  end loop;\n'
      || E'  -- a linked supervisor: today''s meals already served and not yet rated (not on days away from the site)\n'
      || E'  for r in\n'
      || E'    select p.id person, coalesce(nullif(mp.short_name, ''''), mp.official_name) pname,\n'
      || E'           string_agg(case m.meal when ''breakfast'' then ''صبحانه'' when ''lunch'' then ''ناهار'' else ''شام'' end || '' «'' || m.main || ''»'', ''، '' order by array_position(array[''breakfast'',''lunch'',''dinner''], m.meal)) meals\n'
      || E'      from sv_people p\n'
      || E'      join sv_menu m on m.master_project_id = p.master_project_id and m.day = (now() at time zone ''Asia/Tehran'')::date and m.main <> ''''\n'
      || E'      join master_projects mp on mp.id = p.master_project_id\n'
      || E'     where p.user_id = u and p.active\n'
      || E'       and (now() at time zone ''Asia/Tehran'')::time >= case m.meal when ''breakfast'' then time ''09:00'' when ''lunch'' then time ''13:30'' else time ''20:30'' end\n'
      || E'       and not exists (select 1 from sv_meal_ratings x where x.menu_id = m.id and x.user_id = u)\n'
      || E'       and not exists (select 1 from sv_attendance a where a.person_id = p.id and a.day = m.day and a.status in (''mission'', ''rest'', ''leave'', ''sick'', ''absent''))\n'
      || E'     group by 1, 2\n'
      || E'  loop\n'
      || E'    v := v || jsonb_build_object(''id'', ''sv-rate-'' || r.person || ''-'' || (now() at time zone ''Asia/Tehran'')::date, ''source'', ''supervision'', ''module'', ''supervision'', ''severity'', ''info'',\n'
      || E'      ''title'', ''غذای امروز چطور بود؟'', ''body'', r.pname || '': '' || r.meals || '' — در «ورود و خروج من» با یک شکلک نظر بدهید.'', ''at'', now());\n'
      || E'  end loop;\n  return v;\nend $function$');
    execute d;
  end if;
end $$;
