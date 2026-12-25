-- Delivery and receipt of letters (correspondence/009) on an EMPTY local database: stand-ins, the files, the checks, the rollback. Never on the real database.
--   createdb rc_test && psql -d rc_test -v ON_ERROR_STOP=1 -f supabase/tests/receipts_flow.sql
\ir ../esign/tests/stubs.sql
create schema if not exists storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint); create table storage.objects (bucket_id text, name text); alter table storage.objects enable row level security;
create table master_projects (id uuid primary key, official_name text); create table t_scope (user_id uuid, project_id uuid);
create function rasta_project_scope_ok(u uuid, p uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from t_scope where user_id = u and project_id = p) $$;
create table if not exists ofc_bale_links (user_id uuid, chat_id bigint); create table if not exists ofc_outbox (id bigserial, dedupe_key text unique, chat_id bigint, kind text, payload jsonb, status text default 'queued', sent_at timestamptz);
\ir ../esign/001_trust_center.sql
\ir ../correspondence/001_core.sql
\ir ../correspondence/006_reading.sql
\ir ../correspondence/009_receipts.sql
\ir ../correspondence/009_receipts.sql
\ir ../correspondence/010_lessons.sql
\ir ../correspondence/010_lessons.sql
grant usage on schema auth to authenticated;
create function be(u uuid) returns void language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('sub', u, 'session_id', 's-' || u)::text, false), set_config('request.headers', '{"x-forwarded-for":"5.6.7.8","user-agent":"T"}', false) $$;
create function fails(q text, want text) returns void language plpgsql as $$ begin execute q; raise exception 'passed: %', q; exception when others then if position(want in sqlerrm) = 0 then raise exception 'wanted %, got %', want, sqlerrm; end if; end $$;
do $t$
declare p uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); pm uuid := gen_random_uuid(); other uuid := gen_random_uuid(); x uuid := gen_random_uuid(); l uuid; j jsonb; n int; sha text := repeat('a', 64); f text; s text;
begin
  insert into profiles (id, full_name, position_title) values (boss, 'مجری', 'مجری طرح'), (pm, 'مدیر پروژه', 'PM'), (other, 'همکار', ''), (x, 'بیگانه', '');
  insert into master_projects values (p, 'P'); insert into t_scope values (pm, p), (other, p); insert into cor_people (project_id, user_id, can_sign) values (null, boss, true); insert into ofc_bale_links values (pm, 77);
  perform be(boss); f := p || '/' || boss || '/l.pdf';
  j := jsonb_build_object('project_id', p, 'dir', 'out', 'subject', 'S', 'body', 'B', 'to_name', 'PM', 'signer_id', boss, 'to_users', jsonb_build_array(pm), 'reply_by', cor_today() + 5);
  perform fails(format('select cor_save(null, %L)', j || jsonb_build_object('to_users', jsonb_build_array(x))), 'person_not_in_project');
  l := cor_save(null, j); if exists (select 1 from cor_receipts) then raise exception 'receipt of a draft'; end if;
  perform cor_sign_begin(l); perform cor_sign_finish(l, f, sha, '{}');
  select string_agg(kind || coalesce(name, ''), ',' order by id) into s from cor_receipts where letter_id = l; if s <> 'issuedمجری,deliveredمدیر پروژه' then raise exception 'issue: %', s; end if;
  if (select payload->>'no' from ofc_outbox) is null or (select count(*) from cor_referrals where formal and purpose = 'reply') <> 1 then raise exception 'served'; end if;
  -- the text is not in the table for anybody; the files not before opening
  perform be(pm); set local role authenticated;
  perform fails(format('select body from cor_letters where id = %L', l), 'permission denied'); select subject into s from cor_letters where id = l; if s <> 'S' then raise exception 'list'; end if;
  if cor_file_ok(f, 'cor-docs') then raise exception 'file before opening'; end if;
  perform fails(format('select cor_ack(%L)', l), 'step_up_required');
  if cor_open(l)->>'body' <> 'B' then raise exception 'open'; end if; perform cor_open(l);
  if not cor_file_ok(f, 'cor-docs') then raise exception 'file after opening'; end if; perform cor_file_opened(l, f); perform cor_file_opened(l, 'no/such');
  perform fails('update cor_receipts set name = name', 'permission denied'); perform fails(format('select cor_receipt_facts(%L)', l), 'not_allowed');
  reset role;
  select count(*) into n from cor_receipts where letter_id = l and user_id = pm and kind in ('opened', 'file'); if n <> 2 then raise exception 'openings %', n; end if;
  if (select seen_at from cor_referrals where to_user = pm) is null then raise exception 'seen'; end if;
  insert into sec_verified values (pm, 's-' || pm, 'sign', 'totp', now()); perform cor_ack(l, 'N'); perform cor_ack(l, 'again');
  if (select string_agg(detail->>'method' || (detail->>'note'), ',') from cor_receipts where kind = 'ack') <> 'totpN' then raise exception 'ack'; end if;
  perform fails(format('select cor_proof(%L, %L)', l, '{"way":"courier","to":"A","on":"2026-01-01"}'), 'not_allowed');
  -- an outsider sees nothing; the issuer's own opening is no evidence
  perform be(x); perform fails(format('select cor_open(%L)', l), 'not_found'); perform fails(format('select cor_ack(%L)', l), 'not_found');
  set local role authenticated; select count(*) into n from cor_receipts; reset role; if n <> 0 then raise exception 'outsider reads %', n; end if;
  perform be(boss); perform cor_open(l); if exists (select 1 from cor_receipts where user_id = boss and kind = 'opened') then raise exception 'own opening'; end if;
  -- later delivery, a proof from outside
  if cor_deliver(l, array[pm, other]) <> 1 then raise exception 'deliver'; end if; perform fails(format('select cor_deliver(%L, array[%L]::uuid[])', l, x), 'person_not_in_project');
  perform fails(format('select cor_proof(%L, %L)', l, '{"way":"courier","to":"","on":"2026-01-01"}'), 'proof_incomplete'); perform cor_proof(l, jsonb_build_object('way', 'secretariat', 'to', 'O', 'no', '12', 'on', cor_today(), 'file', p || '/' || boss || '/stamp.pdf'));
  perform be(other); if not cor_file_ok(p || '/' || boss || '/stamp.pdf', 'cor-docs') then raise exception 'proof file'; end if;
  perform be(boss); j := cor_receipt_facts(l); if jsonb_array_length(j->'receipts') <> 7 or exists (select 1 from jsonb_array_elements(j->'receipts') r where not (r->>'intact')::boolean or r->>'print' <> j->'letter'->>'print') then raise exception 'facts %', j; end if;
  if j->'receipts'->2->>'ip' <> '5.6.7.8' then raise exception 'address'; end if;
  -- nothing can be rewritten, even by the owner of the database's tables; a changed letter shows
  perform fails('update cor_receipts set at = now()', 'قابل تغییر'); perform fails('delete from cor_receipts', 'قابل تغییر');
  update cor_letters set body = 'other' where id = l; if cor_receipt_facts(l)->'letter'->>'print' = j->'letter'->>'print' then raise exception 'print'; end if;
  -- a received letter: registered here, passed on and opened
  j := jsonb_build_object('project_id', p, 'dir', 'in', 'subject', 'I', 'from_org', 'O', 'file_path', p || '/' || boss || '/i.pdf', 'to_users', jsonb_build_array(pm)); l := cor_save(null, j); perform cor_step(l, 'register'); perform cor_refer(l, array[other], 'action', '', null);
  perform be(other); perform cor_open(l); select string_agg(kind, ',' order by id) into s from cor_receipts where letter_id = l; if s <> 'registered,delivered,opened' then raise exception 'received: %', s; end if;
  -- lessons: three times accepted, three times refused, figures never; the company's own sentences
  perform be(boss); for n in 1..3 loop perform cor_learn('[{"w":"الف ب","g":"ج ج","ok":true},{"w":"د د","g":"ه ه","ok":false},{"w":"کد 12","g":"کد 13","ok":true}]'); end loop;
  j := cor_lessons(); if j->'learned'->0->>'wrong' <> 'الف ب' or jsonb_array_length(j->'learned') <> 1 or j->'quiet' <> '["د د"]' then raise exception 'lessons %', j; end if;
  for n in 1..2 loop l := cor_save(null, jsonb_build_object('project_id', p, 'dir', 'out', 'subject', 'S', 'body', 'خواهشمند است نظر خود را اعلام فرمایید. شمارهٔ ' || n, 'to_name', 'PM', 'signer_id', boss)); perform cor_sign_begin(l); perform cor_sign_finish(l, p || '/' || boss || '/' || n || '.pdf', sha, '{}'); end loop;
  if cor_lessons()->'phrases'->0->>'n' <> '2' then raise exception 'phrases %', cor_lessons(); end if;
  perform be(x); if cor_lessons() <> '{}' then raise exception 'lessons for an outsider'; end if; perform fails('select cor_learn(''[]'')', 'not_allowed');
  raise notice 'receipts ok';
end $t$;
\ir ../correspondence/rollback/009_receipts.sql
do $$ begin if pg_get_functiondef('public.cor_save(uuid,jsonb)'::regprocedure) ~ 'v_to' or pg_get_functiondef('public.cor_sign_finish(uuid,text,text,jsonb)'::regprocedure) ~ 'put_before' then raise exception 'not undone'; end if; raise notice 'undone'; end $$;
