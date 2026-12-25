-- Limits of the AI models (security/012) on an EMPTY local database. createdb t && psql -d t -v ON_ERROR_STOP=1 -f supabase/tests/ai_limits_flow.sql
\ir ../esign/tests/stubs.sql
create table if not exists master_project_team (project_id uuid, user_id uuid, position_key text);
\ir ../security/011_ai_choice.sql
\ir ../security/012_ai_limits.sql
\ir ../security/012_ai_limits.sql
do $t$ declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); j jsonb; begin
  insert into profiles (id, full_name, is_admin) values (a, 'A', true), (b, 'B', false);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', b)::text, false); begin perform ai_limits_look(); raise exception 'open'; exception when insufficient_privilege then null; end; begin perform ai_limits_save(1, 1); raise exception 'open'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', a)::text, false); perform ai_limits_save(2, 10000); perform ai_person_limit_save(a, 3);
  if ai_take(b) is not null or ai_take(b) is not null or ai_take(b) <> 'limit_person' or (select calls from ai_people where user_id = b) <> 2 then raise exception 'person'; end if;
  perform ai_take(a); perform ai_take(a); if ai_take(a) is not null or ai_take(a) <> 'limit_person' then raise exception 'own number'; end if; if ai_take(null) is not null then raise exception 'system'; end if;
  -- 2000 in and 1000 out of 2.5 Flash: 9920 rials, whatever way the name is written; an unknown model costs nothing
  perform ai_spend(b, 'google/gemini-2.5-flash', 2000, 1000); perform ai_spend(b, 'unknown', 9, 9); if (select rial from ai_people where user_id = b) <> 9920 then raise exception 'money'; end if;
  perform ai_spend(a, 'Gemini-2.0-Flash', 1000, 0); if ai_take(null) <> 'limit_total' then raise exception 'total'; end if;
  j := ai_limits_look(); if j->>'spent_rial' <> '10261' or jsonb_array_length(j->'people') <> 3 or jsonb_array_length(j->'prices') <> 3 or j->'people'->0->>'name' <> 'B' then raise exception 'look %', j; end if;
  update ai_people set day = day - 30; if ai_take(b) is not null then raise exception 'old money'; end if; perform ai_person_limit_save(b, 0); if ai_take(b) <> 'limit_person' then raise exception 'closed'; end if;
  perform ai_price_save('Gemini 2.5 Flash', 1000, 9000); if (select count(*) from ai_prices) <> 3 then raise exception 'price'; end if; raise notice 'limits ok'; end $t$;
\ir ../security/013_ai_prices.sql
\ir ../security/013_ai_prices.sql
do $t$ begin perform ai_spend(null, 'Gemini-2.5-Flash-lite', 1000, 1000); if (select string_agg(model, ',' order by model) from ai_prices) <> 'gemini25flashlite,gemini25pro' or (select rial from ai_people where user_id = '00000000-0000-0000-0000-000000000000' and day = ai_today()) <> 1706 then raise exception 'prices'; end if;
  perform ai_price_remove('gemini25pro'); perform set_config('request.jwt.claims', '{}', false); begin perform ai_price_remove('gemini25flashlite'); raise exception 'open'; exception when insufficient_privilege then null; end; raise notice 'prices ok'; end $t$;
\ir ../security/014_ai_access.sql
\ir ../security/014_ai_access.sql
do $t$ declare a uuid := (select id from profiles where is_admin); b uuid := (select id from profiles where not is_admin); j jsonb; begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', b)::text, false); begin perform ai_access_look(); raise exception 'open'; exception when insufficient_privilege then null; end; begin perform ai_access_people(array[b], true); raise exception 'open'; exception when insufficient_privilege then null; end; begin perform ai_access_part('letters', false); raise exception 'open'; exception when insufficient_privilege then null; end;
  if not ai_may('letters', b) then raise exception 'open to all at first'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', a)::text, false); perform ai_choice_set('letters', 'light'); perform ai_access_part('letters', true);
  if ai_may('letters', b) or not ai_may('letters', a) or not ai_may('letters', null) or not ai_may('review', b) or ai_choices()->>'letters' <> 'light' then raise exception 'only the list'; end if;
  insert into master_project_team values (gen_random_uuid(), b, 'project_manager'); perform ai_access_people(array[b, gen_random_uuid()], true); if not ai_may('letters', b) then raise exception 'listed'; end if;
  perform ai_spend(b, 'gemini-2.5-flash-lite', 1000, 1000, 'letters'); perform ai_spend(b, 'unknown', 5, 5, 'letters');
  j := ai_access_look(); if j->'parts' <> '["letters"]' or j->'listed' <> jsonb_build_array(b) or not exists (select 1 from jsonb_array_elements(j->'everyone') e where e->>'id' = b::text and (e->>'pm')::boolean) or (j->'spent'->0->>'calls')::int <> 2 or (j->'spent'->0->>'tokens')::int <> 2010 then raise exception 'look %', j; end if;
  perform ai_access_people(array[b], false); if ai_may('letters', b) then raise exception 'taken off'; end if; raise notice 'access ok'; end $t$;
\ir ../security/015_ai_voice.sql
\ir ../security/015_ai_voice.sql
do $t$ declare b uuid := (select id from profiles where not is_admin); begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', (select id from profiles where is_admin))::text, false); perform ai_limits_save(2, 100000000); perform ai_person_limit_save(b, null);
  if ai_take_voice(b) is not null or ai_take_voice(null) is not null then raise exception 'voice open'; end if;
  for i in 1..40 loop perform ai_spend(b, 'unknown', 1, 1, 'voice'); end loop; if ai_take_voice(b) <> 'limit_person' or ai_take_voice(null) is not null then raise exception 'voice limit'; end if;
  perform ai_person_limit_save(b, 0); if ai_take_voice(b) <> 'limit_person' then raise exception 'voice closed'; end if; perform ai_limits_save(2, 1); if ai_take_voice(null) <> 'limit_total' then raise exception 'voice money'; end if; raise notice 'voice ok'; end $t$;
\ir ../security/rollback/015_ai_voice.sql
\ir ../security/rollback/014_ai_access.sql
do $t$ begin perform ai_spend(null, 'gemini25flashlite', 1, 1); raise notice 'access undone'; end $t$;
\ir ../security/rollback/013_ai_prices.sql
\ir ../security/rollback/012_ai_limits.sql
