-- A letter to somebody outside (correspondence/016) on an EMPTY local database. createdb t && psql -d t -v ON_ERROR_STOP=1 -f supabase/tests/outside_flow.sql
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
\ir ../correspondence/016_outside.sql
\ir ../correspondence/016_outside.sql
grant usage on schema auth to authenticated;
create function be(u uuid) returns void language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('sub', u, 'session_id', 's-' || u)::text, false), set_config('request.headers', '{"x-forwarded-for":"5.6.7.8","user-agent":"T"}', false) $$;
create function fails(q text, want text) returns void language plpgsql as $$ begin execute q; raise exception 'passed: %', q; exception when others then if position(want in sqlerrm) = 0 then raise exception 'wanted %, got %', want, sqlerrm; end if; end $$;
do $t$
declare p uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); u uuid := gen_random_uuid(); l uuid; s uuid; m uuid; j jsonb; tok text; pin text; v text; h text := repeat('b', 64);
begin
  insert into profiles (id, full_name, is_admin) values (boss, 'مجری', true), (u, 'کارشناس', false); insert into master_projects values (p, 'P'); perform be(boss); insert into cor_people (project_id, user_id, can_sign) values (null, boss, true);
  l := cor_save(null, jsonb_build_object('project_id', p, 'dir', 'out', 'subject', 'موضوع', 'body', 'B', 'to_name', 'A', 'signer_id', boss));
  perform fails(format('select cor_out_new(%L, %L)', l, '{"name":"الف","way":"pin"}'), 'letter_locked');
  perform cor_sign_begin(l); perform cor_sign_finish(l, p || '/' || boss || '/1.pdf', repeat('a', 64), '{}');
  perform be(u); perform fails(format('select cor_out_new(%L, %L)', l, '{"name":"الف","way":"pin"}'), 'not_allowed'); perform fails(format('select cor_out_look(%L)', l), 'not_found');
  perform be(boss); perform fails(format('select cor_out_new(%L, %L)', l, '{"way":"pin"}'), 'outside_name'); perform fails(format('select cor_out_new(%L, %L)', l, '{"name":"x","way":"sms"}'), 'outside_way'); perform fails(format('select cor_out_new(%L, %L)', l, '{"name":"x","way":"email","email":"a b@c.d"}'), 'outside_email');
  -- a passcode told by the sender
  j := cor_out_new(l, '{"name":"گیرندهٔ بیرونی","org":"شرکت ب","phone":"09121234567","way":"pin","attach":true}'); s := (j->>'id')::uuid; tok := j->>'token'; pin := j->>'pin';
  if char_length(tok) <> 22 or pin !~ '^[0-9]{6}$' or exists (select 1 from cor_sends where pin_hash = pin) then raise exception 'made %', j; end if;
  if cor_out_door(tok)->>'state' <> 'ok' or cor_out_door(tok) ? 'subject' or cor_out_door('x') is not null then raise exception 'door'; end if;
  perform set_config('request.jwt.claims', '{}', false);
  if cor_out_enter(s, esg_sha256(s || ':' || 'nope'), h, 'ip', 'ua') <> 'wrong_code' or cor_out_read(tok, h) is not null then raise exception 'wrong'; end if;
  if cor_out_enter(s, esg_sha256(s || ':' || pin), h, '1.2.3.4', 'ua') is not null or cor_out_read(tok, h)->>'subject' <> 'موضوع' or cor_out_read('x', h) is not null then raise exception 'enter'; end if;
  if cor_out_ack(tok, 'zz', 'نام', '', '') <> 'closed' or cor_out_ack(tok, h, ' ', '', '') <> 'name' or cor_out_ack(tok, h, 'حسن  نمونه', '1.2.3.4', 'ua') is not null or cor_out_ack(tok, h, 'دیگری', '', '') is not null then raise exception 'ack'; end if;
  if (select string_agg(kind, ',' order by id) from cor_receipts where kind like 'out%') <> 'out_sent,out_open,out_ack' or (select ack_name from cor_sends where id = s) <> 'حسن نمونه' then raise exception 'record'; end if;
  -- the keys tried one after another end
  for i in 1..10 loop perform cor_out_enter(s, 'x', 'y' || i, '', ''); end loop; if cor_out_enter(s, esg_sha256(s || ':' || pin), 'zz', '', '') <> 'locked' or cor_out_door(tok)->>'state' <> 'locked' then raise exception 'locked'; end if;
  perform be(boss); pin := cor_out_step(s, 'pin'); if cor_out_enter(s, esg_sha256(s || ':' || pin), 'zz', '', '') is not null then raise exception 'new pin'; end if;
  -- a code by a channel
  j := cor_out_new(l, '{"name":"گیرندهٔ بیرونی","org":"شرکت ب","email":"a@b.ir","way":"email","days":3}'); m := (j->>'id')::uuid; if j->>'pin' is not null then raise exception 'pin'; end if;
  perform cor_out_sent(m, boss, 'email', 'a@b.ir', 'refused'); perform cor_out_sent(m, boss, 'email', 'a@b.ir', null);
  if cor_out_enter(m, 'c', 'k1', '', '') <> 'expired_code' or cor_out_code(m, 'c') is not null or cor_out_code(m, 'd') <> 'wait' then raise exception 'code'; end if;
  for i in 1..5 loop v := cor_out_enter(m, 'x', 'k', '', ''); end loop; if v <> 'wrong_code' or cor_out_enter(m, 'c', 'k', '', '') <> 'too_many_tries' then raise exception 'tries %', v; end if;
  update cor_send_codes set created_at = now() - interval '2 minutes'; if cor_out_code(m, 'e') is not null or cor_out_enter(m, 'e', 'k2', '', '') is not null or cor_out_enter(m, 'e', 'k3', '', '') <> 'expired_code' then raise exception 'once'; end if;
  j := cor_out_look(l); if jsonb_array_length(j->'sends') <> 2 or jsonb_array_length(j->'contacts') <> 1 or j->'contacts'->0->>'phone' <> '09121234567' or j->'contacts'->0->>'email' <> 'a@b.ir' or jsonb_array_length(j->'sends'->1->'tries') <> 2 then raise exception 'look %', j; end if;
  if exists (select 1 from jsonb_array_elements(cor_receipt_facts(l)->'receipts') r where (r->>'intact')::boolean is not true) then raise exception 'chain'; end if;
  perform cor_out_step(m, 'revoke'); if cor_out_read(cor_out_door((select token from cor_sends where id = m))->>'x', 'k2') is not null or cor_out_door((select token from cor_sends where id = m))->>'state' <> 'revoked' or cor_out_enter(m, 'e', 'k4', '', '') <> 'closed' then raise exception 'revoked'; end if;
  update cor_sends set expires_at = now() where id = s; if cor_out_read(tok, 'zz') is not null then raise exception 'expired'; end if;
  perform cor_contact_remove((select id from cor_contacts)); raise notice 'outside ok';
end $t$;
set role anon; do $$ begin perform cor_out_door('x'); raise exception 'open'; exception when insufficient_privilege then null; end $$; set role authenticated; do $$ begin perform cor_out_read('x', 'x'); raise exception 'open'; exception when insufficient_privilege then null; end $$; do $$ begin perform 1 from cor_sends; raise exception 'open'; exception when insufficient_privilege then null; end $$; reset role;
\ir ../correspondence/rollback/016_outside.sql
do $$ begin if to_regclass('cor_sends') is not null then raise exception 'left'; end if; raise notice 'outside undone'; end $$;
