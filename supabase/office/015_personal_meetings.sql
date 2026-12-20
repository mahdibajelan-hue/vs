-- «جلسات من»: anyone with an account registers his own meeting (time, place, invitees); the invitations go out
-- by Bale (and SMS when the panel is on) the moment he saves it, and afterwards the minutes are drafted from it.
-- No confirmation by the executive's office. Office meetings stay as they were; the office's calendar, Google
-- sync, bell, daily brief and busy-time check read only office meetings.
-- Idempotent; no begin/commit (the server's auto-update wraps it). Rollback: supabase/execution/rollback/office_015_rollback.sql

alter table ofc_meetings add column if not exists scope text not null default 'office';
do $$ begin
  alter table ofc_meetings add constraint ofc_meetings_scope_chk check (scope in ('office', 'personal'));
exception when duplicate_object then null; end $$;
create index if not exists ofc_meetings_personal_idx on ofc_meetings (created_by, starts_at) where scope = 'personal';

-- the module's name
update rasta_modules set label_fa = 'سامانه هوشمند مدیریت دفاتر و صورت‌جلسات' where key = 'office';

-- -------------------------------------------------------------------------------------------- who sees a personal meeting
-- (definer: the meetings policy reads invites and the invites policy reads meetings; no policy loop)
create or replace function ofc_is_invited(p_meeting uuid) returns boolean
language sql stable security definer set search_path = public as $f$
  select auth.uid() is not null and exists (select 1 from ofc_invites i where i.meeting_id = p_meeting and i.user_id = auth.uid() and i.state <> 'removed')
$f$;
create or replace function ofc_owns_meeting(p_meeting uuid) returns boolean
language sql stable security definer set search_path = public as $f$
  select auth.uid() is not null and exists (select 1 from ofc_meetings m where m.id = p_meeting and m.scope = 'personal' and m.created_by = auth.uid())
$f$;
revoke execute on function ofc_is_invited(uuid), ofc_owns_meeting(uuid) from public, anon;
grant execute on function ofc_is_invited(uuid), ofc_owns_meeting(uuid) to authenticated;

drop policy if exists ofc_meetings_sel on ofc_meetings;
create policy ofc_meetings_sel on ofc_meetings for select to authenticated using (
  (scope = 'office' and ofc_role() is not null and (not confidential or ofc_role() in ('executive', 'admin') or created_by = auth.uid()))
  or (scope = 'personal' and (created_by = auth.uid() or auth.uid() in (chair_id, secretary_id) or ofc_is_invited(id))));
drop policy if exists ofc_meetings_ins on ofc_meetings;
create policy ofc_meetings_ins on ofc_meetings for insert to authenticated with check (
  (scope = 'office' and ofc_role() is not null) or (scope = 'personal' and created_by = auth.uid()));
drop policy if exists ofc_meetings_upd on ofc_meetings;
create policy ofc_meetings_upd on ofc_meetings for update to authenticated using (
  (scope = 'office' and ofc_role() is not null and (not confidential or ofc_role() in ('executive', 'admin') or created_by = auth.uid()))
  or (scope = 'personal' and created_by = auth.uid()))
  with check ((scope = 'office' and ofc_role() is not null) or (scope = 'personal' and created_by = auth.uid()));

drop policy if exists ofc_invites_sel_own on ofc_invites;
create policy ofc_invites_sel_own on ofc_invites for select to authenticated using (ofc_owns_meeting(meeting_id));

-- ------------------------------------------------------------------------------------------------------- the rules
create or replace function ofc_stamp() returns trigger language plpgsql set search_path = public as $f$
begin
  if ofc_role() is null and not ofc_is_system() then
    -- (nested: other office tables have no «scope» field)
    if tg_table_name <> 'ofc_meetings' then raise exception 'دسترسی به دفتر مجری طرح ندارید'; end if;
    if new.scope is distinct from 'personal' or coalesce(new.created_by, auth.uid()) is distinct from auth.uid() then
      raise exception 'دسترسی به دفتر مجری طرح ندارید';
    end if;
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now(); new.updated_by := auth.uid();
    new.created_by := old.created_by; new.created_at := old.created_at; new.code := old.code;
  end if;
  return new;
end $f$;

create or replace function ofc_meetings_rules() returns trigger language plpgsql set search_path = public as $f$
declare r text := ofc_role(); sys boolean := ofc_is_system(); boss boolean; can_confirm boolean; time_changed boolean;
begin
  -- a personal meeting: its organiser confirms, moves and cancels it himself; it never goes to the office's Google calendar
  if (tg_op = 'INSERT' and new.scope = 'personal') or (tg_op = 'UPDATE' and old.scope = 'personal') then
    if tg_op = 'UPDATE' then
      new.scope := 'personal';
      if old.status in ('cancelled', 'done') and (new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at) then
        raise exception 'جلسهٔ لغوشده یا برگزارشده جابه‌جا نمی‌شود';
      end if;
      new.original_starts_at := case when new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at
                                     then coalesce(old.original_starts_at, old.starts_at) else old.original_starts_at end;
      new.original_ends_at := case when new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at
                                   then coalesce(old.original_ends_at, old.ends_at) else old.original_ends_at end;
    else
      new.original_starts_at := null; new.original_ends_at := null;
    end if;
    new.pending_change := null; new.request_id := null; new.confidential := false;
    new.sync_state := 'local'; new.google_event_id := null; new.google_etag := null;
    return new;
  end if;
  if tg_op = 'UPDATE' then new.scope := old.scope; end if;
  boss := r in ('executive', 'admin') or sys;
  select boss or manager_can_confirm into can_confirm from ofc_settings where id = 1;
  if tg_op = 'INSERT' then
    if new.status = 'confirmed' and not coalesce(can_confirm, false) then new.status := 'pending'; end if;
    new.original_starts_at := null; new.original_ends_at := null; new.pending_change := null;
    if not sys then new.sync_state := 'local'; new.google_event_id := null; new.google_etag := null; end if;
    return new;
  end if;
  time_changed := new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at;
  if old.status = 'confirmed' and not boss and (time_changed or new.status = 'cancelled') then
    raise exception 'جلسهٔ تأییدشده را فقط مجری طرح جابه‌جا یا لغو می‌کند؛ درخواست تغییر ثبت کنید';
  end if;
  if new.status = 'confirmed' and old.status <> 'confirmed' and not can_confirm then
    raise exception 'تأیید جلسه با مجری طرح است';
  end if;
  if old.status in ('cancelled', 'done') and time_changed then
    raise exception 'جلسهٔ لغوشده یا برگزارشده جابه‌جا نمی‌شود';
  end if;
  if time_changed and old.status = 'confirmed' and not sys then
    if coalesce(btrim(new.change_reason), '') = '' or new.change_reason is not distinct from old.change_reason then
      raise exception 'برای جابه‌جایی جلسهٔ تأییدشده دلیل لازم است';
    end if;
  end if;
  if new.status = 'cancelled' and old.status = 'confirmed' and not sys
     and (coalesce(btrim(new.change_reason), '') = '' or new.change_reason is not distinct from old.change_reason) then
    raise exception 'برای لغو جلسهٔ تأییدشده دلیل لازم است';
  end if;
  if time_changed then
    new.original_starts_at := coalesce(old.original_starts_at, old.starts_at);
    new.original_ends_at := coalesce(old.original_ends_at, old.ends_at);
  else
    new.original_starts_at := old.original_starts_at; new.original_ends_at := old.original_ends_at;
  end if;
  if new.pending_change is distinct from old.pending_change and current_setting('ofc.change_rpc', true) is distinct from 'on' then
    new.pending_change := old.pending_change;
  end if;
  if not sys then
    new.google_event_id := old.google_event_id; new.google_etag := old.google_etag;
    if (new.title, new.location, new.online_link, new.starts_at, new.ends_at, new.all_day, new.status, new.confidential, new.agenda, new.participants)
       is distinct from (old.title, old.location, old.online_link, old.starts_at, old.ends_at, old.all_day, old.status, old.confidential, old.agenda, old.participants) then
      new.sync_state := 'pending';
    else
      new.sync_state := old.sync_state;
    end if;
  end if;
  return new;
end $f$;

-- a personal meeting moved or cancelled: its chair and secretary hear of it, not the office's staff
create or replace function ofc_meeting_staff_outbox() returns trigger language plpgsql security definer set search_path = public as $f$
declare moved boolean; cancelled boolean; who text;
begin
  if old.status not in ('pending', 'confirmed') then return new; end if;
  moved := new.status in ('pending', 'confirmed') and (new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at);
  cancelled := new.status = 'cancelled';
  if not (moved or cancelled) then return new; end if;
  select coalesce(nullif(p.full_name, ''), p.email) into who from profiles p where p.id = auth.uid();
  insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
  select 'stf-' || new.id || '-' || case when cancelled then 'cancel' else extract(epoch from new.starts_at)::bigint::text || '-' || extract(epoch from new.ends_at)::bigint::text end || '-' || l.chat_id,
         l.chat_id, case when cancelled then 'staff_meeting_cancelled' else 'staff_meeting_moved' end,
         jsonb_build_object('code', new.code, 'title', case when new.confidential then 'وقت محرمانه' else new.title end,
                            'old_starts_at', old.starts_at, 'old_ends_at', old.ends_at, 'starts_at', new.starts_at, 'ends_at', new.ends_at,
                            'location', new.location, 'status', new.status, 'reason', nullif(btrim(coalesce(new.change_reason, '')), ''), 'by', who)
    from ofc_bale_links l
   where (new.scope = 'office' and ofc_role_of(l.user_id) is not null)
      or (l.user_id in (new.chair_id, new.secretary_id) and l.user_id is distinct from auth.uid())
  on conflict (dedupe_key) do nothing;
  return new;
end $f$;

-- -------------------------------------------------------------------------------------------------- the invitations
create or replace function ofc_invites_set(p_meetings uuid[], p_list jsonb) returns integer
language plpgsql security definer set search_path = public as $f$
declare mid uuid; e jsonb; nm text; ph text; uid uuid; keep uuid[]; got uuid; n int := 0; m ofc_meetings; hon text; pos text; org_ text; fml boolean;
begin
  if auth.uid() is null then raise exception 'دسترسی ندارید'; end if;
  if jsonb_typeof(coalesce(p_list, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_list, '[]'::jsonb)) > 60 then raise exception 'فهرست مدعوین درست نیست (حداکثر ۶۰ نفر)'; end if;
  foreach mid in array coalesce(p_meetings, '{}') loop
    select * into m from ofc_meetings where id = mid;
    if not found then raise exception 'جلسه پیدا نشد'; end if;
    if m.scope = 'personal' then
      if m.created_by is distinct from auth.uid() then raise exception 'فقط برگزارکنندهٔ این جلسه مدعوین را تعیین می‌کند'; end if;
    elsif ofc_role() is null then raise exception 'دسترسی ندارید';
    elsif m.confidential and ofc_role() not in ('executive', 'admin') and m.created_by is distinct from auth.uid() then raise exception 'دسترسی به این جلسه ندارید';
    end if;
    keep := '{}';
    for e in select * from jsonb_array_elements(coalesce(p_list, '[]'::jsonb)) loop
      nm := left(btrim(coalesce(e->>'name', '')), 120);
      ph := ofc_norm_phone(e->>'phone');
      uid := nullif(e->>'user_id', '')::uuid;
      hon := nullif(btrim(coalesce(e->>'honorific', '')), '');
      pos := nullif(left(btrim(coalesce(e->>'position', '')), 160), '');
      org_ := nullif(left(btrim(coalesce(e->>'org', '')), 160), '');
      fml := coalesce((e->>'formal')::boolean, uid is null) and m.scope = 'office';
      if char_length(nm) < 2 then raise exception 'نام هر مدعو دست‌کم دو حرف باشد'; end if;
      if ph is not null and ph !~ '^\+?[0-9]{8,15}$' then raise exception 'شمارهٔ «%» درست نیست', nm; end if;
      if uid is null and ph is null then raise exception 'برای «%» شمارهٔ تلفن همراه (شمارهٔ بله) را بنویسید', nm; end if;
      select id into got from ofc_invites where meeting_id = mid and state <> 'removed'
        and ((uid is not null and user_id = uid) or (uid is null and user_id is null and phone = ph)) limit 1;
      if got is null then
        -- the office waits two minutes for the invitation card; a personal meeting has no card
        insert into ofc_invites (meeting_id, name, phone, user_id, honorific, position, org, formal, card_wait_until)
        values (mid, nm, ph, uid, hon, pos, org_, fml, case when m.scope = 'office' then now() + interval '2 minutes' end) returning id into got;
        n := n + 1;
      else
        update ofc_invites set name = nm, phone = coalesce(ph, phone), honorific = hon, position = pos, org = org_, formal = fml,
               card_path = case when name is distinct from nm or honorific is distinct from hon or position is distinct from pos then null else card_path end,
               card_wait_until = case when m.scope = 'office' and state <> 'sent' and (name is distinct from nm or honorific is distinct from hon or position is distinct from pos) then now() + interval '2 minutes' else card_wait_until end,
               state = case when state = 'no_bale' and ph is distinct from phone then 'waiting' else state end
         where id = got;
      end if;
      keep := keep || got;
    end loop;
    insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
    select 'inv-' || i.id || '-removed', i.chat_id, 'invite_cancelled',
           jsonb_build_object('name', i.name, 'title', m.title, 'starts_at', m.starts_at, 'removed', true)
      from ofc_invites i where i.meeting_id = mid and i.state = 'sent' and i.via = 'bale' and i.chat_id is not null and not (i.id = any (keep))
    on conflict (dedupe_key) do nothing;
    update ofc_invites set state = 'removed' where meeting_id = mid and state <> 'removed' and not (id = any (keep));
  end loop;
  return n;
end $f$;

-- the inviter of a personal meeting is its organiser (by name), not the executive's office
create or replace function ofc_queue_invites() returns integer language plpgsql security definer set search_path = public as $f$
declare r record; ch bigint; boss text; host text; n int := 0;
begin
  select coalesce(nullif(p.full_name, ''), 'مجری طرح') into boss from ofc_settings s left join profiles p on p.id = s.executive_id where s.id = 1;
  for r in
    select i, m, q.bale_chat_id as req_chat, coalesce(nullif(o.full_name, ''), o.email) as owner
      from ofc_invites i join ofc_meetings m on m.id = i.meeting_id left join ofc_requests q on q.id = m.request_id
      left join profiles o on o.id = m.created_by
     where i.state in ('waiting', 'no_bale') and m.status = 'confirmed' and m.ends_at > now()
       and not (i.card_path is null and i.card_wait_until is not null and i.card_wait_until > now())
  loop
    ch := ofc_invite_chat((r.i)::ofc_invites);
    if ch is null then
      if (r.i).state <> 'no_bale' then update ofc_invites set state = 'no_bale' where id = (r.i).id; end if;
      continue;
    end if;
    if r.req_chat is not null and r.req_chat = ch::text then
      update ofc_invites set state = 'sent', via = 'request', chat_id = ch, sent_at = now(), sent_for = (r.m).starts_at where id = (r.i).id;
      continue;
    end if;
    host := case when (r.m).scope = 'personal' then coalesce(r.owner, 'برگزارکنندهٔ جلسه') else boss end;
    insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
    values ('inv-' || (r.i).id || '-' || extract(epoch from (r.m).starts_at)::bigint, ch, 'invite',
            jsonb_build_object('id', (r.i).id, 'name', (r.i).name, 'honorific', (r.i).honorific, 'title', (r.m).title, 'starts_at', (r.m).starts_at, 'ends_at', (r.m).ends_at,
                               'all_day', (r.m).all_day, 'location', (r.m).location, 'link', (r.m).online_link, 'agenda', (r.m).agenda,
                               'mkind', (r.m).kind, 'mode', case when (r.m).kind = 'online' or ((r.m).online_link is not null and (r.m).location is null) then 'online' else 'in_person' end,
                               'host', host, 'personal', (r.m).scope = 'personal',
                               'chair', (r.m).chair, 'secretary', (r.m).secretary, 'card', (r.i).card_path))
    on conflict (dedupe_key) do nothing;
    update ofc_invites set state = 'sent', via = 'bale', chat_id = ch, sent_at = now(), sent_for = (r.m).starts_at where id = (r.i).id;
    n := n + 1;
  end loop;
  return n;
end $f$;

create or replace function ofc_bot_invite_reply(p_chat bigint, p_id uuid, p_yes boolean) returns text
language plpgsql security definer set search_path = public as $f$
declare i ofc_invites; m ofc_meetings;
begin
  select * into i from ofc_invites where id = p_id and chat_id = p_chat and state = 'sent';
  if not found then return 'این دعوت‌نامه دیگر معتبر نیست.'; end if;
  select * into m from ofc_meetings where id = i.meeting_id;
  if m.status <> 'confirmed' or m.ends_at < now() then return 'این جلسه دیگر برگزار نمی‌شود یا گذشته است.'; end if;
  update ofc_invites set reply = case when p_yes then 'yes' else 'no' end, replied_at = now() where id = i.id;
  return case when p_yes then '✅ حضور شما در جلسهٔ «' || m.title || '» ثبت شد. منتظر دیدارتان هستیم.'
              when m.scope = 'personal' then 'پاسخ شما به برگزارکنندهٔ جلسه اعلام شد.'
              else 'پاسخ شما به دفتر مجری طرح اعلام شد. اگر کسی را به جای خود معرفی می‌کنید، از «✉️ پیام به دفتر» بنویسید.' end;
end $f$;

-- SMS: a user invitee's phone comes from his profile; a removed invitee gets nothing; a personal meeting signs with its organiser
create or replace function ofc_sms_queue() returns integer language plpgsql security definer set search_path = public as $f$
declare s sec_settings; n int := 0; k int;
begin
  select * into s from sec_settings where id = 1;
  if not s.sms_enabled then return 0; end if;
  if coalesce((s.sms_uses ->> 'meeting_confirmed')::boolean, false) then
    insert into sms_outbox (kind, phone, meeting_id, payload, due_at, dedupe_key)
    select 'meeting_confirmed', coalesce(nullif(i.phone, ''), nullif(pp.phone, '')), m.id,
           jsonb_build_object('name', i.name, 'title', case when m.confidential then '' else m.title end, 'starts_at', m.starts_at, 'location', m.location,
                              'personal', m.scope = 'personal', 'host', case when m.scope = 'personal' then coalesce(nullif(o.full_name, ''), o.email) end),
           now(), 'smc-' || i.id || '-' || extract(epoch from m.starts_at)::bigint
      from ofc_meetings m join ofc_invites i on i.meeting_id = m.id
      left join profiles pp on pp.id = i.user_id left join profiles o on o.id = m.created_by
     where m.status = 'confirmed' and m.starts_at > now() + interval '15 minutes' and i.state <> 'removed'
       and coalesce(nullif(i.phone, ''), nullif(pp.phone, '')) is not null
    on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end if;
  if coalesce((s.sms_uses ->> 'meeting_reminder')::boolean, false) then
    insert into sms_outbox (kind, phone, meeting_id, payload, due_at, dedupe_key)
    select 'meeting_reminder', coalesce(nullif(i.phone, ''), nullif(pp.phone, '')), m.id,
           jsonb_build_object('name', i.name, 'title', case when m.confidential then '' else m.title end, 'starts_at', m.starts_at, 'location', m.location,
                              'personal', m.scope = 'personal', 'host', case when m.scope = 'personal' then coalesce(nullif(o.full_name, ''), o.email) end),
           m.starts_at - make_interval(mins => s.sms_reminder_minutes), 'smr-' || i.id || '-' || extract(epoch from m.starts_at)::bigint
      from ofc_meetings m join ofc_invites i on i.meeting_id = m.id
      left join profiles pp on pp.id = i.user_id left join profiles o on o.id = m.created_by
     where m.status = 'confirmed' and m.starts_at > now() and i.state <> 'removed'
       and coalesce(nullif(i.phone, ''), nullif(pp.phone, '')) is not null
       and m.starts_at - make_interval(mins => s.sms_reminder_minutes) > now() - interval '10 minutes'
    on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end if;
  return n;
end $f$;

-- minutes: the organiser of a personal meeting may write its minutes
create or replace function ofc_mn_can_create() returns boolean language sql stable security definer set search_path = public as $f$
  select auth.uid() is not null and (ofc_mn_is_office()
    or exists (select 1 from im_projects p where p.scope_level <> 'organization' and im_is_project_member(p.id))
    or exists (select 1 from ofc_meetings m where m.scope = 'personal' and m.created_by = auth.uid()))
$f$;

-- ------------------------------------------------------------------------- the office's own views read office meetings only
create or replace function ofc_busy(p_from timestamptz, p_to timestamptz)
returns table(id uuid, starts_at timestamptz, ends_at timestamptz, status text, confidential boolean, title text)
language sql stable security definer set search_path = public as $f$
  select m.id, m.starts_at, m.ends_at, m.status, m.confidential,
         case when m.confidential and ofc_role() not in ('executive', 'admin') and m.created_by is distinct from auth.uid() then 'وقت محرمانه' else m.title end
    from ofc_meetings m
   where ofc_role() is not null and m.scope = 'office' and m.status in ('pending', 'confirmed')
     and m.starts_at < p_to and m.ends_at > p_from
   order by m.starts_at
$f$;

create or replace function ofc_google_status() returns jsonb language sql stable security definer set search_path = public as $f$
  select case when ofc_role() is null then null else coalesce((select jsonb_build_object(
    'connected', g.refresh_token is not null, 'email', g.google_email, 'last_sync_at', g.last_sync_at, 'last_error', g.last_error,
    'last_result', g.last_result, 'connected_at', g.connected_at,
    'pending', (select count(*) from ofc_meetings where scope = 'office' and sync_state in ('local', 'pending', 'error') and ends_at > now() - interval '1 day'))
    from ofc_google g where g.id = 1), jsonb_build_object('connected', false)) end
$f$;

create or replace function ofc_directive_items(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $f$
declare v jsonb := '[]'::jsonb; r record; role text := ofc_role_of(p_user); s ofc_settings;
begin
  if role is null or role = 'admin' then return v; end if;
  select * into s from ofc_settings where id = 1;
  if role = 'manager' then
    for r in select id, code, title, starts_at from ofc_meetings
              where scope = 'office' and status in ('pending', 'confirmed') and brief_needed and not brief_received
                and starts_at > now() and starts_at <= now() + make_interval(hours => greatest(s.brief_hours, 1) + 22)
                and not confidential order by starts_at limit 20 loop
      v := v || jsonb_build_object('id', 'ofb-' || r.id, 'source', 'office', 'module', 'office',
        'severity', case when r.starts_at <= now() + make_interval(hours => greatest(s.brief_hours, 1)) then 'warn' else 'action' end, 'title', r.code,
        'body', 'خلاصهٔ موضوع و مستندات جلسه هنوز دریافت نشده: ' || r.title, 'recordId', r.id, 'at', now(), 'startsAt', r.starts_at);
    end loop;
  end if;
  for r in select id, code, title, starts_at, organizer, created_at from ofc_meetings
            where scope = 'office' and status = 'pending' and priority_class in ('crisis', 'ceo_ministry', 'committee') and starts_at > now()
              and created_at < now() - interval '1 day' order by starts_at limit 20 loop
    v := v || jsonb_build_object('id', 'ofv-' || r.id, 'source', 'office', 'module', 'office', 'severity', 'warn', 'title', r.code,
      'body', 'دعوت‌نامه تعیین تکلیف نشده: ' || r.title || coalesce(' — ' || nullif(r.organizer, ''), ''), 'recordId', r.id, 'at', r.created_at, 'startsAt', r.starts_at);
  end loop;
  return v;
end $f$;

create or replace function ofc_notifications_for(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $f$
declare
  v jsonb := '[]'::jsonb; r record; role text := ofc_role_of(p_user); s ofc_settings;
  now_ir timestamp := now() at time zone 'Asia/Tehran';
  mins int; bucket int; lbl text;
begin
  if role is null or role = 'admin' then return v; end if;
  select * into s from ofc_settings where id = 1;
  for r in select id, code, subject, requester_name, status, urgency, received_at, channel from ofc_requests
            where (role = 'manager' and status = 'new') or (role = 'executive' and status = 'awaiting_decision')
            order by received_at desc limit 40 loop
    v := v || jsonb_build_object('id', 'ofr-' || r.id || '-' || r.status, 'source', 'office', 'module', 'office',
      'severity', case when r.urgency = 'urgent' then 'warn' else 'action' end, 'title', r.code,
      'body', case when r.status = 'new' then 'درخواست تازه' || case when r.channel = 'bale' then ' (از بله)' else '' end || ' از ' || r.requester_name || ': ' || r.subject
                   else 'درخواست ملاقات منتظر تصمیم شما: ' || r.requester_name || ' — ' || r.subject end,
      'recordId', r.id, 'at', r.received_at);
  end loop;
  if role = 'executive' then
    for r in select id, code, title, starts_at, pending_change, updated_at from ofc_meetings
              where scope = 'office' and status in ('pending', 'confirmed') and starts_at > now() - interval '1 hour'
                and (status = 'pending' or pending_change is not null) order by starts_at limit 40 loop
      v := v || jsonb_build_object('id', 'ofp-' || r.id || '-' || coalesce(r.pending_change ->> 'at', 'p'), 'source', 'office', 'module', 'office',
        'severity', 'action', 'title', r.code,
        'body', case when r.pending_change is null then 'جلسه منتظر تأیید شما: ' || r.title
                     when r.pending_change ->> 'action' = 'cancel' then 'درخواست لغو جلسه: ' || r.title || ' — ' || (r.pending_change ->> 'reason')
                     else 'درخواست جابه‌جایی جلسه: ' || r.title || ' — ' || (r.pending_change ->> 'reason') end,
        'recordId', r.id, 'at', r.updated_at, 'startsAt', r.starts_at, 'proposedAt', r.pending_change ->> 'starts_at');
    end loop;
  end if;
  for r in select id, code, title, starts_at, status, location from ofc_meetings
            where scope = 'office' and status in ('pending', 'confirmed') and starts_at > now() and starts_at <= now() + make_interval(mins => (select max(x) from unnest(s.reminder_min) x))
              and (not confidential or role = 'executive')
            order by starts_at limit 40 loop
    mins := ceil(extract(epoch from r.starts_at - now()) / 60)::int;
    select min(x) into bucket from unnest(s.reminder_min) x where x >= mins;
    lbl := case when mins < 60 then mins || ' دقیقهٔ دیگر'
                when (r.starts_at at time zone 'Asia/Tehran')::date = now_ir::date then 'امروز ساعت ' || to_char(r.starts_at at time zone 'Asia/Tehran', 'HH24:MI')
                when (r.starts_at at time zone 'Asia/Tehran')::date = now_ir::date + 1 then 'فردا ساعت ' || to_char(r.starts_at at time zone 'Asia/Tehran', 'HH24:MI')
                else to_char(r.starts_at at time zone 'Asia/Tehran', 'HH24:MI') end;
    v := v || jsonb_build_object('id', 'ofm-' || r.id || '-' || bucket, 'source', 'office', 'module', 'office',
      'severity', case when mins <= 30 then 'warn' when mins <= 120 then 'action' else 'info' end, 'title', r.code,
      'body', 'جلسه ' || lbl || ': ' || r.title || coalesce(' — ' || nullif(r.location, ''), '') || case when r.status = 'pending' then ' (هنوز تأیید نشده)' else '' end,
      'recordId', r.id, 'at', now(), 'startsAt', r.starts_at);
  end loop;
  for r in select id, code, title, due_date, priority from ofc_items
            where status in ('open', 'in_progress', 'waiting') and due_date is not null and due_date <= now_ir::date + 2
            order by due_date limit 40 loop
    v := v || jsonb_build_object('id', 'ofi-' || r.id || '-' || case when r.due_date < now_ir::date then 'late' else 'near' end,
      'source', 'office', 'module', 'office',
      'severity', case when r.due_date < now_ir::date then 'warn' else 'action' end, 'title', r.code,
      'body', case when r.due_date < now_ir::date then 'مهلت گذشته (' || (now_ir::date - r.due_date) || ' روز): ' else 'مهلت نزدیک: ' end || r.title,
      'recordId', r.id, 'at', now());
  end loop;
  for r in select a.id, a.code, a.title, b.id b_id, b.title b_title, a.starts_at from ofc_meetings a join ofc_meetings b
              on b.id <> a.id and b.scope = 'office' and b.status in ('pending', 'confirmed') and a.status in ('pending', 'confirmed')
             and b.starts_at < a.ends_at + make_interval(mins => s.buffer_min) and b.ends_at + make_interval(mins => s.buffer_min) > a.starts_at
             and (b.starts_at, b.id) > (a.starts_at, a.id)
            where a.scope = 'office' and a.starts_at > now() and a.starts_at < now() + interval '14 days' and not a.all_day and not b.all_day
              and (role = 'executive' or (not a.confidential and not b.confidential))
            order by a.starts_at limit 20 loop
    v := v || jsonb_build_object('id', 'ofc-' || r.id || '-' || r.b_id, 'source', 'office', 'module', 'office',
      'severity', 'warn', 'title', r.code, 'body', 'تداخل زمانی: ' || r.title || ' با ' || r.b_title, 'recordId', r.id, 'at', r.starts_at);
  end loop;
  return v;
end $f$;

create or replace function ofc_queue_brief() returns integer language plpgsql security definer set search_path = public as $f$
declare
  s ofc_settings; n int := 0; k int; r record; now_ir timestamp := now() at time zone 'Asia/Tehran'; today date := (now() at time zone 'Asia/Tehran')::date;
  h int := extract(hour from now() at time zone 'Asia/Tehran'); rows jsonb; mission text; role text;
begin
  select * into s from ofc_settings where id = 1;
  if not s.bale_brief or not (extract(dow from now_ir)::int = any (s.work_days)) then return 0; end if;
  for r in select l.user_id, l.chat_id from ofc_bale_links l
            where l.user_id = s.executive_id or l.user_id = any (s.manager_ids) loop
    role := ofc_role_of(r.user_id);
    if h between 6 and 9 then
      select coalesce(jsonb_agg(jsonb_build_object('title', case when m.confidential and role <> 'executive' then 'وقت رزرو‌شده' else m.title end,
               'starts_at', m.starts_at, 'ends_at', m.ends_at, 'status', m.status, 'location', m.location, 'all_day', m.all_day, 'class', m.priority_class) order by m.starts_at), '[]'::jsonb)
        into rows from ofc_meetings m
       where m.scope = 'office' and m.status in ('pending', 'confirmed') and (m.starts_at at time zone 'Asia/Tehran')::date = today;
      select string_agg(coalesce(nullif(x.destination_city, ''), x.destination, x.code), '، ') into mission from ms_missions x
       where x.requester_id = s.executive_id and x.start_date <= today and x.end_date >= today
         and x.status in ('approved', 'ticket_request', 'ticketing', 'debrief', 'report_review', 'revision_requested', 'ready_for_claim', 'claimed');
      insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
      values ('brief-' || r.user_id || '-' || today, r.chat_id, 'day_brief', jsonb_build_object(
        'role', role, 'rows', rows, 'mission', mission,
        'awaiting', (select count(*) from ofc_requests where status = case when role = 'executive' then 'awaiting_decision' else 'new' end),
        'late_items', (select count(*) from ofc_items where status in ('open', 'in_progress', 'waiting') and due_date < today),
        'due_today', (select count(*) from ofc_items where status in ('open', 'in_progress', 'waiting') and due_date = today),
        'no_brief', (select count(*) from ofc_meetings where scope = 'office' and status in ('pending', 'confirmed') and brief_needed and not brief_received
                      and (starts_at at time zone 'Asia/Tehran')::date = today)))
      on conflict (dedupe_key) do nothing;
      get diagnostics k = row_count; n := n + k;
    elsif h between 16 and 18 and role = 'manager' then
      insert into ofc_outbox (dedupe_key, chat_id, kind, payload)
      values ('close-' || r.user_id || '-' || today, r.chat_id, 'day_close', jsonb_build_object(
        'open_requests', (select count(*) from ofc_requests where status in ('new', 'awaiting_decision')),
        'not_closed', (select count(*) from ofc_meetings where scope = 'office' and status = 'confirmed' and ends_at < now() and (starts_at at time zone 'Asia/Tehran')::date = today),
        'late_items', (select count(*) from ofc_items where status in ('open', 'in_progress', 'waiting') and due_date < today),
        'tomorrow', (select count(*) from ofc_meetings where scope = 'office' and status in ('pending', 'confirmed') and (starts_at at time zone 'Asia/Tehran')::date = today + 1),
        'tomorrow_pending', (select count(*) from ofc_meetings where scope = 'office' and status = 'pending' and (starts_at at time zone 'Asia/Tehran')::date = today + 1)))
      on conflict (dedupe_key) do nothing;
      get diagnostics k = row_count; n := n + k;
    end if;
  end loop;
  return n;
end $f$;

-- the invitee picker: everyone finds the system's users (their phone only for the office); the office's Bale contacts stay with the office
create or replace function ofc_invite_directory() returns table(user_id uuid, name text, phone text, note text, job text, org text)
language sql stable security definer set search_path = public as $f$
  select p.id, coalesce(nullif(p.full_name, ''), p.email), case when ofc_role() is not null then ofc_norm_phone(p.phone) end,
         nullif(concat_ws('، ', nullif(p.position_title, ''), nullif(p.organization, '')), ''),
         nullif(p.position_title, ''), nullif(p.organization, '')
    from profiles p where auth.uid() is not null and coalesce(p.account_status, 'active') = 'active'
  union all
  select null, c.profile->>'name', ofc_norm_phone(c.profile->>'phone'), nullif(concat_ws('، ', nullif(c.profile->>'org', ''), nullif(c.profile->>'role', '')), ''),
         nullif(c.profile->>'role', ''), nullif(c.profile->>'org', '')
    from ofc_bale_chats c where ofc_role() is not null and coalesce(c.profile->>'name', '') <> '' and coalesce(c.profile->>'phone', '') <> ''
$f$;
