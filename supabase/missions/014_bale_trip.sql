-- missions 014: the visit plan in Bale (trial).
--   ms_bale_inbox  what a traveller sends the mission bot during the trip (text, voice, photo, location, file) until it is
--                  attached to a station of the plan (its note, and the file as mission evidence) or set aside
--   ms_bale_sent   one morning brief / night summary per person, mission and day (so a timer that runs every minute
--                  never sends twice)
--   ms_bale_attach(inbox, item)   attach from the app (the team of the trip); the bot calls ms_bale_attach_core
-- Idempotent; no begin/commit of its own.

create table if not exists ms_bale_inbox (
  id bigserial primary key,
  mission_id uuid references ms_missions(id) on delete cascade,
  user_id uuid references profiles(id) on delete set null,
  chat_id bigint not null,
  kind text not null check (kind in ('text', 'voice', 'photo', 'location', 'document')),
  body text not null default '',
  file_path text,
  mime text not null default '',
  lat double precision,
  lng double precision,
  item_id uuid references ms_plan_items(id) on delete set null,
  evidence_id uuid references ms_evidence(id) on delete set null,
  status text not null default 'new' check (status in ('new', 'assigned', 'dismissed')),
  created_at timestamptz not null default now(),
  assigned_at timestamptz
);
create index if not exists idx_ms_bale_inbox_mission on ms_bale_inbox (mission_id, status);
alter table ms_bale_inbox enable row level security;
drop policy if exists ms_bale_inbox_sel on ms_bale_inbox;
create policy ms_bale_inbox_sel on ms_bale_inbox for select to authenticated
  using (user_id = auth.uid() or (mission_id is not null and (ms_can_view(mission_id) or ms_is_participant(mission_id))));
grant select on ms_bale_inbox to authenticated;

create table if not exists ms_bale_sent (
  mission_id uuid not null references ms_missions(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  kind text not null check (kind in ('morning', 'night')),
  day date not null,
  sent_at timestamptz not null default now(),
  primary key (mission_id, user_id, kind, day)
);
alter table ms_bale_sent enable row level security;
drop policy if exists ms_bale_sent_sel on ms_bale_sent;
create policy ms_bale_sent_sel on ms_bale_sent for select to authenticated using (ms_can_view(mission_id) or ms_is_participant(mission_id));
grant select on ms_bale_sent to authenticated;

-- one message → one station: a line at the top of the station's note («📱 ۱۴:۳۵ — …») and, for a photo / voice / file,
-- a row of mission evidence under that station's title
create or replace function ms_bale_attach_core(p_inbox bigint, p_item uuid, p_by uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare r ms_bale_inbox; it ms_plan_items; line text; ev uuid;
begin
  select * into r from ms_bale_inbox where id = p_inbox for update;
  if not found then raise exception 'inbox_not_found'; end if;
  select * into it from ms_plan_items where id = p_item;
  if not found or it.mission_id is distinct from r.mission_id then raise exception 'item_not_found'; end if;
  line := '📱 ' || to_char(r.created_at at time zone 'Asia/Tehran', 'HH24:MI') || ' — ' || case r.kind
    when 'text' then r.body
    when 'voice' then 'پیام صوتی' || case when r.body <> '' then ': ' || r.body else '' end
    when 'photo' then 'عکس' || case when r.body <> '' then ': ' || r.body else '' end
    when 'location' then 'موقعیت ' || round(r.lat::numeric, 5) || '، ' || round(r.lng::numeric, 5)
    else 'فایل' || case when r.body <> '' then ': ' || r.body else '' end end;
  update ms_plan_items set note = left(line || case when note <> '' then E'\n' || note else '' end, 4000), updated_at = now() where id = it.id;
  ev := r.evidence_id;
  if r.file_path is not null and ev is null then
    insert into ms_evidence (mission_id, topic_key, kind, title, note, file_path, mime, created_by)
    values (r.mission_id, 'evidence', case r.kind when 'photo' then 'photo' when 'voice' then 'voice' else 'file' end,
            left(it.title, 200), left(r.body, 2000), r.file_path, r.mime, coalesce(p_by, r.user_id))
    returning id into ev;
  end if;
  update ms_bale_inbox set item_id = it.id, evidence_id = ev, status = 'assigned', assigned_at = now() where id = r.id;
end $$;
revoke all on function ms_bale_attach_core(bigint, uuid, uuid) from public, anon, authenticated;
grant execute on function ms_bale_attach_core(bigint, uuid, uuid) to service_role;

create or replace function ms_bale_attach(p_inbox bigint, p_item uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare mid uuid;
begin
  select mission_id into mid from ms_bale_inbox where id = p_inbox;
  if mid is null or not ms_can_plan(mid) then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform ms_bale_attach_core(p_inbox, p_item, auth.uid());
end $$;
revoke all on function ms_bale_attach(bigint, uuid) from public, anon;
grant execute on function ms_bale_attach(bigint, uuid) to authenticated;

create or replace function ms_bale_dismiss(p_inbox bigint) returns void
language plpgsql volatile security definer set search_path = public as $$
declare mid uuid;
begin
  select mission_id into mid from ms_bale_inbox where id = p_inbox;
  if mid is null or not ms_can_plan(mid) then raise exception 'not_allowed' using errcode = '42501'; end if;
  update ms_bale_inbox set status = 'dismissed' where id = p_inbox and status = 'new';
end $$;
revoke all on function ms_bale_dismiss(bigint) from public, anon;
grant execute on function ms_bale_dismiss(bigint) to authenticated;
