-- The managers' assistant, phase zero: the nightly record of every project, and who may use the assistant.
--   asst_sheets        one row per project, day and domain: the figures of that day with their date, formula and source, counted by the server with the
--                      code of the report pages themselves (functions/farin-night). Written by the server only; read by whoever may read that domain.
--   asst_nights        how each project's recording went
--   asst_members       the people who may use the assistant, name by name: domains, channels, daily limit, end date, reason. A system admin is no exception.
--   asst_member_log    every change of that list
-- Nothing existing is changed but four read functions, which now also answer the server's own nightly reading.
-- Idempotent; no begin/commit. Undo: rollback/001_rollback.sql
create or replace function asst_server() returns boolean language sql stable set search_path to 'public' as $f$ select coalesce(auth.role(), '') = 'service_role' $f$;

create table if not exists asst_sheets (
  project_id uuid not null references master_projects (id) on delete cascade,
  day date not null,
  domain text not null check (domain in ('project', 'finance', 'risk', 'issues', 'execution', 'quality', 'supply')),
  facts jsonb not null,
  made_at timestamptz not null default now(),
  primary key (project_id, day, domain)
);
create table if not exists asst_nights (
  project_id uuid not null references master_projects (id) on delete cascade,
  day date not null,
  state text not null default 'running' check (state in ('running', 'done', 'partial', 'failed')),
  tries int not null default 1,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  note text,
  primary key (project_id, day)
);
create table if not exists asst_members (
  user_id uuid primary key references profiles (id) on delete cascade,
  domains text[] not null default '{project}',
  channels text[] not null default '{text}',
  day_max int not null default 40 check (day_max between 1 and 500),
  until date,
  reason text not null,
  by_user uuid default auth.uid(),
  at timestamptz not null default now()
);
create table if not exists asst_member_log (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  action text not null check (action in ('added', 'changed', 'removed')),
  detail jsonb not null,
  by_user uuid default auth.uid(),
  at timestamptz not null default now()
);
create index if not exists asst_member_log_user on asst_member_log (user_id, at desc);
alter table asst_sheets enable row level security; alter table asst_nights enable row level security;
alter table asst_members enable row level security; alter table asst_member_log enable row level security;
revoke all on asst_sheets, asst_nights, asst_members, asst_member_log from public, anon, authenticated;
grant select on asst_sheets to authenticated;
grant all on asst_sheets, asst_nights to service_role;

-- a domain of a project is read by whoever may read the records it was counted from. The whole list is made once per question (not row by row)
create or replace function asst_open() returns table (project_id uuid, domain text) language sql stable security definer set search_path to 'public' as $f$
  with me as materialized (select is_admin_user() adm, app_module_open('finance') and my_module_any('{finance,statements,executive}') fin, app_module_open('risk') risk, app_module_open('issues') iss,
      app_module_open('execution') ex, app_module_open('weldqc') qc, app_module_open('material') and my_module_any('{material,execution,statements}') mat, um_by_table('material') bt where auth.uid() is not null),
    p as materialized (select m.id, m.id in (select my_projects()) mine, case when me.ex or me.qc then ex_can_view(m.id) else false end site from master_projects m, me)
  select p.id, d.k from p, me, lateral (values
    ('project', p.mine), ('finance', me.fin and p.mine), ('risk', me.risk and (me.adm or rm_sees(p.id))), ('issues', me.iss and (me.adm or im_sees(p.id))),
    ('execution', me.ex and p.site), ('quality', me.qc and p.site),
    ('supply', me.mat and p.mine and (not me.bt or um_may(p.id, 'material', 'v') or um_may(p.id, 'statements', 'v')))) d(k, may) where d.may $f$;
drop policy if exists asst_sheets_read on asst_sheets;
create policy asst_sheets_read on asst_sheets for select to authenticated using ((project_id, domain) in (select o.project_id, o.domain from asst_open() o));

-- the server takes the next projects that have no complete record today (from one o'clock at night; a server that was off then goes on in the morning)
create or replace function asst_night_next(p_limit int default 1, p_only uuid[] default null) returns setof uuid language plpgsql security definer set search_path to 'public' as $f$
declare today date := (now() at time zone 'Asia/Tehran')::date;
begin
  if not asst_server() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_only is null and extract(hour from now() at time zone 'Asia/Tehran') < 1 then return; end if;
  return query
    insert into asst_nights as n (project_id, day)
    select m.id, today from master_projects m left join asst_nights x on x.project_id = m.id and x.day = today
     where (p_only is null or m.id = any (p_only))
       and (x.project_id is null or (x.state <> 'done' and x.tries < 3 and x.started_at < now() - interval '10 minutes'))
     order by x.project_id is not null, m.id limit greatest(p_limit, 1)
    on conflict (project_id, day) do update set state = 'running', tries = n.tries + 1, started_at = now(), ended_at = null
      where n.state <> 'done' and n.tries < 3 and n.started_at < now() - interval '10 minutes'
    returning n.project_id;
end $f$;

-- the last record of each project a person may see, and how the nights went (admins)
create or replace function asst_nights_look() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', coalesce(nullif(m.short_name, ''), m.official_name), 'day', n.day, 'state', n.state, 'tries', n.tries, 'at', n.ended_at, 'note', n.note,
      'days', (select count(*) from asst_nights k where k.project_id = m.id and k.day > (now() at time zone 'Asia/Tehran')::date - 30 and k.state in ('done', 'partial'))) order by m.official_name), '[]')
    from master_projects m left join lateral (select * from asst_nights k where k.project_id = m.id order by k.day desc limit 1) n on true);
