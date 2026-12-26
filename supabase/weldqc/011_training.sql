-- weldqc 011 — what the film engine learns from, and what it reads by itself. Idempotent; no begin/commit. Undo: rollback/011_rollback.sql
--   wq_films.letters        the lead letters read on a film (and a person's correction of them)
--   wq_train_films          a film with its scanned paper report, taught to the engine at «آموزش موتور»; not part of any weld's file
--   wq_letter_samples       letters a person corrected, as small pictures: the reader looks at them first
--   wq_models               the networks trained in the app, each with what it did on films it had not seen; one is in use
--   wq_ai_samples.patch     the small picture of a find beside its measures, so decisions at the light table teach the network too
alter table wq_films add column if not exists letters jsonb;
alter table wq_ai_samples add column if not exists patch text;

create table if not exists wq_train_films (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references master_projects (id) on delete cascade,
  title text not null default '', joint text not null default '', technique text not null default 'panoramic' check (technique in ('panoramic', 'dwsi', 'dwdi', 'swsi')),
  od_mm numeric check (od_mm > 0), thk_mm numeric check (thk_mm > 0), belt_from numeric not null default 0,
  path text not null default '', display_path text not null, file_name text not null default '', width int, height int, px_per_mm numeric,
  reports jsonb not null default '[]', letters jsonb, scan jsonb, rows jsonb not null default '[]', samples jsonb not null default '[]',
  -- the report names every flaw of this film: only then may what it does not name be taught as a false alarm
  complete boolean not null default true, status text not null default 'draft' check (status in ('draft', 'ready')),
  by_user uuid default auth.uid(), by_name text not null default '', at timestamptz not null default now(), updated_at timestamptz not null default now(), removed_at timestamptz
);
create index if not exists wq_train_films_project on wq_train_films (project_id, at desc) where removed_at is null;
create table if not exists wq_letter_samples (id uuid primary key default gen_random_uuid(), project_id uuid not null references master_projects (id) on delete cascade, ch text not null check (length(ch) = 1), cell text not null check (length(cell) < 2000), by_user uuid default auth.uid(), at timestamptz not null default now());
create index if not exists wq_letter_samples_at on wq_letter_samples (at desc);
create table if not exists wq_models (
  id uuid primary key default gen_random_uuid(), project_id uuid references master_projects (id) on delete set null, weights jsonb not null, metrics jsonb not null default '{}',
  films int not null default 0, samples int not null default 0, active boolean not null default false, by_user uuid default auth.uid(), by_name text not null default '', at timestamptz not null default now()
);
create unique index if not exists wq_models_one_active on wq_models (active) where active;

alter table wq_train_films enable row level security; alter table wq_letter_samples enable row level security; alter table wq_models enable row level security;
revoke all on wq_train_films, wq_letter_samples, wq_models from anon;
grant select, insert, update on wq_train_films to authenticated; grant select, insert on wq_letter_samples to authenticated; grant select, insert on wq_models to authenticated;
drop policy if exists wq_train_read on wq_train_films; create policy wq_train_read on wq_train_films for select to authenticated using (ex_can_view(project_id));
drop policy if exists wq_train_add on wq_train_films; create policy wq_train_add on wq_train_films for insert to authenticated with check (wq_can(project_id, 'submit') and by_user = (select auth.uid()));
drop policy if exists wq_train_edit on wq_train_films; create policy wq_train_edit on wq_train_films for update to authenticated using (wq_can(project_id, 'submit')) with check (wq_can(project_id, 'submit'));
drop policy if exists wq_letters_read on wq_letter_samples; create policy wq_letters_read on wq_letter_samples for select to authenticated using (true);
drop policy if exists wq_letters_add on wq_letter_samples; create policy wq_letters_add on wq_letter_samples for insert to authenticated with check (wq_can(project_id, 'submit') and by_user = (select auth.uid()));
-- a network holds only numbers and how it did: everybody who works with films uses the one in use
drop policy if exists wq_models_read on wq_models; create policy wq_models_read on wq_models for select to authenticated using (true);
drop policy if exists wq_models_add on wq_models; create policy wq_models_add on wq_models for insert to authenticated with check (project_id is not null and wq_can(project_id, 'configure') and not active and by_user = (select auth.uid()));

-- one network in use for the whole organisation; null switches back to the engine without one
create or replace function wq_model_use(p_project uuid, p_model uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not wq_can(p_project, 'configure') then raise exception 'not_allowed' using errcode = '42501'; end if;
  update wq_models set active = false where active and id is distinct from p_model;
  if p_model is not null then update wq_models set active = true where id = p_model; if not found then raise exception 'not_found'; end if; end if;
end $f$;
revoke all on function wq_model_use(uuid, uuid) from public, anon; grant execute on function wq_model_use(uuid, uuid) to authenticated;

-- the scanned paper report may be read by an outside model, when the admin leaves it on (a server without that table needs nothing)
do $$ begin
  if to_regclass('public.ai_choice') is null then return; end if;
  alter table ai_choice drop constraint if exists ai_choice_part_check;
  alter table ai_choice add constraint ai_choice_part_check check (part in ('letters','review','issues','missions','reports','execution','competency','films'));
end $$;
notify pgrst, 'reload schema';
