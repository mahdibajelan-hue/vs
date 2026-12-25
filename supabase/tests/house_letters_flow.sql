-- Letters like the one being written (correspondence/014) on an EMPTY local database. createdb t && psql -d t -v ON_ERROR_STOP=1 -f supabase/tests/house_letters_flow.sql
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
alter table cor_letters add column if not exists about text;
insert into cor_templates (name, layout) values ('old', '{"style":"iran","fontSize":13}'), ('own', '{"style":"iran","fontSize":13,"subjectSize":15}');
\ir ../correspondence/014_house_letters.sql
\ir ../correspondence/014_house_letters.sql
grant usage on schema auth to authenticated;
create function be(u uuid) returns void language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('sub', u, 'session_id', 's-' || u)::text, false), set_config('request.headers', '{"x-forwarded-for":"5.6.7.8","user-agent":"T"}', false) $$;
create function fails(q text, want text) returns void language plpgsql as $$ begin execute q; raise exception 'passed: %', q; exception when others then if position(want in sqlerrm) = 0 then raise exception 'wanted %, got %', want, sqlerrm; end if; end $$;
do $t$
declare p uuid := gen_random_uuid(); q uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); u uuid := gen_random_uuid(); out uuid := gen_random_uuid(); r record; l uuid; j jsonb;
begin
  if (select string_agg(layout->>'fontSize' || '/' || (layout->>'subjectSize'), ',' order by name) from cor_templates where name in ('old', 'own')) <> '12/13,13/15' then raise exception 'sizes'; end if;
  insert into profiles (id, full_name, is_admin) values (boss, 'مجری', true), (u, 'کارشناس', false), (out, 'بیرون', false); insert into master_projects values (p, 'P'), (q, 'Q'); insert into master_project_team values (p, u, 'other', '', null);
  perform be(boss); insert into cor_people (project_id, user_id, can_sign) values (null, boss, true); perform cor_person_save(p, u, '{"can_write":true}');
  for r in select * from (values (p, 'افزایش تعداد اکیپ‌های جوشکاری', false, true), (q, 'افزایش اکیپ جوشکاری', false, true), (p, 'افزایش اکیپ جوشکاری محرمانه', true, true), (p, 'افزایش اکیپ جوشکاری پیش‌نویس', false, false), (p, 'ارسال نقشهٔ ایستگاه', false, true)) x(pr, s, sec, iss) loop
    l := cor_save(null, jsonb_build_object('project_id', r.pr, 'dir', 'out', 'subject', r.s, 'body', repeat('متن نامهٔ نمونه ', 8), 'to_name', 'X', 'signer_id', boss, 'secret', r.sec)); if r.iss then perform cor_sign_begin(l); perform cor_sign_finish(l, r.pr || '/' || boss || '/x.pdf', repeat('a', 64), '{}'); end if;
  end loop;
  perform be(u); j := cor_alike(p, 'لزوم افزايش اكيپ جوشکاری تا پایان بهمن'); if jsonb_array_length(j) <> 1 or j->0->>'subject' <> 'افزایش تعداد اکیپ‌های جوشکاری' then raise exception 'his own project only: %', j; end if;
  if cor_alike(p, 'کولر دفتر') <> '[]' or cor_alike(p, 'در این مورد') <> '[]' or cor_alike(p, 'افزایش اکیپ جوشکاری', (j->0->>'id')::uuid) <> '[]' then raise exception 'nothing alike'; end if;
  perform be(boss); if jsonb_array_length(cor_alike(p, 'افزایش اکیپ جوشکاری')) <> 2 then raise exception 'both: %', cor_alike(p, 'افزایش اکیپ جوشکاری'); end if;
  perform be(out); perform fails(format('select cor_alike(%L, %L)', p, 'افزایش اکیپ'), 'not_allowed'); raise notice 'alike ok';
end $t$;
\ir ../correspondence/rollback/014_house_letters.sql
do $$ begin if to_regprocedure('cor_alike(uuid,text,uuid)') is not null then raise exception 'left'; end if; raise notice 'alike undone'; end $$;
