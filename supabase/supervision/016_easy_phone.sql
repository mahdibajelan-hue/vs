-- حضور و غیاب دستگاه نظارت — 016: a phone is connected with one tap.
-- Phones could not be registered: the Passkey key is kept by Google Password Manager or iCloud Keychain, which many phones
-- here cannot reach; a supervisor of two projects was told in the second that the phone belongs to somebody else; and
-- nobody told the head of supervision that a phone waits for approval.
-- • sv_devices.kind: 'key' = a key made by the phone's own browser that cannot be taken out of it (no Google, Apple or
--   fingerprint needed); 'passkey' = the phones registered before, which keep working.
-- • sv_settings.auto_first_phone: a person's first phone is active at once; every later one waits for the head.
-- • the head and the project manager get a line in the bell for every waiting phone.
-- Rollback: rollback/016_easy_phone.sql
alter table sv_devices add column if not exists kind text not null default 'passkey';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sv_devices_kind_ck') then alter table sv_devices add constraint sv_devices_kind_ck check (kind in ('passkey', 'key')); end if;
end $$;
alter table sv_settings add column if not exists auto_first_phone boolean not null default true;

-- the page of the supervisor: «none» where no phone was ever registered (it said «revoked»), and the state of each of their own phones
create or replace function sv_my_links() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('person_id', p.id, 'project_id', p.master_project_id, 'project_name', coalesce(nullif(m.short_name, ''), m.official_name),
         'full_name', p.full_name, 'role_title', p.role_title, 'shift_start', to_char(p.shift_start, 'HH24:MI'), 'shift_end', to_char(p.shift_end, 'HH24:MI'),
         'sites', (select count(*) from sv_sites s where s.master_project_id = p.master_project_id and s.active),
         'require_device', coalesce((select require_device from sv_settings st where st.master_project_id = p.master_project_id), false),
         'phones', (select coalesce(jsonb_object_agg(d.credential_id, d.status), '{}'::jsonb) from sv_devices d where d.person_id = p.id and d.user_id = p.user_id and d.kind = 'key'),
         'device_status', (select case when count(*) = 0 then 'none' when bool_or(d.status = 'active') then 'active' when bool_or(d.status = 'pending') then 'pending' else 'revoked' end
                             from sv_devices d where d.person_id = p.id)) order by m.official_name), '[]'::jsonb)
    from sv_people p join master_projects m on m.id = p.master_project_id
   where p.user_id = auth.uid() and p.active;
$$;

-- the bell: the lines of the module as before, and the phones that wait
do $$ begin
  if to_regprocedure('public.sv_notifications_base()') is null then alter function public.my_supervision_notifications() rename to sv_notifications_base; end if;
end $$;
create or replace function public.my_supervision_notifications() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_agg(jsonb_build_object('id', 'sv-phone-' || d.id, 'source', 'supervision', 'module', 'supervision', 'severity', 'warn',
           'title', 'گوشی تازهٔ ' || p.full_name || ' منتظر تأیید است',
           'body', coalesce(nullif(m.short_name, ''), m.official_name) || ': ' || coalesce(nullif(d.label, ''), 'گوشی') || ' — در «تنظیمات ← گوشی‌های ثبت‌شده» تأیید یا رد کنید.', 'at', d.created_at) order by d.created_at desc)
      from sv_devices d join sv_people p on p.id = d.person_id and p.active join master_projects m on m.id = d.master_project_id
     where auth.uid() is not null and d.status = 'pending'
       and (exists (select 1 from sv_people h where h.master_project_id = d.master_project_id and h.is_head and h.active and h.user_id = auth.uid())
         or exists (select 1 from master_project_team t where t.project_id = d.master_project_id and t.user_id = auth.uid() and t.position_key = 'project_manager'))), '[]'::jsonb)
    || coalesce(sv_notifications_base(), '[]'::jsonb);
$$;
revoke all on function public.sv_notifications_base() from public, anon, authenticated;
revoke all on function public.my_supervision_notifications() from public, anon;
grant execute on function public.my_supervision_notifications() to authenticated;
notify pgrst, 'reload schema';
