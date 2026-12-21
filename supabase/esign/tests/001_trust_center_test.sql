-- Tests of the trust center (run by scripts/esign-sql-test.sh on a throw-away local database): signing order, the
-- second step checked on the server, consent, hash binding, nothing updated or deleted, tampering found by the hash
-- and the chain, financial authority and activation, suspension, revocation, a returned version, legacy import.
\set ON_ERROR_STOP 1
create or replace function t_as(p uuid, sid text default 's1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'session_id', sid)::text, false)$$;
create or replace function t_anon() returns void language sql as $$ select set_config('request.jwt.claims', '{"role":"anon"}', false) $$;
create or replace function t_expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm not like '%' || p_like || '%' then raise exception 'expected error like "%" but got "%"', p_like, sqlerrm; end if;
    raise notice 'ok refused: %', left(sqlerrm, 90); return; end;
  raise exception 'expected an error like "%" for: %', p_like, p_sql;
end $$;
insert into profiles (id, full_name, email, position_title, is_admin) values
 ('00000000-0000-0000-0000-00000000000a', 'مدیر سامانه', 'a@x', 'ادمین', true),
 ('00000000-0000-0000-0000-00000000000c', 'رئیس جلسه', 'c@x', 'مدیر پروژه', false),
 ('00000000-0000-0000-0000-000000000001', 'عضو یک', 'p1@x', 'کارشناس', false),
 ('00000000-0000-0000-0000-000000000002', 'عضو دو', 'p2@x', 'کارشناس', false),
 ('00000000-0000-0000-0000-00000000000d', 'دبیر', 'd@x', 'دبیر', false);
insert into ofc_minutes (id, code, title, chair_id, secretary_id, created_by, status) values
 ('10000000-0000-0000-0000-000000000001', 'MN-1', 'جلسهٔ آزمایشی', '00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d', 'chair_review');
insert into ofc_minutes_people (minutes_id, user_id, name, role, sort) values
 ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'رئیس', 'chair', 0),
 ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'عضو یک', 'member', 1),
 ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'عضو دو', 'member', 2);
insert into ofc_minutes_resolutions (minutes_id, seq, title, body) values ('10000000-0000-0000-0000-000000000001', 1, 'مصوبه', 'متن مصوبه');

-- 1. the secretary submits: a document and its first version, 3 signers (chair first)
select t_as('00000000-0000-0000-0000-00000000000d');
insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result) values ('10000000-0000-0000-0000-000000000001', 1, auth.uid(), 'submit', 'submitted');
do $$ declare n int; begin
  select count(*) into n from esg_signers; if n <> 3 then raise exception 'signers %', n; end if;
  if (select status from esg_documents) <> 'signing' then raise exception 'doc status'; end if;
  if not esg_version_intact((select id from esg_versions)) then raise exception 'intact'; end if;
  raise notice 'ok: document opened with 3 signers, content hash %', left((select content_sha256 from esg_versions), 16);
end $$;

-- 2. a participant cannot sign before the chair (even after consenting)
select t_as('00000000-0000-0000-0000-000000000001');
insert into sec_verified values ('00000000-0000-0000-0000-000000000001', 's1', 'sign', 'totp', now());
select esg_consent((select id from esg_versions));
select t_expect_error($q$insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result) values ('10000000-0000-0000-0000-000000000001', 1, auth.uid(), 'participant', 'approved')$q$, 'نوبت');

-- 3. the chair without a fresh second step is refused on the server
select t_as('00000000-0000-0000-0000-00000000000c');
select t_expect_error($q$insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result) values ('10000000-0000-0000-0000-000000000001', 1, auth.uid(), 'chair', 'approved')$q$, 'step_up_required');
insert into sec_verified values ('00000000-0000-0000-0000-00000000000c', 's1', 'sign', 'sms', now());
insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result) values ('10000000-0000-0000-0000-000000000001', 1, auth.uid(), 'chair', 'approved');
-- a stale second step (other session) does not count
select t_as('00000000-0000-0000-0000-000000000002', 's9');
select esg_consent((select id from esg_versions));
select t_expect_error($q$insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result) values ('10000000-0000-0000-0000-000000000001', 1, auth.uid(), 'participant', 'approved')$q$, 'step_up_required');

