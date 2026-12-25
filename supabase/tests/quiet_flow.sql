-- A copy whose name is not printed (correspondence/017) on an EMPTY local database. createdb t && psql -d t -v ON_ERROR_STOP=1 -f supabase/tests/quiet_flow.sql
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
\ir ../correspondence/017_quiet_copies.sql
\ir ../correspondence/017_quiet_copies.sql
grant usage on schema auth to authenticated;
create function be(u uuid) returns void language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('sub', u, 'session_id', 's-' || u)::text, false), set_config('request.headers', '{"x-forwarded-for":"5.6.7.8","user-agent":"T"}', false) $$;
create function fails(q text, want text) returns void language plpgsql as $$ begin execute q; raise exception 'passed: %', q; exception when others then if position(want in sqlerrm) = 0 then raise exception 'wanted %, got %', want, sqlerrm; end if; end $$;
create function sees(u uuid, q text) returns bigint language plpgsql as $$ declare n bigint; begin perform be(u); set local role authenticated; execute q into n; reset role; return n; end $$;
do $t$
declare p uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); w uuid := gen_random_uuid(); d uuid := gen_random_uuid(); l uuid; q text; j jsonb;
begin
  insert into profiles (id, full_name, is_admin) values (boss, 'مجری', true), (a, 'گیرنده', false), (b, 'پنهان', false), (c, 'آشکار', false), (w, 'نویسندهٔ دیگر', false), (d, 'همکار پنهان', false); insert into master_projects values (p, 'P');
  insert into master_project_team select p, x, 'x', '', null from unnest(array[a, b, c, w, d]) x;
  perform be(boss); insert into cor_people (project_id, user_id, can_sign) values (null, boss, true); perform cor_person_save(p, w, '{"can_write":true}');
  l := cor_save(null, jsonb_build_object('project_id', p, 'dir', 'out', 'subject', 'S', 'body', 'B', 'to_name', 'A', 'signer_id', boss, 'to_users', jsonb_build_array(a), 'cc', 'آشکار', 'cc_list', jsonb_build_array(
    jsonb_build_object('user', b, 'name', 'پنهان', 'note', 'جهت پیگیری', 'shown', false), jsonb_build_object('user', c, 'name', 'آشکار', 'shown', true))));
  perform cor_sign_begin(l); perform cor_sign_finish(l, p || '/' || boss || '/1.pdf', repeat('a', 64), '{}');
  if (select string_agg(note, '|' order by note) from cor_referrals where letter_id = l and hidden) <> 'رونوشت بدون درج نام روی نامه: جهت پیگیری' then raise exception 'served'; end if;
  -- he reads it, answers for it and passes it on; the colleague is as quiet as he
  perform be(b); perform cor_open(l); perform cor_refer(l, array[d], 'action', 'ببینید', null); perform be(d); perform cor_open(l); perform be(a); perform cor_open(l);
  if (select count(*) from cor_referrals where letter_id = l and hidden) <> 2 then raise exception 'passed on'; end if;
  q := format('select count(*) from cor_referrals where letter_id = %L', l);
  if sees(boss, q) <> 4 or sees(a, q) <> 2 or sees(c, q) <> 2 or sees(w, q) <> 2 or sees(b, q) <> 4 or sees(d, q) <> 3 then raise exception 'referrals % % % % % %', sees(boss, q), sees(a, q), sees(c, q), sees(w, q), sees(b, q), sees(d, q); end if;
  q := format('select count(*) from cor_receipts where letter_id = %L and user_id = %L', l, b); if sees(boss, q) < 2 or sees(a, q) <> 0 or sees(w, q) <> 0 or sees(b, q) < 2 then raise exception 'receipts'; end if;
  q := format('select count(*) from cor_events where letter_id = %L and by_user = %L', l, b); if sees(boss, q) <> 1 or sees(a, q) <> 0 then raise exception 'events'; end if;
  perform be(a); j := cor_open(l); if jsonb_array_length(j->'cc_list') <> 1 or j::text ~ 'پنهان' then raise exception 'open %', j; end if; perform be(b); if jsonb_array_length(cor_open(l)->'cc_list') <> 2 then raise exception 'own'; end if;
  perform be(boss); if jsonb_array_length(cor_open(l)->'cc_list') <> 2 then raise exception 'writer'; end if; if cor_receipt_facts(l)::text ~ 'پنهان' or cor_receipt_facts(l)::text !~ 'آشکار' then raise exception 'certificate'; end if;
  perform be(a); set local role authenticated; begin perform cor_quiet_users(l); raise exception 'open door'; exception when insufficient_privilege then null; end; reset role; raise notice 'quiet ok';
end $t$;
\ir ../correspondence/rollback/017_quiet_copies.sql
do $$ begin if pg_get_functiondef('public.cor_open(uuid)'::regprocedure) ~ 'cor_cc_for' or pg_get_functiondef('public.cor_receipt_facts(uuid)'::regprocedure) ~ 'quiet|hidden' then raise exception 'left'; end if; raise notice 'quiet undone'; end $$;
