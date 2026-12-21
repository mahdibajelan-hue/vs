-- One identity per person: the national id and birth date asked at sign-in (sec_identity) and the ones of the user
-- centre / missions (user_hr_info) are the same facts, kept in step both ways. What either already holds fills the
-- other, and a traveller typed by hand on a mission whose mobile number and name match an account fills that account.
-- Once set, a person cannot change their own national id or birth date (only the system admin can): they now guard the
-- password reset and the tickets.
-- A forgotten password is reset only when the national id and birth date given match the account (sec_settings.reset_identity).
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/security_009_rollback.sql

alter table sec_settings add column if not exists reset_identity boolean not null default true;

-- once set, only the system admin changes them
create or replace function sec_identity_check() returns trigger language plpgsql set search_path = public as $f$
begin
  new.national_id := nullif(translate(btrim(coalesce(new.national_id, '')), '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'), '');
  if new.national_id is not null and not sec_national_id_ok(new.national_id) then raise exception 'کد ملی درست نیست'; end if;
  if new.birth_date is not null and (new.birth_date > current_date - interval '15 years' or new.birth_date < date '1920-01-01') then
    raise exception 'تاریخ تولد درست نیست';
  end if;
  if tg_op = 'UPDATE' and auth.uid() is not null and not is_admin_user()
     and ((old.national_id is not null and new.national_id is distinct from old.national_id)
       or (old.birth_date is not null and new.birth_date is distinct from old.birth_date)) then
    raise exception 'کد ملی و تاریخ تولد پس از ثبت فقط با مدیر سامانه تغییر می‌کند';
  end if;
  new.updated_at := now();
  return new;
end $f$;

-- sec_identity → user_hr_info (missions, the user centre)
create or replace function sec_identity_to_hr() returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if coalesce(current_setting('farin.id_sync', true), '') = 'on' then return new; end if;
  perform set_config('farin.id_sync', 'on', true);
  insert into user_hr_info (user_id, national_id, birth_date)
  values (new.user_id, coalesce(new.national_id, ''), new.birth_date)
  on conflict (user_id) do update
    set national_id = coalesce(nullif(excluded.national_id, ''), user_hr_info.national_id),
        birth_date = coalesce(excluded.birth_date, user_hr_info.birth_date),
        updated_at = now();
  perform set_config('farin.id_sync', 'off', true);
  return new;
end $f$;
drop trigger if exists trg_sec_identity_to_hr on sec_identity;
create trigger trg_sec_identity_to_hr after insert or update on sec_identity for each row execute function sec_identity_to_hr();

-- user_hr_info (the admin, in the user centre) → sec_identity, when the national id is a valid one
create or replace function sec_hr_to_identity() returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if coalesce(current_setting('farin.id_sync', true), '') = 'on' then return new; end if;
  if (new.national_id = '' or not sec_national_id_ok(new.national_id)) and new.birth_date is null then return new; end if;
  perform set_config('farin.id_sync', 'on', true);
  begin
    insert into sec_identity (user_id, national_id, birth_date)
    values (new.user_id, case when sec_national_id_ok(new.national_id) then new.national_id end, new.birth_date)
    on conflict (user_id) do update
      set national_id = coalesce(excluded.national_id, sec_identity.national_id),
          birth_date = coalesce(excluded.birth_date, sec_identity.birth_date);
  exception when others then
    raise warning 'identity sync for %: %', new.user_id, sqlerrm;
  end;
  perform set_config('farin.id_sync', 'off', true);
  return new;
end $f$;
drop trigger if exists trg_sec_hr_to_identity on user_hr_info;
create trigger trg_sec_hr_to_identity after insert or update on user_hr_info for each row execute function sec_hr_to_identity();