-- 4. without consent a participant is refused; with consent and OTP it signs
select t_as('00000000-0000-0000-0000-000000000001');
insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result) values ('10000000-0000-0000-0000-000000000001', 1, auth.uid(), 'participant', 'approved');
do $$ begin
  if (select count(*) from esg_signatures) <> 2 then raise exception 'signatures %', (select count(*) from esg_signatures); end if;
  if exists (select 1 from esg_signatures where content_sha256 <> (select content_sha256 from esg_versions)) then raise exception 'hash bind'; end if;
  if (select auth_method from esg_signatures where user_id = '00000000-0000-0000-0000-00000000000c') <> 'sms' then raise exception 'method'; end if;
  raise notice 'ok: chair (sms) and participant (totp) signed, both bound to the version hash';
end $$;
-- a second signature by the same person is refused
select t_expect_error($q$insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result) values ('10000000-0000-0000-0000-000000000001', 1, auth.uid(), 'participant', 'approved')$q$, 'منتظر امضای شما نیست');

-- 5. nothing is changed or erased through the database, even by the admin's session
select t_as('00000000-0000-0000-0000-00000000000a');
select t_expect_error($q$update esg_signatures set decision = 'reject'$q$, 'قابل تغییر');
select t_expect_error($q$delete from esg_events$q$, 'قابل تغییر');
select t_expect_error($q$truncate esg_events$q$, 'قابل تغییر');
select t_expect_error($q$update esg_versions set content = '{}'::jsonb$q$, 'تغییرناپذیر');
select t_expect_error($q$update esg_versions set status = 'signed'$q$, 'مسیر مرکز');
select t_expect_error($q$update esg_documents set status = 'signed'$q$, 'مسیر مرکز');
select t_expect_error($q$delete from esg_versions$q$, 'حذف نمی‌شوند');

-- 6. publish: locked; the unsigned participant skipped; public verification hides the title
select t_as('00000000-0000-0000-0000-00000000000d');
insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result) values ('10000000-0000-0000-0000-000000000001', 1, auth.uid(), 'publish', 'published');
select t_anon();
do $$ declare r jsonb; begin
  r := esg_verify((select code from esg_documents));
  if r ->> 'status' <> 'signed' or r ->> 'title' is not null or (r -> 'versions' -> 0 ->> 'intact')::boolean is not true then raise exception 'verify %', r; end if;
  if jsonb_array_length(r -> 'versions' -> 0 -> 'signatures') <> 2 then raise exception 'sigs'; end if;
  if (select state from esg_signers where user_id = '00000000-0000-0000-0000-000000000002') <> 'skipped' then raise exception 'skipped'; end if;
  r := esg_check_file((select code from esg_documents), (select content_sha256 from esg_versions));
  if (r ->> 'match')::boolean is not true then raise exception 'file match'; end if;
  r := esg_check_file((select code from esg_documents), repeat('a', 64));
  if (r ->> 'match')::boolean then raise exception 'bad file matched'; end if;
  raise notice 'ok: locked; public verify shows status and signers, hides the title; file check matches only the real hash';
end $$;

-- 7. tampering behind the API (the database owner, triggers off) is detected
begin;
set local session_replication_role = replica;
update esg_versions set content = jsonb_set(content, '{minutes,title}', '"دستکاری‌شده"');
update esg_events set detail = '{"x":1}' where id = 3;
set local session_replication_role = origin;
select t_as('00000000-0000-0000-0000-00000000000a');
do $$ declare c jsonb; begin
  if esg_version_intact((select id from esg_versions)) then raise exception 'tamper not detected'; end if;
  c := esg_chain_check(); if (c ->> 'ok')::boolean or (c ->> 'broken_at')::int <> 3 then raise exception 'chain %', c; end if;
  raise notice 'ok: changed content and a changed event detected (chain broken at %)', c ->> 'broken_at';
end $$;
rollback;
-- a deleted event in the middle is detected too
begin;
set local session_replication_role = replica;
delete from esg_events where id = 4;
set local session_replication_role = origin;
select t_as('00000000-0000-0000-0000-00000000000a');
do $$ declare c jsonb; begin
  c := esg_chain_check(); if (c ->> 'ok')::boolean then raise exception 'deletion not detected'; end if;
  raise notice 'ok: a deleted event breaks the chain at %', c ->> 'broken_at';
end $$;
rollback;
select t_as('00000000-0000-0000-0000-00000000000a');
do $$ declare c jsonb; begin c := esg_chain_check(); if not (c ->> 'ok')::boolean then raise exception 'chain should be ok %', c; end if;
  raise notice 'ok: untouched chain verifies (% events)', c ->> 'checked'; end $$;

