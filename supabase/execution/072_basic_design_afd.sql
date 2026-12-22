-- execution/072: «مدیریت طراحی پایه» (basic design management) — a twin of the engineering progress module over the same
-- document register. A document belongs to the detailed engineering stream (default) or to basic design (stream='basic');
-- each module shows only its own, and detailed engineering progress, readiness and the EPC curve keep reading 'detail'.
-- A basic-design document that is Approved needs its electronic copy stamped AFD (Approved For Design) uploaded to the
-- register before it earns full credit; the files are kept for the life of the project as the basis of detailed design:
-- no one deletes them (the document itself cannot be deleted while it has one), a newer upload becomes the current copy
-- and an admin can only void a copy with a reason. Idempotent. Rollback: rollback/execution_072_rollback.sql

insert into rasta_modules (key, label_fa, is_active) values ('basicdesign', 'مدیریت طراحی پایه', true) on conflict (key) do nothing;

alter table ex_eng_docs add column if not exists stream text not null default 'detail';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ex_eng_docs_stream_chk') then
    alter table ex_eng_docs add constraint ex_eng_docs_stream_chk check (stream in ('detail', 'basic'));
  end if;
end $$;
create index if not exists ex_eng_docs_stream_idx on ex_eng_docs (project_id, stream);

-- ── the AFD copies
create table if not exists ex_eng_afd (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references ex_eng_docs(id) on delete restrict,
  project_id uuid not null,
  rev text not null default '',
  file_path text not null unique,
  file_name text not null default '',
  size_bytes bigint not null default 0,
  sha256 text not null default '',
  stamped_on date,
  note text not null default '',
  uploaded_by uuid references auth.users(id) on delete set null default auth.uid(),
  uploaded_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references auth.users(id) on delete set null,
  void_reason text
);
create index if not exists ex_eng_afd_doc_idx on ex_eng_afd (doc_id, uploaded_at);
create index if not exists ex_eng_afd_project_idx on ex_eng_afd (project_id);

-- a copy is immutable: only an admin may void it (with a reason), nothing else changes, and no row is ever deleted
create or replace function public.ex_eng_afd_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then raise exception 'نسخهٔ AFD حذف‌شدنی نیست؛ مدیر سامانه می‌تواند آن را با ذکر دلیل باطل کند.'; end if;
  if tg_op = 'INSERT' then
    new.project_id := (select project_id from ex_eng_docs where id = new.doc_id);
    new.uploaded_by := auth.uid(); new.uploaded_at := now(); new.voided_at := null; new.voided_by := null; new.void_reason := null;
    return new;
  end if;
  if (new.doc_id, new.project_id, new.rev, new.file_path, new.file_name, new.size_bytes, new.sha256, new.stamped_on, new.note, new.uploaded_by, new.uploaded_at)
     is distinct from (old.doc_id, old.project_id, old.rev, old.file_path, old.file_name, old.size_bytes, old.sha256, old.stamped_on, old.note, old.uploaded_by, old.uploaded_at) then
    raise exception 'نسخهٔ AFD پس از بارگذاری تغییرپذیر نیست.';
  end if;
  if old.voided_at is not null then raise exception 'این نسخه پیش‌تر باطل شده است.'; end if;
  if not is_admin_user() then raise exception 'فقط مدیر سامانه می‌تواند نسخهٔ AFD را باطل کند.'; end if;
  if coalesce(btrim(new.void_reason), '') = '' then raise exception 'دلیل ابطال را بنویسید.'; end if;
  new.voided_at := now(); new.voided_by := auth.uid();
  return new;
end $$;
drop trigger if exists ex_eng_afd_guard on ex_eng_afd;
create trigger ex_eng_afd_guard before insert or update or delete on ex_eng_afd for each row execute function ex_eng_afd_guard();

alter table ex_eng_afd enable row level security;
drop policy if exists ex_eng_afd_read on ex_eng_afd;
create policy ex_eng_afd_read on ex_eng_afd for select to authenticated using (ex_can_view(project_id));
drop policy if exists ex_eng_afd_insert on ex_eng_afd;
create policy ex_eng_afd_insert on ex_eng_afd for insert to authenticated
  with check (exists (select 1 from ex_eng_docs d where d.id = doc_id and d.stream = 'basic'
                       and (ex_allows(d.project_id, 'edit_activities') or ex_can_configure(d.project_id))));
