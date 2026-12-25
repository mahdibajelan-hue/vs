-- The agreement of electronic delivery (correspondence/011) on an EMPTY local database: stand-ins, the files, the checks, the rollback. Never on the real database.
--   createdb ac_test && psql -d ac_test -v ON_ERROR_STOP=1 -f supabase/tests/accords_flow.sql
\ir ../esign/tests/stubs.sql
create schema if not exists storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint); create table storage.objects (bucket_id text, name text); alter table storage.objects enable row level security;
create table master_projects (id uuid primary key, official_name text); create table t_scope (user_id uuid, project_id uuid); create table user_signatures (user_id uuid, image text);
create function rasta_project_scope_ok(u uuid, p uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from t_scope where user_id = u and project_id = p) $$;
create table if not exists ofc_bale_links (user_id uuid, chat_id bigint); create table if not exists ofc_outbox (id bigserial, dedupe_key text unique, chat_id bigint, kind text, payload jsonb, status text default 'queued', sent_at timestamptz);
\ir ../esign/001_trust_center.sql
\ir ../correspondence/001_core.sql
\ir ../correspondence/006_reading.sql
\ir ../correspondence/009_receipts.sql
\ir ../correspondence/011_accords.sql
\ir ../correspondence/011_accords.sql
grant usage on schema auth to authenticated;
create function be(u uuid) returns void language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('sub', u, 'session_id', 's-' || u)::text, false), set_config('request.headers', '{"x-forwarded-for":"5.6.7.8","user-agent":"T"}', false) $$;
create function fails(q text, want text) returns void language plpgsql as $$ begin execute q; raise exception 'passed: %', q; exception when others then if position(want in sqlerrm) = 0 then raise exception 'wanted %, got %', want, sqlerrm; end if; end $$;
do $t$
declare p uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); pm uuid := gen_random_uuid(); other uuid := gen_random_uuid(); x uuid := gen_random_uuid(); a uuid; l uuid; j jsonb; b text := repeat('متن توافق ', 20); body jsonb;
begin
  insert into profiles (id, full_name, position_title, organization) values (boss, 'مجری', 'مجری طرح', 'ما'), (pm, 'مدیر پروژه', 'PM', 'پیمانکار'), (other, 'همکار', '', ''), (x, 'بیگانه', '', '');
  insert into master_projects values (p, 'P'); insert into t_scope values (pm, p), (other, p); insert into cor_people (project_id, user_id, can_sign) values (p, boss, true); insert into ofc_bale_links values (pm, 77), (boss, 78); insert into user_signatures values (boss, 'data:b'), (pm, 'data:p');
  body := jsonb_build_object('title', 'توافق‌نامه', 'body', b, 'sender_org', 'ما');
  perform be(pm); perform fails(format('select cor_accord_send(%L, array[%L]::uuid[], %L)', p, other, body), 'not_allowed');
  perform be(boss); perform fails(format('select cor_accord_send(%L, array[%L]::uuid[], %L)', p, pm, body), 'step_up_required'); insert into sec_verified values (boss, 's-' || boss, 'sign', 'totp', now());
  perform fails(format('select cor_accord_send(%L, array[%L]::uuid[], %L)', p, x, body), 'person_not_in_project'); perform fails(format('select cor_accord_send(null, array[%L]::uuid[], %L)', pm, body), 'not_allowed'); perform fails(format('select cor_accord_send(%L, array[%L]::uuid[], %L)', p, pm, body || '{"body":"x"}'), 'accord_incomplete');
  if cor_accord_send(p, array[pm, other], body) <> 2 then raise exception 'sent'; end if; perform fails(format('select cor_accord_send(%L, array[%L]::uuid[], %L)', p, pm, body), 'accord_exists');
  select id into a from cor_accords where party = pm; if (select party_org || sender_sign || sent_method from cor_accords where id = a) <> 'پیمانکارdata:btotp' or (select count(*) from ofc_outbox where kind = 'cor_accord') <> 1 then raise exception 'row'; end if;
  -- a letter before the agreement rests on nothing
  l := cor_save(null, jsonb_build_object('project_id', p, 'dir', 'out', 'subject', 'S', 'body', 'B', 'to_name', 'PM', 'signer_id', boss, 'to_users', jsonb_build_array(pm), 'reply_by', cor_today() + 5)); perform cor_sign_begin(l); perform cor_sign_finish(l, p || '/' || boss || '/1.pdf', repeat('a', 64), '{}');
  -- the party: the module opens to him, he reads, then answers with his own code
  perform be(pm); set local role authenticated;
  perform fails('select * from cor_accords', 'permission denied'); if not cor_member() or cor_my_work()->'items'->0->>'kind' <> 'accord' or jsonb_array_length(cor_my_work()->'items') <> 2 then raise exception 'work %', cor_my_work(); end if;
  perform fails(format('select cor_accord_answer(%L, true)', a), 'accord_unread'); j := cor_accord_open(a); if j->>'body' <> btrim(b) or not (j->>'mine')::boolean then raise exception 'open'; end if; perform cor_accord_open(a);
  perform fails(format('select cor_accord_answer(%L, true)', a), 'step_up_required'); perform fails(format('select cor_accord_answer(%L, false)', a), 'reason_required'); perform fails(format('select cor_accord_end(%L, ''r'')', a), 'not_found');
  reset role; perform set_config('esg.rpc', 'on', true); insert into esg_enrollment (user_id, status, commitment_version) values (pm, 'suspended', 1); insert into sec_verified values (pm, 's-' || pm, 'sign', 'totp', now()); perform fails(format('select cor_accord_answer(%L, true)', a), 'sign_suspended'); update esg_enrollment set status = 'active' where user_id = pm;
  perform cor_accord_answer(a, true); perform fails(format('select cor_accord_answer(%L, false, ''n'')', a), 'accord_answered'); if (select status || party_sign || answer_method from cor_accords where id = a) <> 'accepteddata:ptotp' then raise exception 'accepted'; end if;
  if jsonb_array_length(cor_accords_look()) <> 1 then raise exception 'list of a party'; end if; if cor_letter_accords(l) <> '[]' then raise exception 'too early'; end if;
  -- outsiders, and the other addressee, see nothing of it
  perform be(x); perform fails(format('select cor_accord_open(%L)', a), 'not_found'); perform fails(format('select cor_accord_facts(%L)', a), 'not_found'); if cor_accords_look() <> '[]' or cor_member() then raise exception 'outsider'; end if; perform be(other); perform fails(format('select cor_accord_open(%L)', a), 'not_found');
  -- the record, and nothing of it can be rewritten
  perform be(boss); j := cor_accord_facts(a); if (select string_agg(e->>'kind', ',') from jsonb_array_elements(j->'events') e) <> 'sent,opened,accepted' or exists (select 1 from jsonb_array_elements(j->'events') e where (e->>'intact')::boolean is not true) then raise exception 'facts %', j; end if;
  if jsonb_array_length(cor_accords_look(p, false)) <> 2 then raise exception 'list'; end if;
  perform fails(format('update cor_accords set body = ''z'' where id = %L', a), 'قابل تغییر'); perform fails(format('update cor_accords set status = ''waiting'' where id = %L', a), 'قابل تغییر'); perform fails(format('update cor_accords set answered_at = now() + interval ''1 day'' where id = %L', a), 'قابل تغییر'); perform fails('delete from cor_accords', 'قابل حذف'); perform fails('truncate cor_accords', 'قابل');
  -- a letter after it rests on it, and its answer stands in the chain
  l := cor_save(null, jsonb_build_object('project_id', p, 'dir', 'out', 'subject', 'S2', 'body', 'B', 'to_name', 'PM', 'signer_id', boss, 'to_users', jsonb_build_array(pm), 'reply_by', cor_today() + 5));
  perform cor_sign_begin(l); perform cor_sign_finish(l, p || '/' || boss || '/2.pdf', repeat('a', 64), '{}'); j := cor_letter_accords(l); if jsonb_array_length(j) <> 1 or j->0->>'code' <> (select code from cor_accords where id = a) then raise exception 'rests on %', j; end if;
  perform be(pm); perform cor_open(l); perform cor_refer_step((select id from cor_referrals where letter_id = l), 'done', 'پاسخ من'); if (select detail->>'text' from cor_receipts where letter_id = l and kind = 'answer') is distinct from 'پاسخ من' then raise exception 'answer'; end if;
  -- withdrawn, ended, refused; the old letter still rests on the old agreement
  perform be(boss); perform fails(format('select cor_accord_end(%L, '' '')', a), 'reason_required'); perform cor_accord_end((select id from cor_accords where party = other), 'r'); if (select status from cor_accords where party = other) <> 'withdrawn' then raise exception 'withdrawn'; end if;
  perform be(pm); perform cor_accord_end(a, 'پایان'); perform fails(format('select cor_accord_end(%L, ''r'')', a), 'accord_answered'); if jsonb_array_length(cor_letter_accords(l)) <> 1 then raise exception 'after the end'; end if;
  perform be(boss); perform cor_accord_send(p, array[pm], body || '{"party_org":"O2"}'); select id into a from cor_accords where party = pm and status = 'waiting'; perform be(pm); perform cor_accord_open(a); perform cor_accord_answer(a, false, 'نه'); if (select party_org || status || note || coalesce(party_sign, '-') from cor_accords where id = a) <> 'O2refusedنه-' then raise exception 'refused'; end if;
  update profiles set is_admin = true where id = boss; perform be(boss); if (esg_chain_check(0)->>'ok') is distinct from 'true' then raise exception 'chain'; end if;
  raise notice 'accords ok';
