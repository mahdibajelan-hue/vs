-- Forgotten password by mobile number: the accounts of a number, found in the database (any way the number was written:
-- Persian digits, spaces, +98 / 0098 / 98 / 0), active and not removed. The «account» function keeps those whose chosen
-- channel is proven, so a number shared by an old or test account no longer blocks the recovery.
-- Idempotent; no begin/commit. Rollback: drop function sec_users_by_phone(text);

create or replace function sec_norm_mobile(p text) returns text language sql immutable as $f$
  select case when d ~ '^(0098|98|0)?9[0-9]{9}$' then '0' || right(d, 10) end
    from (select regexp_replace(translate(coalesce(p, ''), '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'), '[^0-9]', '', 'g') d) x
$f$;

create or replace function sec_users_by_phone(p_phone text) returns table(user_id uuid, bale boolean, sms boolean)
language sql stable security definer set search_path = public as $f$
  select p.id,
         p.bale_verified_at is not null and exists (select 1 from ms_bale_links l where l.user_id = p.id),
         p.phone_verified_at is not null
    from profiles p
   where sec_norm_mobile(p.phone) = sec_norm_mobile(p_phone) and sec_norm_mobile(p_phone) is not null
     and coalesce(p.account_status, 'active') = 'active' and p.deleted_at is null
$f$;
revoke execute on function sec_users_by_phone(text) from public, anon, authenticated;