drop policy if exists ex_eng_afd_void on ex_eng_afd;
create policy ex_eng_afd_void on ex_eng_afd for update to authenticated using (is_admin_user()) with check (is_admin_user());
drop policy if exists app_module_gate on ex_eng_afd;
create policy app_module_gate on ex_eng_afd as restrictive for all to authenticated using ((select public.app_module_open('execution'))) with check ((select public.app_module_open('execution')));
revoke all on ex_eng_afd from anon;
grant select, insert, update on ex_eng_afd to authenticated;

-- a register row with an AFD copy stays: the restrict foreign key already blocks deleting it, this says why
create or replace function public.ex_eng_doc_keep_afd() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from ex_eng_afd where doc_id = old.id) then
    raise exception 'مدرک % نسخهٔ AFD دارد و برای ادامهٔ طراحی تفصیلی نگه داشته می‌شود؛ حذف‌شدنی نیست.', old.doc_no;
  end if;
  return old;
end $$;
drop trigger if exists ex_eng_doc_keep_afd on ex_eng_docs;
create trigger ex_eng_doc_keep_afd before delete on ex_eng_docs for each row execute function ex_eng_doc_keep_afd();

-- ── private storage: <project>/<doc>/<time>-<name>; read by those who see the project, written by those who edit it, never changed or removed
insert into storage.buckets (id, name, public, file_size_limit) values ('eng-afd', 'eng-afd', false, 104857600) on conflict (id) do nothing;
create or replace function public.ex_afd_path_project(p text) returns uuid language plpgsql immutable as $$
begin return split_part(p, '/', 1)::uuid; exception when others then return null; end $$;
drop policy if exists eng_afd_obj_read on storage.objects;
create policy eng_afd_obj_read on storage.objects for select to authenticated using (bucket_id = 'eng-afd' and ex_can_view(ex_afd_path_project(name)));
drop policy if exists eng_afd_obj_write on storage.objects;
create policy eng_afd_obj_write on storage.objects for insert to authenticated
  with check (bucket_id = 'eng-afd' and (ex_allows(ex_afd_path_project(name), 'edit_activities') or ex_can_configure(ex_afd_path_project(name))));

-- ── who may open the module: the same as engineering, until an admin sets it apart
insert into um_position_access (position_key, module_key, level)
  select position_key, 'basicdesign', level from um_position_access where module_key = 'engineering'
  on conflict do nothing;
insert into rasta_user_module_access (user_id, module_key, has_access, updated_by, updated_at, expires_at, reason)
  select user_id, 'basicdesign', has_access, updated_by, now(), expires_at, reason from rasta_user_module_access where module_key = 'engineering'
  on conflict do nothing;
insert into rasta_permissions (module_key, action)
  select 'basicdesign', action from rasta_permissions p where p.module_key = 'engineering'
     and not exists (select 1 from rasta_permissions q where q.module_key = 'basicdesign' and q.action = p.action);
insert into rasta_role_permissions (role_id, permission_id)
  select rp.role_id, nb.id from rasta_role_permissions rp
    join rasta_permissions pe on pe.id = rp.permission_id and pe.module_key = 'engineering'
    join rasta_permissions nb on nb.module_key = 'basicdesign' and nb.action = pe.action
  on conflict do nothing;

-- the execution data (document register, links) opens to people who have this module too
create or replace function public.ex_can_view(p_project uuid)
returns boolean language plpgsql stable security definer set search_path to 'public' as $f$
declare k text := 'exv.v' || replace(coalesce(p_project::text, 'x'), '-', '') || replace(coalesce(auth.uid()::text, 'x'), '-', '');
        v text := current_setting(k, true); r boolean;
begin
  if v <> '' then return v = 't'; end if;
  r := auth.uid() is not null and (
       is_admin_user() or comp_is_module_admin()
    or exists (select 1 from ex_project_roles x where x.project_id = p_project and x.user_id = auth.uid() and x.active)
    or exists (select 1 from mtl_project_roles x where x.project_id = p_project and x.user_id = auth.uid() and x.active)
    or (rasta_user_can_access_master_project(p_project)
        and my_module_any(array['execution', 'scheduling', 'weldqc', 'stationpiping', 'testing', 'material',
                                'statements', 'engineering', 'basicdesign', 'executive', 'reporting'])));
  perform set_config(k, case when r then 't' else 'f' end, true);
  return r;
end $f$;
revoke all on function public.ex_can_view(uuid) from public, anon;
grant execute on function public.ex_can_view(uuid) to authenticated;