end $t$;
-- the look of one letter, and the slogans (correspondence/012)
\ir ../correspondence/012_letter_look.sql
\ir ../correspondence/012_letter_look.sql
do $t$ declare p uuid := (select id from master_projects); boss uuid := (select user_id from cor_people); pm uuid := (select id from profiles where position_title = 'PM'); l uuid; j jsonb; begin
  perform be(boss); j := jsonb_build_object('project_id', p, 'dir', 'out', 'subject', 'S', 'body', 'B', 'to_name', 'PM', 'signer_id', boss, 'to_users', jsonb_build_array(pm), 'look', '{"fontSize":12.5,"top":""}'::jsonb); l := cor_save(null, j);
  if cor_open(l)->'look' <> '{"fontSize":12.5,"top":""}' or jsonb_array_length(cor_open(l)->'to_users') <> 1 then raise exception 'look %', cor_open(l); end if; perform cor_save(l, j - 'look'); if cor_open(l)->'look'->>'fontSize' <> '12.5' then raise exception 'look kept'; end if;
  perform cor_slogan_save(null, 'هفتهٔ نمونه', cor_today(), cor_today() + 6); perform fails('select cor_slogan_save(null, ''x'', current_date, current_date)', 'slogan_invalid'); perform be(pm); perform fails('select cor_slogan_save(null, ''هفته'', current_date, current_date)', 'not_allowed');
  set local role authenticated; if (select count(*) from cor_slogans) <> 1 then raise exception 'read'; end if; perform fails('delete from cor_slogans', 'permission denied'); perform fails(format('select look from cor_letters where id = %L', l), 'permission denied'); raise notice 'look ok'; end $t$;
\ir ../correspondence/rollback/012_letter_look.sql
do $$ begin if pg_get_functiondef('public.cor_save(uuid,jsonb)'::regprocedure) ~ 'look' or pg_get_functiondef('public.cor_open(uuid)'::regprocedure) ~ 'look' then raise exception 'look not undone'; end if; end $$;
\ir ../correspondence/rollback/011_accords.sql
do $$ begin if pg_get_functiondef('public.cor_my_work()'::regprocedure) ~ 'accord' or to_regclass('cor_accords') is not null then raise exception 'not undone'; end if; raise notice 'undone'; end $$;
