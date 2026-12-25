-- execution/094: a transmittal goes out only from the hands of a named person, with his own one-time code, and carries his signature.
--   ex_tr_issuers      the persons named by the administrator for each project and register (basic / detailed design)
--   who may issue      the design consultant's (contractor's) project manager by position, and the persons on that list. Nobody else: until
--                      now any designer could while no project manager was named, and so could the administrator
--   how                Google Authenticator or SMS code every time (one check covers the next minutes), and a sample signature in the profile
--   ex_bd_signs.method how the signer was recognised, for the paper
-- Needs 082, 085, esign/001. Idempotent. Rollback: rollback/094_transmittal_issuers.sql
create table if not exists ex_tr_issuers (
  project_id uuid not null references master_projects(id) on delete cascade, stream text not null check (stream in ('basic', 'detail')), user_id uuid not null references profiles(id) on delete cascade,
  added_by uuid default auth.uid(), added_at timestamptz not null default now(), primary key (project_id, stream, user_id)
);
alter table ex_tr_issuers enable row level security;
revoke all on ex_tr_issuers from anon, authenticated; -- read and written through the functions below only
alter table ex_bd_signs add column if not exists method text;

create or replace function public.ex_tr_listed(p uuid, p_stream text) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from ex_tr_issuers where project_id = p and stream = p_stream and user_id = auth.uid())
$f$;
/* who can be named: the people who make the documents of that register, its managers and the system's administrators */
create or replace function public.ex_tr_pool(p uuid, p_stream text) returns table (id uuid, name text) language sql stable security definer set search_path to 'public' as $f$
  select x.id, x.name from ex_bd_side_people(p, 'designer') x where p_stream = 'basic' union select x.id, x.name from ex_dd_side_people(p, 'designer') x where p_stream = 'detail'
  union select f.id, coalesce(nullif(f.full_name, ''), 'کاربر') from profiles f where coalesce(f.account_status, 'active') = 'active' and (f.is_admin or exists (select 1 from ex_project_roles r where r.project_id = p and r.user_id = f.id and r.role = 'manager' and r.active))
