-- rollback of supabase/office/006_meeting_invites.sql: drop the invitations and put back the 002/005 versions of the triggers and queue
drop function if exists ofc_bot_invite_reply(bigint, uuid, boolean);
drop function if exists ofc_bot_invite_claim(text, bigint, text);
drop function if exists ofc_queue_invites();
drop function if exists ofc_invite_directory();
drop function if exists ofc_invites_set(uuid[], jsonb);
drop function if exists ofc_invite_chat(ofc_invites);
drop table if exists ofc_invites;
drop function if exists ofc_norm_phone(text);
create or replace function ofc_meeting_outbox() returns trigger language plpgsql security definer set search_path = public as $f$
declare q ofc_requests;
begin
  if new.request_id is null or old.status <> 'confirmed' then return new; end if;
  select * into q from ofc_requests where id = new.request_id;
  if q.bale_chat_id is null then return new; end if;
  if new.status = 'cancelled' then
    insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
    values ('mtg-' || new.id || '-cancel', q.bale_chat_id::bigint, 'meeting_cancelled', jsonb_build_object('code', q.code, 'subject', q.subject, 'starts_at', old.starts_at))
    on conflict (dedupe_key) do nothing;
  elsif new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at then
    insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
    values ('mtg-' || new.id || '-' || extract(epoch from new.starts_at)::bigint, q.bale_chat_id::bigint, 'meeting_moved',
            jsonb_build_object('code', q.code, 'subject', q.subject, 'starts_at', new.starts_at, 'ends_at', new.ends_at, 'location', new.location, 'link', new.online_link))
    on conflict (dedupe_key) do nothing;
  end if;
  return new;
end $f$;
create or replace function ofc_queue_prep() returns int language plpgsql security definer set search_path = public as $f$
declare n int;
begin
  if extract(hour from now() at time zone 'Asia/Tehran') not between 7 and 20 then return 0; end if;
  insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
  select 'prep-' || m.id || '-' || extract(epoch from m.starts_at)::bigint, q.bale_chat_id::bigint, 'meeting_prep',
         jsonb_build_object('code', q.code, 'subject', q.subject, 'starts_at', m.starts_at, 'ends_at', m.ends_at, 'location', m.location,
                            'link', m.online_link, 'mkind', m.kind, 'mode', case when q.kind = 'call_back' then 'phone' else q.meeting_mode end)
    from ofc_meetings m join ofc_requests q on q.id = m.request_id
   where m.status = 'confirmed' and q.bale_chat_id is not null and q.bale_chat_id ~ '^-?[0-9]+$'
     and m.starts_at between now() + interval '1 hour' and now() + interval '26 hours'
     and not exists (select 1 from ofc_outbox o where o.dedupe_key = 'req-' || q.id || '-approved' and o.created_at > m.starts_at - interval '26 hours')
  on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $f$;
