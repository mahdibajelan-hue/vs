-- esign/004: a financial signature is confirmed on the signer's own phone or tablet, never with a computer's password or PIN.
--   esg_devices.kind   'phone' (made in a phone, or by scanning the QR code with one) | 'computer' (Windows Hello, a Mac)
-- Only phone keys count for level 3 and for signing; a computer's key stays on record and can be removed by its owner.
-- The esign function decides the kind when a key is registered and refuses a signature that did not come from a phone.
-- Needs 002. Idempotent. Rollback: supabase/execution/rollback/esign_004_rollback.sql
alter table esg_devices add column if not exists kind text;
update esg_devices set kind = case when user_agent ~* '(android|iphone|ipad)' or 'hybrid' = any (transports) and user_agent !~* 'macintosh' then 'phone' else 'computer' end where kind is null;
alter table esg_devices alter column kind set default 'computer', alter column kind set not null;
alter table esg_devices drop constraint if exists esg_devices_kind_ck;
alter table esg_devices add constraint esg_devices_kind_ck check (kind in ('phone', 'computer'));
do $$ declare d text; begin
  d := pg_get_functiondef('public.esg_level_detail(uuid)'::regprocedure);
  if position('kind = ''phone''' in d) = 0 then
    d := replace(d, 'into dev_active, dev_pending from esg_devices where user_id = p_user;', 'into dev_active, dev_pending from esg_devices where user_id = p_user and kind = ''phone'';');
    d := replace(d, '''label'', d.label, ''status'', d.status,', '''label'', d.label, ''kind'', d.kind, ''status'', d.status,');
    if position('kind = ''phone''' in d) = 0 or position('d.kind' in d) = 0 then raise exception 'esg_level_detail is not the expected version'; end if;
    execute d;
  end if;
  -- in person: only phone keys are activated
  d := pg_get_functiondef('public.esg_verify_identity(uuid,text)'::regprocedure);
  if position('kind = ''phone''' in d) = 0 then
    d := replace(d, 'where user_id = p_user and status = ''pending'' order by', 'where user_id = p_user and status = ''pending'' and kind = ''phone'' order by');
    d := replace(d, 'where user_id = p_user and status = ''active'')', 'where user_id = p_user and status = ''active'' and kind = ''phone'')');
    if position('kind = ''phone''' in d) = 0 then raise exception 'esg_verify_identity is not the expected version'; end if;
    execute d;
  end if;
end $$;