-- 8. financial documents: authority and activation are required
do $$ begin perform set_config('request.jwt.claims', '{"role":"service_role"}', false);
  perform esg_open('payment_statement', 'financial', 'test_fin', '20000000-0000-0000-0000-000000000001', 'PS-1', 'صورت‌وضعیت ۱', 1,
                   '{"amount": 1000}'::jsonb, '[{"user_id":"00000000-0000-0000-0000-000000000001","seq":1,"role_title":"ناظر مالی"}]'::jsonb, true);
end $$;
select t_as('00000000-0000-0000-0000-000000000001');
select esg_consent((select v.id from esg_versions v join esg_documents d on d.id = v.document_id where d.doc_class = 'financial'));
select t_expect_error($q$select esg_attest((select v.id from esg_versions v join esg_documents d on d.id = v.document_id where d.doc_class = 'financial'), 'approve', null)$q$, 'فعال نشده');
select t_expect_error($q$select esg_enroll()$q$, 'کد ملی');
insert into sec_identity values ('00000000-0000-0000-0000-000000000001', '0084575948', '1985-03-21');
update profiles set bale_verified_at = now() where id = '00000000-0000-0000-0000-000000000001';
select esg_enroll();
select t_expect_error($q$select esg_attest((select v.id from esg_versions v join esg_documents d on d.id = v.document_id where d.doc_class = 'financial'), 'approve', null)$q$, 'اختیار امضای اسناد مالی');
select t_expect_error($q$select esg_set_authority('00000000-0000-0000-0000-000000000001', 'financial', true, 'خودم')$q$, 'not_allowed');
select t_as('00000000-0000-0000-0000-00000000000a');
select esg_set_authority('00000000-0000-0000-0000-000000000001', 'financial', true, 'ابلاغ شمارهٔ ۱۲');
select t_as('00000000-0000-0000-0000-000000000001');
select esg_attest((select v.id from esg_versions v join esg_documents d on d.id = v.document_id where d.doc_class = 'financial'), 'approve', null);
-- a suspended signer is refused
select t_as('00000000-0000-0000-0000-00000000000a');
select esg_set_enrollment('00000000-0000-0000-0000-000000000001', 'suspended', 'آزمایش تعلیق');
select t_as('00000000-0000-0000-0000-000000000001');
select t_expect_error($q$select esg_may_sign(auth.uid(), 'managerial')::int$q$, 'invalid input');
do $$ begin if esg_may_sign(auth.uid(), 'technical') is null then raise exception 'suspended should be refused'; end if; raise notice 'ok: suspended signer refused'; end $$;

-- 9. revocation: only the admin / executive, with a reason; nothing erased
select t_expect_error($q$select esg_revoke((select id from esg_documents where doc_type = 'minutes'), 'دلیل کافی')$q$, 'ابطال سند فقط');
select t_as('00000000-0000-0000-0000-00000000000a');
select esg_revoke((select id from esg_documents where doc_type = 'minutes'), 'صورت‌جلسه به‌اشتباه ثبت شده بود');
select t_anon();
do $$ declare r jsonb; begin r := esg_verify((select code from esg_documents where doc_type = 'minutes'));
  if r ->> 'status' <> 'revoked' or r ->> 'revoke_reason' is not null then raise exception 'revoked view %', r; end if;
  if (select count(*) from esg_signatures where document_id = (select id from esg_documents where doc_type = 'minutes')) <> 2 then raise exception 'signatures kept'; end if;
  raise notice 'ok: revoked document shows «revoked» publicly (reason hidden), signatures kept'; end $$;

-- 10. returning by the chair closes the version as rejected; resubmitting opens version 2
insert into ofc_minutes (id, code, title, chair_id, created_by) values ('10000000-0000-0000-0000-000000000002', 'MN-2', 'جلسهٔ دوم', '00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000d');
select t_as('00000000-0000-0000-0000-00000000000d');
insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result) values ('10000000-0000-0000-0000-000000000002', 1, auth.uid(), 'submit', 'submitted');
select t_as('00000000-0000-0000-0000-00000000000c');
insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result, note) values ('10000000-0000-0000-0000-000000000002', 1, auth.uid(), 'chair', 'returned', 'اصلاح شود');
select t_as('00000000-0000-0000-0000-00000000000d');
update ofc_minutes set title = 'جلسهٔ دوم (اصلاح‌شده)' where id = '10000000-0000-0000-0000-000000000002';
insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result) values ('10000000-0000-0000-0000-000000000002', 1, auth.uid(), 'submit', 'submitted');
do $$ declare d uuid := (select id from esg_documents where source_id = '10000000-0000-0000-0000-000000000002'); begin
  if (select string_agg(status, ',' order by version) from esg_versions where document_id = d) <> 'rejected,signing' then raise exception 'versions %', (select string_agg(status, ',' order by version) from esg_versions where document_id = d); end if;
  if (select count(distinct content_sha256) from esg_versions where document_id = d) <> 2 then raise exception 'hash should differ'; end if;
  raise notice 'ok: returned version rejected, resubmitted content gets version 2 with a new hash';
