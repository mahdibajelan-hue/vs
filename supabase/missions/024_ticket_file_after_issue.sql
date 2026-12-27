-- The ticket's file can be added or replaced after the travel cards are issued.
-- 1) adding only the file (no date, price or number changed) does not revoke the signatures of the claim
-- 2) a system admin, who may already write tickets, may upload the file too
create or replace function ms_revoke_signatures_on_change() returns trigger language plpgsql security definer set search_path = public as $$
declare v_mission uuid;
begin
  v_mission := case when tg_op = 'DELETE' then old.mission_id else new.mission_id end;
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'updated_at' - 'updated_by') = (to_jsonb(old) - 'updated_at' - 'updated_by') then return new; end if;
  if tg_table_name = 'ms_tickets' and tg_op = 'UPDATE'
     and (to_jsonb(new) - 'file_path' - 'updated_at' - 'updated_by') = (to_jsonb(old) - 'file_path' - 'updated_at' - 'updated_by') then
    return new;
  end if;
  if tg_table_name = 'ms_allowances' and tg_op = 'UPDATE'
     and (to_jsonb(new) - 'status' - 'approved_by' - 'approved_at' - 'updated_at' - 'updated_by') = (to_jsonb(old) - 'status' - 'approved_by' - 'approved_at' - 'updated_at' - 'updated_by') then
    return new;
  end if;
  update ms_form_signatures s set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'تغییر اطلاعات پس از امضا'
   where s.mission_id = v_mission and s.revoked_at is null
     and (s.doc = 'claim'
          or (tg_table_name in ('ms_participants', 'ms_legs') and s.doc = 'ticket'
              and exists (select 1 from ms_ticket_requests r where r.id = s.request_id and r.status = 'awaiting_signatures')));
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function ms_revoke_signatures_on_change() from public, anon, authenticated;

drop policy if exists ms_tickets_obj_write on storage.objects;
create policy ms_tickets_obj_write on storage.objects for insert to authenticated with check (bucket_id = 'ms-tickets' and (ms_is_support() or is_admin_user()));
