-- SMS: delivery reports and SMS.ir templates («ارسال سریع»).
-- sms_log keeps the panel's message id and, once asked, its delivery state; sec_settings.sms_templates holds
-- the SMS.ir template id per kind ({"otp": 123, "meeting_confirmed": 456, "meeting_reminder": 789}).
alter table public.sms_log add column if not exists provider_ref text;
alter table public.sms_log add column if not exists via text;
alter table public.sms_log add column if not exists delivery int;
alter table public.sms_log add column if not exists delivery_checked_at timestamptz;
alter table public.sec_settings add column if not exists sms_templates jsonb not null default '{}'::jsonb;
