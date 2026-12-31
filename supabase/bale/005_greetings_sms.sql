-- «ندا» greetings by SMS too, from the executive's own line (kept here and not in sec_settings, which every signed-in person can read).
-- channels gets 'sms' when the admin turns it on in «تبریک‌ها»; each occasion says whether it also goes by SMS (birthdays do at first).
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/bale_005_rollback.sql
alter table neda_greet_settings add column if not exists sms_sender text not null default '';
alter table neda_greet_settings add column if not exists sms_signature text not null default '';
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'neda_occasions' and column_name = 'by_sms') then
    alter table neda_occasions add column by_sms boolean not null default false;
    update neda_occasions set by_sms = true where key = 'birthday';
  end if;
end $$;

-- who has a mobile number an SMS can go to: only the ids, for the admin's page; the numbers themselves stay on the server
create or replace function neda_greet_sms_ready() returns setof uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if is_admin_user() is not true then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query select p.id from profiles p
   where regexp_replace(translate(coalesce(p.phone, ''), '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'), '\D', '', 'g') ~ '^(0098|98|0)?9\d{9}$';
end $$;
revoke all on function neda_greet_sms_ready() from public, anon;
grant execute on function neda_greet_sms_ready() to authenticated;
