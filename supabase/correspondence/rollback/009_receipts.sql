-- Undo of 009. The records of delivery in esg_events stay (they cannot be deleted); cor_receipts goes. Run 001 again for cor_file_ok, cor_save and cor_sign_finish, then 003.
drop trigger if exists cor_receipt_letter on cor_letters; drop trigger if exists cor_receipt_refer on cor_referrals;
drop function if exists cor_certified(uuid, uuid, text), cor_receipt_facts(uuid), cor_proof(uuid, jsonb), cor_ack(uuid, text), cor_file_opened(uuid, text), cor_open(uuid), cor_deliver(uuid, uuid[], date, text), cor_receipt_refer_trg(), cor_receipt_letter_trg();
do $$ declare d text; begin
  d := pg_get_functiondef('public.cor_sign_finish(uuid,text,text,jsonb)'::regprocedure); execute regexp_replace(d, '\n\s*-- somebody who has left[^\n]*\n\s*perform cor_put_before\([^\n]*', '');
  d := pg_get_functiondef('public.cor_save(uuid,jsonb)'::regprocedure);
  d := replace(d, 'to_users = v_to, ', ''); d := replace(d, ' v_to uuid[] := ''{}'';', ''); execute regexp_replace(d, 'if coalesce\(p->>''dir'', l\.dir\) = ''out'' then select[^\n]*\n[^\n]*person_not_in_project''; end if;\n\s*', '');
end $$;
create or replace function cor_file_ok(p_name text, p_bucket text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from cor_letters l where l.file_bucket = p_bucket and (l.file_path = p_name or l.attachments @> jsonb_build_array(jsonb_build_object('path', p_name))) and cor_sees(l.id));
$f$;
drop function if exists cor_put_before(uuid, uuid[], date, text), cor_receipt_add(uuid, text, uuid, jsonb), cor_print(cor_letters);
drop table if exists cor_receipts;
alter table cor_letters drop column if exists to_users; alter table cor_referrals drop column if exists formal;
grant select on cor_letters to authenticated;
notify pgrst, 'reload schema';
