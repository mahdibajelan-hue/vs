-- Final minutes as a fixed PDF: once a minutes is final (signed by everyone and published), its paper — with the
-- signatures — is stored once as a PDF (office-minutes/<id>/final-<time>.pdf) and from then on is what the archive opens.
-- The file can be uploaded only while none is recorded, by someone who may see the minutes; there is no policy to
-- update or delete it, and the recorded path never changes again.
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/office_017_rollback.sql

alter table ofc_minutes add column if not exists final_pdf_path text;
alter table ofc_minutes add column if not exists final_pdf_at timestamptz;

-- the path, once set, stays
create or replace function ofc_mn_keep_final_pdf() returns trigger language plpgsql as $f$
begin
  if old.final_pdf_path is not null then new.final_pdf_path := old.final_pdf_path; new.final_pdf_at := old.final_pdf_at; end if;
  if old.final_pdf_path is null and new.final_pdf_path is not null and current_setting('ofc.final_pdf_rpc', true) is distinct from 'on' then
    new.final_pdf_path := null; new.final_pdf_at := null;
  end if;
  return new;
end $f$;
drop trigger if exists trg_ofc_mn_keep_final_pdf on ofc_minutes;
create trigger trg_ofc_mn_keep_final_pdf before update on ofc_minutes for each row execute function ofc_mn_keep_final_pdf();

-- the upload: only «<id>/final-….pdf» of a final minutes without its PDF yet
drop policy if exists office_minutes_final_pdf on storage.objects;
create policy office_minutes_final_pdf on storage.objects for insert to authenticated with check (
  bucket_id = 'office-minutes' and split_part(name, '/', 2) ~ '^final-[0-9]+\.pdf$'
  and exists (select 1 from ofc_minutes x where x.id = ofc_mn_path_minutes(name) and x.status = 'final' and x.final_pdf_path is null and x.deleted_at is null)
  and ofc_mn_can_see(ofc_mn_path_minutes(name)));

-- record the uploaded file as the final paper (the first one wins)
create or replace function ofc_mn_set_final_pdf(p_minutes uuid, p_path text) returns text
language plpgsql security definer set search_path = public as $f$
declare cur text;
begin
  if not ofc_mn_can_see(p_minutes) then raise exception 'دسترسی ندارید'; end if;
  select final_pdf_path into cur from ofc_minutes where id = p_minutes and status = 'final';
  if not found then raise exception 'صورت‌جلسه هنوز نهایی نشده است'; end if;
  if cur is not null then return cur; end if;
  if split_part(p_path, '/', 1) <> p_minutes::text or split_part(p_path, '/', 2) !~ '^final-[0-9]+\.pdf$'
     or not exists (select 1 from storage.objects o where o.bucket_id = 'office-minutes' and o.name = p_path) then
    raise exception 'فایل صورت‌جلسه پیدا نشد';
  end if;
  perform set_config('ofc.final_pdf_rpc', 'on', true);
  update ofc_minutes set final_pdf_path = p_path, final_pdf_at = now() where id = p_minutes;
  perform set_config('ofc.final_pdf_rpc', 'off', true);
  return p_path;
end $f$;
revoke execute on function ofc_mn_set_final_pdf(uuid, text) from public, anon;
grant execute on function ofc_mn_set_final_pdf(uuid, text) to authenticated;
