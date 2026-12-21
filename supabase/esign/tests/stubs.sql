-- Stand-ins for the Supabase pieces the trust center reads (auth.uid/jwt, profiles, sec_*, the office minutes), so
-- supabase/esign/001_trust_center.sql and its tests run on a bare local PostgreSQL. Used by scripts/esign-sql-test.sh only.
create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;
do $$ begin create role anon; exception when others then null; end $$;
do $$ begin create role authenticated; exception when others then null; end $$;
do $$ begin create role service_role; exception when others then null; end $$;
create schema if not exists auth;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
create table profiles (id uuid primary key, full_name text, email text, position_title text, organization text, phone text,
  account_status text default 'active', deleted_at timestamptz, bale_verified_at timestamptz, phone_verified_at timestamptz, is_admin boolean default false);
create or replace function is_admin_user() returns boolean language sql stable as $$ select coalesce((select is_admin from profiles where id = auth.uid()), false) $$;
create table sec_settings (id int primary key, sign_2fa boolean default true, step_up_minutes int default 10);
insert into sec_settings values (1, true, 10);
create table sec_verified (user_id uuid, session_id text, purpose text, method text, verified_at timestamptz, primary key (user_id, session_id, purpose));
create table sec_identity (user_id uuid primary key, national_id text, birth_date date);
create table ofc_minutes (id uuid primary key default gen_random_uuid(), code text, title text, mtype text, held_on date, starts_at time, ends_at time,
  location text, mode text, chair_id uuid, chair_name text, secretary_id uuid, secretary_name text, agenda text, intro text, closing text, scope text,
  status text default 'draft', version int default 1, exception_note text, created_by uuid, created_at timestamptz default now(), finalized_at timestamptz, deleted_at timestamptz);
create table ofc_minutes_people (id uuid primary key default gen_random_uuid(), minutes_id uuid, user_id uuid, name text, position text, org text,
  role text default 'member', attendance text default 'present', absence_reason text, must_sign boolean default true, sign_state text default 'none', sign_note text, signed_at timestamptz, sort int default 0);
create table ofc_minutes_projects (minutes_id uuid, project_id uuid);
create table ofc_minutes_topics (id uuid primary key default gen_random_uuid(), minutes_id uuid, sort int, title text, discussion text, notes text, project_id uuid);
create table ofc_minutes_resolutions (id uuid primary key default gen_random_uuid(), minutes_id uuid, seq int, title text, body text, rtype text, project_id uuid,
  priority text, needs_followup boolean, owner_id uuid, owner_name text, collaborators uuid[], follow_up_id uuid, approver_id uuid, org_unit text,
  start_date date, due_date date, notes text, status text default 'draft');
create table ofc_minutes_versions (minutes_id uuid, version int, snapshot jsonb);
create table ofc_minutes_signs (id bigint generated always as identity primary key, minutes_id uuid, version int, user_id uuid, kind text, result text, note text, ref_id uuid, at timestamptz default now());
create or replace function ofc_mn_is_boss() returns boolean language sql stable as $$ select false $$;
create or replace function ofc_mn_can_see(p uuid) returns boolean language sql stable as $$ select false $$;