$f$;
create or replace function public.ex_bd_may_transmit(p uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select ex_bd_can_write(p) and (ex_bd_holds(p, 'design_consultant_pm') or ex_tr_listed(p, 'basic'))
$f$;
/* the names, for the person who may not */
create or replace function public.ex_bd_issuers(p uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select coalesce(jsonb_agg(n order by n), '[]') from (select coalesce(nullif(f.full_name, ''), 'کاربر') n from profiles f where f.id in (select user_id from master_project_team where project_id = p and position_key = 'design_consultant_pm' union select user_id from ex_tr_issuers where project_id = p and stream = 'basic')) q
$f$;
revoke all on function public.ex_tr_listed(uuid, text), public.ex_tr_pool(uuid, text), public.ex_bd_issuers(uuid), public.ex_bd_may_transmit(uuid) from public, anon, authenticated;
grant execute on function public.ex_bd_may_transmit(uuid) to authenticated;

create or replace function public.ex_bd_put_sign(p_kind text, p_ref uuid, p_project uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare first text := case p_kind when 'tr_issue' then 'design_consultant_pm' else 'engineering_head' end;
begin
  insert into ex_bd_signs (kind, ref_id, project_id, user_id, name, title, image, method) values (p_kind, p_ref, p_project, auth.uid(), ex_bd_me(),
    coalesce((select coalesce(nullif(btrim(t.position_title), ''), u.title) from master_project_team t left join um_positions u on u.key = t.position_key where t.project_id = p_project and t.user_id = auth.uid() and t.position_key <> 'other' order by t.position_key <> first, u.sort limit 1), ''),
    (select image from user_signatures where user_id = auth.uid()), esg_step_up() ->> 'method') on conflict (kind, ref_id) do nothing;
end $f$;
create or replace function public.ex_bd_tr_steps() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    if not ex_bd_may_transmit(new.project_id) then raise exception 'شما صادرکنندهٔ مجاز ترانسمیتال این پروژه نیستید. اشخاص مجاز را مدیر سامانه در «مکاتبات ← تنظیمات» تعیین می‌کند.'; end if;
    if not exists (select 1 from user_signatures where user_id = auth.uid()) then raise exception 'نمونه‌امضای شما ثبت نشده است؛ آن را در پروفایل خود بارگذاری کنید تا روی ترانسمیتال درج شود.'; end if;
    if esg_step_up() is null then raise exception 'step_up_required'; end if; -- always a one-time code, whatever the general setting
    perform ex_bd_put_sign('tr_issue', new.id, new.project_id);
  elsif new.status is distinct from old.status and new.status in ('received', 'refused') then
    if not ex_bd_may_receive(new.project_id) then raise exception 'دریافت ترانسمیتال با رئیس مهندسی و طراحی پروژه است.'; end if;
    if new.status = 'received' then
      perform ex_bd_put_sign('tr_receive', new.id, new.project_id);
      perform ex_bd_route(c.id) from ex_eng_doc_cycles c where c.transmittal_id = new.id and c.result = 'pending';
    end if;
  end if;
  return new;
end $f$;
do $$ declare d text; a text; begin
  d := pg_get_functiondef('public.ex_bd_routing(uuid)'::regprocedure);
  if position('may_transmit' in d) = 0 then
    a := '''may_issue'', ex_bd_may_issue(p_project),'; if position(a in d) = 0 then raise exception 'ex_bd_routing is not the expected version'; end if;
    execute replace(d, a, a || ' ''may_transmit'', ex_bd_may_transmit(p_project), ''issuers'', ex_bd_issuers(p_project),');
  end if;
  d := pg_get_functiondef('public.ex_bd_paper_signs(uuid)'::regprocedure);
  if position('s.method' in d) = 0 then
    a := '''at'', s.at'; if position(a in d) = 0 then raise exception 'ex_bd_paper_signs is not the expected version'; end if;
    execute replace(d, a, a || ', ''method'', s.method');
  end if;
end $$;
select ex_bd_mirror();

-- ── the list, in the settings of the correspondence
create or replace function public.ex_tr_look(p_project uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare adm boolean := is_admin_user();
begin
  if not (adm or coalesce(ex_can_view(p_project), false)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return (select jsonb_object_agg(s.k, jsonb_build_object(
    'head', (select coalesce(jsonb_agg(distinct coalesce(nullif(f.full_name, ''), 'کاربر')), '[]') from master_project_team t join profiles f on f.id = t.user_id where t.project_id = p_project and t.position_key = s.head),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', i.user_id, 'name', coalesce(nullif(f.full_name, ''), 'کاربر'), 'has_sign', exists (select 1 from user_signatures u where u.user_id = i.user_id)) order by f.full_name), '[]') from ex_tr_issuers i join profiles f on f.id = i.user_id where i.project_id = p_project and i.stream = s.k),
    'pool', case when adm then (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'name', q.name) order by q.name), '[]') from ex_tr_pool(p_project, s.k) q) else '[]'::jsonb end))
    from (values ('basic', 'design_consultant_pm'), ('detail', 'contractor_pm')) s(k, head));
end $f$;
create or replace function public.ex_tr_save(p_project uuid, p_stream text, p_users uuid[]) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'admin_only' using errcode = '42501'; end if;
  if p_stream is null or p_stream not in ('basic', 'detail') then raise exception 'not_found'; end if;
  if exists (select 1 from unnest(p_users) u where not exists (select 1 from ex_tr_issuers i where i.project_id = p_project and i.stream = p_stream and i.user_id = u) and not exists (select 1 from ex_tr_pool(p_project, p_stream) q where q.id = u)) then raise exception 'person_not_in_project'; end if;
  delete from ex_tr_issuers where project_id = p_project and stream = p_stream and not user_id = any (coalesce(p_users, '{}'));
  insert into ex_tr_issuers (project_id, stream, user_id) select p_project, p_stream, u from unnest(p_users) u on conflict do nothing;
end $f$;
revoke all on function public.ex_tr_look(uuid), public.ex_tr_save(uuid, text, uuid[]) from public, anon;
grant execute on function public.ex_tr_look(uuid), public.ex_tr_save(uuid, text, uuid[]) to authenticated;
notify pgrst, 'reload schema';
