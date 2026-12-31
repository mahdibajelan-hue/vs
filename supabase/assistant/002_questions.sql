-- The managers' assistant, phase one: the count of questions and the person's own history.
--   asst_uses    per day, person, channel and tool: how many. Never the words of a question
--   asst_talks   the questions of a person and the first line of each answer: read and deleted by that person only, kept 90 days, and hidden from an
--                admin who looks through that person's eyes
--   asst_take    before a question: member? channel open? daily number left? · asst_use_look   the admin's numbers
-- The assistant reads with the person's own rights; these functions open nothing. Needs 001. Idempotent; no begin/commit. Undo: rollback/002_rollback.sql
create table if not exists asst_uses (
  day date not null, user_id uuid not null references profiles (id) on delete cascade, channel text not null, tool text not null,
  calls int not null default 0, last_at timestamptz not null default now(), primary key (day, user_id, channel, tool)
);
create table if not exists asst_talks (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references profiles (id) on delete cascade,
  at timestamptz not null default now(), q text not null check (length(q) between 1 and 500), lead text not null default '' check (length(lead) <= 1000)
);
create index if not exists asst_talks_mine on asst_talks (user_id, at desc);
alter table asst_uses enable row level security; alter table asst_talks enable row level security;
revoke all on asst_uses, asst_talks from public, anon, authenticated;
grant select, insert, delete on asst_talks to authenticated;
drop policy if exists asst_talks_own on asst_talks;
create policy asst_talks_own on asst_talks for all to authenticated using (user_id = (select auth.uid()) and not (select asst_viewing())) with check (user_id = (select auth.uid()) and (select asst_me()) is not null);

create or replace function asst_take(p_channel text, p_tool text) returns text language plpgsql security definer set search_path to 'public' as $f$
declare me jsonb := asst_me(); today date := (now() at time zone 'Asia/Tehran')::date; u uuid := auth.uid();
begin
  if me is null then return 'not_member'; end if;
  if p_channel not in ('text', 'voice') or not (me -> 'channels') ? p_channel then return 'channel_closed'; end if;
  -- two questions at one moment do not both take the last place
  perform pg_advisory_xact_lock(hashtext('asst_take'), hashtext(u::text));
  if (select coalesce(sum(calls), 0) from asst_uses where day = today and user_id = u) >= (me ->> 'day_max')::int then return 'limit_day'; end if;
  insert into asst_uses as a (day, user_id, channel, tool, calls) values (today, u, p_channel, case when p_tool ~ '^[a-z]{3,12}$' then p_tool else 'unknown' end, 1)
    on conflict (day, user_id, channel, tool) do update set calls = a.calls + 1, last_at = now();
  delete from asst_talks where user_id = u and at < now() - interval '90 days';
  return null;
end $f$;
create or replace function asst_use_look() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(x order by x.calls desc), '[]') from (
    select a.user_id as id, p.full_name as name, sum(a.calls) calls, coalesce(sum(a.calls) filter (where a.channel = 'voice'), 0) voice, coalesce(sum(a.calls) filter (where a.tool = 'unknown'), 0) lost,
           coalesce(sum(a.calls) filter (where a.day = (now() at time zone 'Asia/Tehran')::date), 0) today, max(a.last_at) last_at
      from asst_uses a join profiles p on p.id = a.user_id where a.day > (now() at time zone 'Asia/Tehran')::date - 30 group by 1, 2) x);
end $f$;
revoke all on function asst_take(text, text), asst_use_look() from public, anon;
grant execute on function asst_take(text, text), asst_use_look() to authenticated;
-- the assistant is one more part of the app whose model the admin chooses
do $$
begin
  if to_regclass('public.ai_choice') is not null then
    alter table ai_choice drop constraint if exists ai_choice_part_check;
    alter table ai_choice add constraint ai_choice_part_check check (part in ('letters', 'review', 'films', 'issues', 'missions', 'reports', 'execution', 'competency', 'minutes', 'assistant'));
  end if;
end $$;
notify pgrst, 'reload schema';
