-- A greeting that the executive's own (advertising) line could not bring to a number that refuses advertising goes once more from the system's main line.
-- sms_log also keeps which line a message left from. Idempotent; no begin/commit. Rollback: supabase/execution/rollback/bale_006_rollback.sql
alter table sms_log add column if not exists line text;
alter table sms_log add column if not exists resent_at timestamptz;
alter table neda_greet_settings add column if not exists sms_fallback boolean not null default true;
