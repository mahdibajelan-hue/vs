-- The agreement as a gate (correspondence/013) on an EMPTY local database. createdb t && psql -d t -v ON_ERROR_STOP=1 -f supabase/tests/accord_gate_flow.sql
\ir ../esign/tests/stubs.sql
create schema if not exists storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint); create table storage.objects (bucket_id text, name text); alter table storage.objects enable row level security;
create table master_projects (id uuid primary key, official_name text); create table user_signatures (user_id uuid, image text); create table organizations (id uuid primary key, name text);
create table master_project_team (project_id uuid, user_id uuid, position_key text, position_title text, organization_id uuid);
create function rasta_project_scope_ok(u uuid, p uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from master_project_team where user_id = u and project_id = p) $$;
create table if not exists ofc_bale_links (user_id uuid, chat_id bigint); create table if not exists ofc_outbox (id bigserial, dedupe_key text unique, chat_id bigint, kind text, payload jsonb, status text default 'queued', sent_at timestamptz);
\ir ../esign/001_trust_center.sql
\ir ../correspondence/001_core.sql
\ir ../correspondence/006_reading.sql
\ir ../correspondence/009_receipts.sql
\ir ../correspondence/011_accords.sql
\ir ../correspondence/012_letter_look.sql
\ir ../correspondence/013_accord_gate.sql
\ir ../correspondence/013_accord_gate.sql
grant usage on schema auth to authenticated;
create function be(u uuid) returns void language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('sub', u, 'session_id', 's-' || u)::text, false), set_config('request.headers', '{"x-forwarded-for":"5.6.7.8","user-agent":"T"}', false) $$;
create function fails(q text, want text) returns void language plpgsql as $$ begin execute q; raise exception 'passed: %', q; exception when others then if position(want in sqlerrm) = 0 then raise exception 'wanted %, got %', want, sqlerrm; end if; end $$;
do $t$
declare p uuid := gen_random_uuid(); q uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); pm uuid := gen_random_uuid(); eng uuid := gen_random_uuid(); own uuid := gen_random_uuid(); g uuid := gen_random_uuid(); l uuid; l2 uuid; a uuid; j jsonb; n int; body jsonb;
begin
  insert into profiles (id, full_name, position_title, is_admin) values (boss, 'مجری', 'مجری طرح', true), (pm, 'مدیر پیمانکار', '', false), (eng, 'کارشناس', '', false), (own, 'مدیر پروژه', '', false);
  insert into organizations values (g, 'شرکت پ'); insert into master_projects values (p, 'P'), (q, 'Q');
  insert into master_project_team values (p, pm, 'contractor_pm', 'مدیر پروژهٔ پیمانکار', g), (q, pm, 'other', '', null), (p, eng, 'contractor_rep', '', null), (p, own, 'project_manager', '', null), (q, eng, 'other', '', null);
  perform be(boss); insert into cor_people (project_id, user_id, can_sign) values (null, boss, true);
  perform cor_person_save(p, pm, '{"can_write":true,"can_sign":true}'); perform cor_person_save(q, pm, '{"can_write":true}'); perform cor_person_save(p, own, '{"can_manage":true}'); perform cor_person_save(p, eng, '{"can_write":true}');
  for n in 1..2 loop l := cor_save(null, jsonb_build_object('project_id', case n when 1 then q else p end, 'dir', 'out', 'subject', 'S' || n, 'body', 'B', 'to_name', 'PM', 'signer_id', boss, 'to_users', jsonb_build_array(pm))); perform cor_sign_begin(l); perform cor_sign_finish(l, case n when 1 then q else p end || '/' || boss || '/' || n || '.pdf', repeat('a', 64), '{}'); if n = 1 then l2 := l; end if; end loop;
  -- switched off: nobody is closed
  perform be(pm); if not cor_can(p, 'sign') or cor_accord_due() <> '[]' then raise exception 'off'; end if; perform fails('select cor_accord_text_save(''{}'')', 'not_allowed'); perform fails('select cor_accord_text_look()', 'not_allowed');
  perform be(boss); body := jsonb_build_object('active', true, 'title', 'توافق‌نامه', 'body', repeat('متن توافق ', 20), 'org', 'کارفرما'); perform fails(format('select cor_accord_text_save(%L)', body || '{"body":"x"}'), 'accord_incomplete'); perform cor_accord_text_save(body);
  j := cor_accord_text_look()->'pending'; if jsonb_array_length(j) <> 1 or j->0->>'name' <> 'مدیر پیمانکار' or j->0->>'project' <> 'P' then raise exception 'pending %', j; end if;
  if cor_letter_shut(l) <> array['مدیر پیمانکار'] or cor_letter_shut(l2) <> '{}' then raise exception 'shut names'; end if;
  -- the contractor's project manager: this project is closed by every way, the other one is not; his colleague and our own manager are not touched
  perform be(pm); set local role authenticated;
  if cor_can(p, 'view') or cor_can(p, 'sign') or not cor_can(q, 'view') or not cor_member() then raise exception 'can'; end if;
  select count(*) into n from cor_letters; if n <> 1 then raise exception 'list %', n; end if; select count(*) into n from cor_referrals; if n <> 1 then raise exception 'referrals %', n; end if; select count(*) into n from cor_receipts where letter_id = l; if n <> 0 then raise exception 'receipts'; end if;
  perform fails(format('select cor_open(%L)', l), 'not_found'); perform cor_open(l2); perform fails(format('select cor_ack(%L)', l), 'not_found'); if cor_file_ok(p || '/' || boss || '/2.pdf', 'cor-docs') then raise exception 'file'; end if;
  perform fails(format('select cor_save(null, %L)', jsonb_build_object('project_id', p, 'dir', 'out')), 'not_allowed');
  j := cor_my_work()->'items'; if j->0->>'kind' <> 'accord' or j->0->>'letter_id' <> p::text or exists (select 1 from jsonb_array_elements(j) i where i->>'letter_id' = l::text) then raise exception 'work %', j; end if;
  -- he enters: the text is before him, once; signed with his own code it opens the letters
  j := cor_accord_due(); if jsonb_array_length(j) <> 1 or j->0->>'status' <> 'waiting' or cor_accord_due() <> j then raise exception 'due %', j; end if; a := (j->0->>'id')::uuid; j := cor_accord_open(a); if j->>'party_org' <> 'شرکت پ' or j->>'party_title' <> 'مدیر پروژهٔ پیمانکار' or not (j->>'single')::boolean then raise exception 'row %', j; end if;
  perform fails(format('select cor_accord_answer(%L, true)', a), 'step_up_required'); reset role; insert into sec_verified values (pm, 's-' || pm, 'sign', 'totp', now()); insert into ofc_bale_links values (boss, 5);
  -- refused: still closed, not asked again by itself; he may look again
  perform cor_accord_answer(a, false, 'نه'); if cor_can(p, 'view') or cor_accord_due()->0->>'status' <> 'refused' then raise exception 'refused'; end if; j := cor_accord_due(true); if j->0->>'status' <> 'waiting' then raise exception 'again'; end if; a := (j->0->>'id')::uuid; perform cor_accord_open(a); perform cor_accord_answer(a, true);
  set local role authenticated; if not cor_can(p, 'sign') or cor_accord_due() <> '[]' or cor_open(l)->>'body' <> 'B' then raise exception 'opened'; end if; select count(*) into n from cor_letters; if n <> 2 then raise exception 'list after %', n; end if; reset role;
  -- it comes to the owner: his inbox until he opens it, and a word in Bale; the record is sound
  perform be(boss); if (select count(*) from jsonb_array_elements(cor_my_work()->'items') i where i->>'kind' = 'accord_in') <> 2 or (select count(*) from ofc_outbox where kind = 'cor_accord' and chat_id = 5) <> 2 then raise exception 'to the owner'; end if;
  perform cor_accord_open(a); if (select count(*) from jsonb_array_elements(cor_my_work()->'items') i where i->>'kind' = 'accord_in') <> 1 then raise exception 'seen'; end if;
  j := cor_accord_facts(a); if (select string_agg(e->>'kind', ',') from jsonb_array_elements(j->'events') e) <> 'offered,opened,accepted' or exists (select 1 from jsonb_array_elements(j->'events') e where (e->>'intact')::boolean is not true) then raise exception 'facts %', j; end if; perform fails(format('update cor_accords set single = false where id = %L', a), 'قابل تغییر');
  -- a new text does not touch what was signed; ending it closes the letters again, and the new text is asked
  perform cor_accord_text_save(body || jsonb_build_object('body', repeat('متن تازه ', 20))); perform be(pm); if cor_closed_for(pm) is not null then raise exception 'signed stays'; end if; perform be(boss); perform cor_accord_end(a, 'متن تازه'); perform be(pm); if cor_can(p, 'view') then raise exception 'ended'; end if; j := cor_accord_due(); if cor_accord_open((j->0->>'id')::uuid)->>'body' not like 'متن تازه%' then raise exception 'new text'; end if;
  -- by name: somebody else has to sign too, somebody does not
  perform be(boss); perform cor_person_save(p, eng, '{"can_write":true,"needs_accord":true}'); perform cor_person_save(p, pm, '{"can_write":true,"needs_accord":false}'); if (select count(*) from cor_closed_for(eng)) <> 1 or (select count(*) from cor_closed_for(pm)) <> 0 or (select count(*) from cor_closed_for(own)) <> 0 or (select count(*) from cor_closed_for(boss)) <> 0 then raise exception 'by name'; end if;
  perform be(own); perform fails(format('select cor_person_save(%L, %L, %L)', p, eng, '{"can_write":true,"needs_accord":false}'), 'admin_only');
  raise notice 'gate ok';
end $t$;
\ir ../correspondence/rollback/013_accord_gate.sql
do $$ begin if pg_get_functiondef('public.cor_can(uuid,text)'::regprocedure) ~ 'closed' or pg_get_functiondef('public.cor_sees(uuid)'::regprocedure) ~ 'closed' or pg_get_functiondef('public.cor_person_save(uuid,uuid,jsonb)'::regprocedure) ~ 'accord' then raise exception 'not undone'; end if; raise notice 'undone'; end $$;