end $$;
select t_as('00000000-0000-0000-0000-00000000000a');
select esg_chain_check();
select kind, count(*) from esg_events group by 1 order by 1;

-- 11. without explicit consent a participant is refused (version 2 of the second minutes)
select t_as('00000000-0000-0000-0000-00000000000c');
insert into ofc_minutes_people (minutes_id, user_id, name, role) values ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'عضو دو', 'member');
-- (the member was added after submit: not a signer of version 2, so they are refused for that reason)
select t_as('00000000-0000-0000-0000-000000000002', 's9');
select t_expect_error($q$select esg_consent((select v.id from esg_versions v join esg_documents d on d.id = v.document_id where d.source_id = '10000000-0000-0000-0000-000000000002' and v.status = 'signing'))$q$, 'خواسته نشده');
-- a signer who did not consent: the chair of version 2 signs, then participant 1 of a fresh document without consent
select t_as('00000000-0000-0000-0000-00000000000d');
insert into ofc_minutes (id, code, title, chair_id, created_by) values ('10000000-0000-0000-0000-000000000003', 'MN-3', 'جلسهٔ سوم', '00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000d');
insert into ofc_minutes_people (minutes_id, user_id, name, role) values ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', 'عضو دو', 'member');
insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result) values ('10000000-0000-0000-0000-000000000003', 1, auth.uid(), 'submit', 'submitted');
select t_as('00000000-0000-0000-0000-00000000000c');
insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result) values ('10000000-0000-0000-0000-000000000003', 1, auth.uid(), 'chair', 'approved');
select t_as('00000000-0000-0000-0000-000000000002', 's2');
insert into sec_verified values ('00000000-0000-0000-0000-000000000002', 's2', 'sign', 'totp', now());
select t_expect_error($q$insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result) values ('10000000-0000-0000-0000-000000000003', 1, auth.uid(), 'participant', 'approved')$q$, 'esg_consent_required');
select esg_consent((select v.id from esg_versions v join esg_documents d on d.id = v.document_id where d.source_id = '10000000-0000-0000-0000-000000000003'));
insert into ofc_minutes_signs (minutes_id, version, user_id, kind, result) values ('10000000-0000-0000-0000-000000000003', 1, auth.uid(), 'participant', 'approved');
do $$ begin raise notice 'ok: signing without consent refused; after consent accepted'; end $$;

-- 12. minutes finalised before the trust center are imported once as «legacy»
reset session_authorization;
select set_config('request.jwt.claims', '', false);
insert into ofc_minutes (id, code, title, chair_id, status, finalized_at, created_by) values ('10000000-0000-0000-0000-000000000009', 'MN-OLD', 'جلسهٔ قدیمی', '00000000-0000-0000-0000-00000000000c', 'final', now() - interval '30 days', '00000000-0000-0000-0000-00000000000d');
insert into ofc_minutes_people (minutes_id, user_id, name, role, sign_state, signed_at) values ('10000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000001', 'عضو یک', 'member', 'approved', now() - interval '31 days');
\i :trust_center
\i :trust_center
do $$ declare d esg_documents; begin
  select * into d from esg_documents where source_id = '10000000-0000-0000-0000-000000000009';
  if d.status <> 'legacy' or (select count(*) from esg_documents where source_id = '10000000-0000-0000-0000-000000000009') <> 1 then raise exception 'legacy %', d.status; end if;
  if not (select legacy from esg_signatures where document_id = d.id) then raise exception 'legacy sig'; end if;
  raise notice 'ok: earlier final minutes imported once as legacy, with their old approval marked legacy';
end $$;
select t_as('00000000-0000-0000-0000-00000000000a');
do $$ declare c jsonb := esg_chain_check(); begin if not (c ->> 'ok')::boolean then raise exception 'final chain %', c; end if; raise notice 'ok: final chain intact (% events)', c ->> 'checked'; end $$;