-- fill what is missing, once (the sync triggers are told to stand aside; each side is filled explicitly)
do $$
begin
  perform set_config('farin.id_sync', 'on', true);

  -- 1. the user centre → sec_identity
  insert into sec_identity (user_id, national_id, birth_date)
  select h.user_id, case when sec_national_id_ok(h.national_id) then h.national_id end, h.birth_date
    from user_hr_info h
   where (sec_national_id_ok(h.national_id) or h.birth_date is not null)
     and not exists (select 1 from sec_identity s where s.user_id = h.user_id)
     and not exists (select 1 from sec_identity s where s.national_id = h.national_id)
  on conflict do nothing;
  update sec_identity s set national_id = h.national_id
    from user_hr_info h
   where h.user_id = s.user_id and s.national_id is null and sec_national_id_ok(h.national_id)
     and not exists (select 1 from sec_identity o where o.national_id = h.national_id);
  update sec_identity s set birth_date = h.birth_date
    from user_hr_info h
   where h.user_id = s.user_id and s.birth_date is null and h.birth_date is not null
     and h.birth_date between date '1920-01-01' and current_date - interval '15 years';

  -- 2. travellers typed by hand on missions whose mobile number and name match one account
  insert into sec_identity (user_id, national_id, birth_date)
  select distinct on (pr.id) pr.id, p.national_id, p.birth_date
    from ms_participants p
    join profiles pr on sec_norm_mobile(pr.phone) = sec_norm_mobile(p.phone)
     and regexp_replace(translate(pr.full_name, 'يكة', 'یکه'), '[\s‌]', '', 'g') = regexp_replace(translate(p.full_name, 'يكة', 'یکه'), '[\s‌]', '', 'g')
   where p.user_id is null and sec_norm_mobile(p.phone) is not null and sec_national_id_ok(p.national_id)
     and (p.birth_date is null or p.birth_date between date '1920-01-01' and current_date - interval '15 years')
     and not exists (select 1 from sec_identity s where s.user_id = pr.id)
     and not exists (select 1 from sec_identity s where s.national_id = p.national_id)
   order by pr.id, p.created_at desc
  on conflict do nothing;

  -- 3. sec_identity → the user centre (what people gave at sign-in)
  insert into user_hr_info (user_id, national_id, birth_date)
  select s.user_id, coalesce(s.national_id, ''), s.birth_date from sec_identity s
   where exists (select 1 from profiles p where p.id = s.user_id)
  on conflict (user_id) do update
    set national_id = case when user_hr_info.national_id = '' then excluded.national_id else user_hr_info.national_id end,
        birth_date = coalesce(user_hr_info.birth_date, excluded.birth_date);

  perform set_config('farin.id_sync', 'off', true);
end $$;

-- the missions read the one identity (user_hr_info first, as before; sec_identity where it is empty)
create or replace function ms_participant_identity(p_mission uuid)
returns table (participant_id uuid, role text, user_id uuid, full_name text, personnel_code text, national_id text, birth_date date, phone text, job_title text, org_unit text, sort int)
language sql stable security definer set search_path = public as $$
  select p.id, p.role, p.user_id,
         case when p.user_id is null then p.full_name else coalesce(pr.full_name, '') end,
         case when p.user_id is null then p.personnel_code else coalesce(h.personnel_code, '') end,
         case when p.user_id is null then p.national_id else coalesce(nullif(h.national_id, ''), si.national_id, '') end,
         case when p.user_id is null then p.birth_date else coalesce(h.birth_date, si.birth_date) end,
         case when p.user_id is null then p.phone else coalesce(pr.phone, '') end,
         case when p.user_id is null then p.job_title else coalesce(pr.position_title, '') end,
         case when p.user_id is null then p.org_unit else coalesce(nullif(h.org_unit, ''), pr.organization, '') end,
         p.sort
    from ms_participants p
    left join profiles pr on pr.id = p.user_id
    left join user_hr_info h on h.user_id = p.user_id
    left join sec_identity si on si.user_id = p.user_id
   where p.mission_id = p_mission and ms_can_view(p_mission)
   order by p.role desc, p.sort, p.created_at;
$$;
revoke all on function ms_participant_identity(uuid) from public, anon;
grant execute on function ms_participant_identity(uuid) to authenticated;

-- the password reset: do the national id and birth date given belong to this account? (the server only)
create or replace function sec_identity_matches(p_user uuid, p_national text, p_birth date) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from sec_identity s
                  where s.user_id = p_user and s.national_id is not null and s.birth_date is not null
                    and s.national_id = translate(btrim(coalesce(p_national, '')), '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789')
                    and s.birth_date = p_birth);
$$;
revoke all on function sec_identity_matches(uuid, text, date) from public, anon, authenticated;

-- the reset page asks for them only when the admin keeps it on
create or replace function sec_reset_channels() returns jsonb
language sql stable security definer set search_path = public as $f$
  select jsonb_build_object('bale', s.otp_bale, 'sms', s.sms_enabled and coalesce((s.sms_uses ->> 'account_otp')::boolean, false), 'email', s.otp_email,
                            'identity', s.reset_identity)
    from sec_settings s where s.id = 1
$f$;
grant execute on function sec_reset_channels() to anon, authenticated;
