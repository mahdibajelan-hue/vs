-- Rollback of execution/091, for an emergency: the gate before every request, the policies of projects and files, and the end of
-- sessions. The rights taken from visitors and the closed helpers stay closed on purpose; a helper that is needed again gets
-- its own «grant execute … to authenticated».
alter role authenticator reset pgrst.db_pre_request;
notify pgrst, 'reload config';
do $$ declare t record; begin for t in select tablename from pg_policies where schemaname = 'public' and policyname = 'sec_own_projects' loop execute format('drop policy sec_own_projects on %I', t.tablename); end loop; end $$;
drop policy if exists sec_session on public.profiles; drop policy if exists sec_session on storage.objects;
drop policy if exists plc_docs_read on storage.objects; drop policy if exists plc_docs_write on storage.objects;
create policy plc_docs_read_authenticated on storage.objects for select using (bucket_id = 'plc-docs' and auth.uid() is not null);
create policy plc_docs_write_authenticated on storage.objects for insert with check (bucket_id = 'plc-docs' and auth.uid() is not null);
drop policy if exists sp_drawings_read on storage.objects; drop policy if exists sp_drawings_write on storage.objects;
create policy sp_drawings_read on storage.objects for select to authenticated using (bucket_id = 'sp-drawings');
create policy sp_drawings_write on storage.objects for insert to authenticated with check (bucket_id = 'sp-drawings');
drop policy if exists pssr_docs_read on storage.objects; drop policy if exists pssr_docs_write on storage.objects;
create policy pssr_docs_read on storage.objects for select to authenticated using (bucket_id = 'pssr-docs');
create policy pssr_docs_write on storage.objects for insert to authenticated with check (bucket_id = 'pssr-docs');
update storage.buckets set allowed_mime_types = null where id = 'avatars';
drop function if exists public.sec_gate(); drop function if exists public.sec_session_ok() cascade; drop function if exists public.sec_end_sessions(uuid);
notify pgrst, 'reload schema';
