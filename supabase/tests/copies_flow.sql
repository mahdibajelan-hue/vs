-- Copies of a letter (correspondence/015) on an EMPTY local database. createdb t && psql -d t -v ON_ERROR_STOP=1 -f supabase/tests/copies_flow.sql
\ir ../esign/tests/stubs.sql
create schema if not exists storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint); create table storage.objects (bucket_id text, name text); alter table storage.objects enable row level security;
create table master_projects (id uuid primary key, official_name text); create table user_signatures (user_id uuid, image text); create table organizations (id uuid primary key, name text);
create table master_project_team (project_id uuid, user_id uuid, position_key text, position_title text, organization_id uuid);
create function rasta_project_scope_ok(u uuid, p uuid) returns boolean language sql stable security definer as $$ select false $$;
create table if not exists ofc_bale_links (user_id uuid, chat_id bigint); create table if not exists ofc_outbox (id bigserial, dedupe_key text unique, chat_id bigint, kind text, payload jsonb, status text default 'queued', sent_at timestamptz);
\ir ../esign/001_trust_center.sql
\ir ../correspondence/001_core.sql
\ir ../correspondence/006_reading.sql
\ir ../correspondence/009_receipts.sql
\ir ../correspondence/011_accords.sql
\ir ../correspondence/012_letter_look.sql
\ir ../correspondence/013_accord_gate.sql
\ir ../correspondence/015_copies.sql
\ir ../correspondence/015_copies.sql
grant usage on schema auth to authenticated;
create function be(u uuid) returns void language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('sub', u, 'session_id', 's-' || u)::text, false), set_config('request.headers', '{"x-forwarded-for":"5.6.7.8","user-agent":"T"}', false) $$;
create function fails(q text, want text) returns void language plpgsql as $$ begin execute q; raise exception 'passed: %', q; exception when others then if position(want in sqlerrm) = 0 then raise exception 'wanted %, got %', want, sqlerrm; end if; end $$;
do $t$
declare p uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); out uuid := gen_random_uuid(); l uuid; j jsonb; v text;
begin
  insert into profiles (id, full_name, is_admin) values (boss, 'مجری', true), (a, 'گیرنده', false), (b, 'رونوشت‌گیر', false), (c, 'عضو دیگر', false), (out, 'بیرون از پروژه', false); insert into master_projects values (p, 'P');
  insert into master_project_team values (p, a, 'x', '', null), (p, b, 'x', '', null), (p, c, 'x', '', null);
  perform be(boss); insert into cor_people (project_id, user_id, can_sign) values (null, boss, true);
  -- members of the team, though none of them has a scope of access
  if (select count(*) from cor_addressees(p)) <> 4 or out in (select cor_addressees(p)) then raise exception 'addressees'; end if;
  perform cor_person_save(p, c, '{"can_write":true}'); perform fails(format('select cor_person_save(%L, %L, ''{}'')', p, out), 'person_not_in_project');
  begin perform cor_save(null, jsonb_build_object('project_id', p, 'dir', 'out', 'to_users', jsonb_build_array(a, out))); raise exception 'passed'; exception when others then get stacked diagnostics v = pg_exception_detail; if sqlerrm <> 'person_not_in_project' or v <> 'بیرون از پروژه' then raise exception 'names % %', sqlerrm, v; end if; end;
  l := cor_save(null, jsonb_build_object('project_id', p, 'dir', 'out', 'subject', 'S', 'body', 'B', 'to_name', 'A', 'signer_id', boss, 'to_users', jsonb_build_array(a), 'cc', 'x', 'cc_list', jsonb_build_array(
    jsonb_build_object('user', b, 'name', 'رونوشت‌گیر', 'note', 'جهت پیگیری'), jsonb_build_object('user', b, 'name', 'دوباره'), jsonb_build_object('user', a, 'name', 'گیرنده'), jsonb_build_object('user', out, 'name', 'بیرون'), jsonb_build_object('user', boss), jsonb_build_object('user', null, 'name', 'دستی'), '{"user":"x"}'::jsonb)));
  if jsonb_array_length(cor_open(l)->'cc_list') <> 7 or exists (select 1 from cor_referrals where letter_id = l) then raise exception 'kept'; end if;
  perform cor_sign_begin(l); perform cor_sign_finish(l, p || '/' || boss || '/1.pdf', repeat('a', 64), '{}');
  if (select string_agg(r.purpose || ' ' || r.formal || ' ' || r.note, ',' order by formal desc) from cor_referrals r where letter_id = l) <> 'action true ,info false رونوشت: جهت پیگیری' then raise exception 'served %', (select jsonb_agg(to_jsonb(r)) from cor_referrals r where letter_id = l); end if;
  perform be(b); if not cor_sees(l) or cor_can(p, 'view') then raise exception 'only this letter'; end if; perform be(out); if cor_sees(l) then raise exception 'outsider'; end if; raise notice 'copies ok';
end $t$;
\ir ../correspondence/rollback/015_copies.sql
do $$ begin if pg_get_functiondef('public.cor_save(uuid,jsonb)'::regprocedure) ~ 'cc_list|cor_names' or pg_get_functiondef('public.cor_open(uuid)'::regprocedure) ~ 'cc_list' or pg_get_functiondef('public.cor_sign_finish(uuid,text,text,jsonb)'::regprocedure) ~ 'copies' then raise exception 'left'; end if; raise notice 'copies undone'; end $$;
