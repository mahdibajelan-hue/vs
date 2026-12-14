-- rollback of supabase/office/005_bot_prep_contacts.sql: drop the new functions and put back the approval payload of 003
drop function if exists ofc_bot_contact_save(text, text, text, text, text);
drop function if exists ofc_bot_contacts();
drop function if exists ofc_queue_prep();
create or replace function ofc_request_outbox() returns trigger language plpgsql security definer set search_path = public as $f$
declare m ofc_meetings;
begin
  if new.bale_chat_id is null or new.status is not distinct from old.status then return new; end if;
  if new.status not in ('approved', 'rejected', 'referred', 'closed') then return new; end if;
  if new.status = 'closed' and coalesce(new.decision_note, '') like 'لغو توسط درخواست‌کننده%' then return new; end if;
  select * into m from ofc_meetings where id = new.meeting_id;
  insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
  values ('req-' || new.id || '-' || new.status, new.bale_chat_id::bigint, 'request_' || new.status,
          jsonb_build_object('code', new.code, 'subject', new.subject, 'note', new.decision_note, 'referred_to', new.referred_to,
                             'starts_at', m.starts_at, 'ends_at', m.ends_at, 'location', m.location, 'link', m.online_link, 'kind', new.kind))
  on conflict (dedupe_key) do nothing;
  return new;
end $f$;
