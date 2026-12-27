do $$ begin
  if to_regprocedure('public.sv_notifications_base()') is not null then
    drop function if exists public.my_supervision_notifications();
    alter function public.sv_notifications_base() rename to my_supervision_notifications;
    grant execute on function public.my_supervision_notifications() to authenticated;
  end if;
end $$;
-- phones connected with the browser key cannot be used by the older function: their owners register again
update sv_devices set status = 'revoked', decide_note = 'بازگشت به روش قبلی' where kind = 'key' and status <> 'revoked';
alter table sv_settings drop column if exists auto_first_phone;
notify pgrst, 'reload schema';