end $f$;

-- ── members ──
create or replace function asst_members_look() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'members', (select coalesce(jsonb_agg(jsonb_build_object('id', a.user_id, 'name', p.full_name, 'title', coalesce(p.position_title, ''), 'domains', a.domains, 'channels', a.channels, 'day_max', a.day_max, 'until', a.until,
        'reason', a.reason, 'by', b.full_name, 'at', a.at) order by p.full_name), '[]') from asst_members a join profiles p on p.id = a.user_id left join profiles b on b.id = a.by_user),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'title', coalesce(p.position_title, '')) order by p.full_name), '[]')
        from profiles p where p.deleted_at is null and p.account_status = 'active' and not exists (select 1 from asst_members a where a.user_id = p.id)),
    'log', (select coalesce(jsonb_agg(x), '[]') from (select p.full_name as name, l.action, l.detail, b.full_name as by, l.at from asst_member_log l left join profiles p on p.id = l.user_id left join profiles b on b.id = l.by_user order by l.at desc limit 20) x));
end $f$;
create or replace function asst_member_save(p_user uuid, p_domains text[], p_channels text[], p_day_max int, p_until date, p_reason text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare had boolean := exists (select 1 from asst_members where user_id = p_user); d text[]; c text[];
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not exists (select 1 from profiles where id = p_user and deleted_at is null) then raise exception 'no_such_person'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;
  if p_until is not null and p_until < (now() at time zone 'Asia/Tehran')::date then raise exception 'until_is_past'; end if;
  select coalesce(array_agg(distinct x), '{}') into d from unnest(p_domains) x where x in ('project', 'finance', 'risk', 'office', 'documents');
  select coalesce(array_agg(distinct x), '{}') into c from unnest(p_channels) x where x in ('text', 'voice', 'neda');
  if cardinality(d) = 0 then raise exception 'domain_required'; end if;
  if cardinality(c) = 0 then raise exception 'channel_required'; end if;
  insert into asst_members (user_id, domains, channels, day_max, until, reason) values (p_user, d, c, coalesce(p_day_max, 40), p_until, trim(p_reason))
  on conflict (user_id) do update set domains = excluded.domains, channels = excluded.channels, day_max = excluded.day_max, until = excluded.until, reason = excluded.reason, by_user = auth.uid(), at = now();
  insert into asst_member_log (user_id, action, detail) values (p_user, case when had then 'changed' else 'added' end,
    jsonb_build_object('domains', d, 'channels', c, 'day_max', coalesce(p_day_max, 40), 'until', p_until, 'reason', trim(p_reason)));
end $f$;
create or replace function asst_member_remove(p_user uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  delete from asst_members where user_id = p_user;
  if found then insert into asst_member_log (user_id, action, detail) values (p_user, 'removed', '{}'); end if;
end $f$;
-- «am I a member, and for what»: no exception for system admins; nobody is a member while an admin looks through someone else's eyes
create or replace function asst_viewing() returns boolean language sql stable set search_path to 'public' as $f$
  select coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-view-as', '') <> '' $f$;
create or replace function asst_me() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('domains', a.domains, 'channels', a.channels, 'day_max', a.day_max, 'until', a.until, 'reason', a.reason, 'by', b.full_name, 'at', a.at)
    from asst_members a join profiles p on p.id = a.user_id left join profiles b on b.id = a.by_user
   where a.user_id = auth.uid() and not asst_viewing() and p.deleted_at is null and p.account_status = 'active'
     and (a.until is null or a.until >= (now() at time zone 'Asia/Tehran')::date) $f$;

revoke all on function asst_server(), asst_open(), asst_night_next(int, uuid[]), asst_nights_look(), asst_members_look(), asst_member_save(uuid, text[], text[], int, date, text), asst_member_remove(uuid), asst_viewing(), asst_me() from public, anon;
grant execute on function asst_server(), asst_night_next(int, uuid[]) to service_role;
grant execute on function asst_server(), asst_open(), asst_nights_look(), asst_members_look(), asst_member_save(uuid, text[], text[], int, date, text), asst_member_remove(uuid), asst_viewing(), asst_me() to authenticated;
revoke execute on function asst_night_next(int, uuid[]) from authenticated;

-- ── the four reads of the engine that ask who the reader is: the server's own reading is let through ──
-- (their present text is kept and only the condition is widened, so a later version of them is not undone)
do $$
declare r record; f oid; src text;
begin
  for r in select * from (values
    ('ph_extra_counts', 'where rasta_user_can_access_master_project(p)', 'where (asst_server() or rasta_user_can_access_master_project(p))'),
    ('fin_land_summary', 'if not la_can_view(p_project)', 'if not asst_server() and not la_can_view(p_project)'),
    ('ex_bd_rules', 'where ex_can_view(c.project_id)', 'where (asst_server() or ex_can_view(c.project_id))'),
    ('wq_weld_lines', 'if auth.uid() is null or', 'if not asst_server() and (auth.uid() is null or')) v(name, a, b)
  loop
    select p.oid into f from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.name;
    if f is null then continue; end if;
    src := pg_get_functiondef(f);
    if position('asst_server()' in src) > 0 then continue; end if;
    if position(r.a in src) = 0 then raise notice 'assistant 001: % has another form; left as it is', r.name; continue; end if;
    src := replace(src, r.a, r.b);
    if r.name = 'wq_weld_lines' then src := replace(src, 'coalesce(ex_can_view(p_project), false) then', 'coalesce(ex_can_view(p_project), false)) then'); end if;
    execute src;
  end loop;
end $$;
notify pgrst, 'reload schema';
