-- Trust center 008: one person — the executive of the plan who is also the system's administrator — may sign in the place of
-- another signer, to keep a turn from standing still or to try a whole cycle. It is never written as the other person's own
-- signature: the record, the paper and the public page say «… به نیابت از …», and the picture is the acting person's.
--   esg_proxy          one row, written once; nobody can change, pass on or delete it from the application
--   esg_signatures.on_behalf_of   whose turn was signed; user_id stays the person who really signed
-- Covers the turns of basic design statements and of minutes (chair and participants). Needs esign/001-007, execution/080.
-- Idempotent. Rollback: supabase/execution/rollback/esign_008_rollback.sql
create table if not exists esg_proxy (id int primary key default 1 check (id = 1), user_id uuid not null references profiles(id), at timestamptz not null default now());
alter table esg_proxy enable row level security;
revoke all on esg_proxy from anon, authenticated;
drop trigger if exists trg_esg_proxy_lock on esg_proxy;
create trigger trg_esg_proxy_lock before update or delete on esg_proxy for each row execute function esg_block_change();
create or replace function public.esg_proxy_fits(p_user uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from profiles p where p.id = p_user and p.is_admin and p.account_status = 'active') and exists (select 1 from master_project_team t where t.user_id = p_user and t.position_key = 'executive') $f$;
insert into esg_proxy (user_id) select max(id::text)::uuid from (select p.id from profiles p where esg_proxy_fits(p.id)) x having count(*) = 1 on conflict do nothing;
create or replace function public.esg_proxy_me() returns boolean language sql stable security definer set search_path to 'public' as $f$ select exists (select 1 from esg_proxy x where x.user_id = auth.uid() and esg_proxy_fits(x.user_id)) $f$;
/* only while nobody holds it, only by somebody who fits, once and for good */
create or replace function public.esg_proxy_claim() returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not esg_proxy_fits(auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  insert into esg_proxy (user_id) values (auth.uid());
  perform esg_log(null, null, 'proxy_set', jsonb_build_object('user', auth.uid()));
exception when unique_violation then raise exception 'این اختیار پیش‌تر ثبت شده است و واگذار نمی‌شود';
end $f$;
create or replace function public.esg_proxy_state() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('me', esg_proxy_me(), 'can_claim', not exists (select 1 from esg_proxy) and esg_proxy_fits(auth.uid()), 'name', (select coalesce(nullif(p.full_name, ''), p.email) from esg_proxy x join profiles p on p.id = x.user_id where is_admin_user())) $f$;
/* from here to the end of this transaction, the signature belongs to the turn of that person */
create or replace function public.esg_act_for(p_user uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if p_user is null or p_user = auth.uid() then perform set_config('esg.for', '', true); return; end if;
  if not esg_proxy_me() then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform set_config('esg.for', p_user::text, true);
end $f$;

alter table esg_signatures add column if not exists on_behalf_of uuid;
alter table ofc_minutes_people add column if not exists signed_by uuid;

-- basic design statements: the turn that stands may be signed by the proxy
create or replace function public.ex_bd_pending_signer(p_id uuid) returns uuid language sql stable security definer set search_path to 'public' as $f$
  select g.user_id from esg_signers g join ex_bd_statements s on s.id = p_id and s.status = 'submitted' where g.version_id = ex_bd_open_version(p_id) and g.state = 'pending' order by g.seq limit 1 $f$;
create or replace function public.ex_bd_may_sign_turn(p_id uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce(ex_bd_pending_signer(p_id) = auth.uid() or (ex_bd_pending_signer(p_id) is not null and esg_proxy_me()), false) $f$;

do $$ declare d text; a text; b text; begin
  d := pg_get_functiondef('public.esg_attest(uuid,text,text,boolean)'::regprocedure);
  if position('on_behalf_of' in d) = 0 then
    a := 'up jsonb; why text;'; if position(a in d) = 0 then raise exception 'esg_attest is not the expected version (1)'; end if;
    d := replace(d, a, 'up jsonb; why text; who uuid := coalesce(case when esg_proxy_me() then nullif(current_setting(''esg.for'', true), '''')::uuid end, auth.uid()); other text;');
    a := 'select * into sg from esg_signers where version_id = v.id and user_id = auth.uid();'; if position(a in d) = 0 then raise exception 'esg_attest is not the expected version (2)'; end if;
    d := replace(d, a, 'select * into sg from esg_signers where version_id = v.id and user_id = who;' || chr(10) || '  if who <> auth.uid() then select '' به نیابت از '' || coalesce(nullif(full_name, ''''), email) into other from profiles where id = who; end if;');
    a := 'consent_at, auth_method, auth_at, ip, user_agent, session_id, seal)'; if position(a in d) = 0 then raise exception 'esg_attest is not the expected version (3)'; end if;
    d := replace(d, a, 'consent_at, auth_method, auth_at, ip, user_agent, session_id, seal, on_behalf_of)');
    a := 'coalesce(nullif(p.full_name, ''''), p.email, ''''), sg.role_title'; if position(a in d) = 0 then raise exception 'esg_attest is not the expected version (4)'; end if;
    d := replace(d, a, 'coalesce(nullif(p.full_name, ''''), p.email, '''') || coalesce(other, ''''), sg.role_title');
    a := 'nullif(c ->> ''sid'', ''''), seal);'; if position(a in d) = 0 then raise exception 'esg_attest is not the expected version (5)'; end if;
    d := replace(d, a, 'nullif(c ->> ''sid'', ''''), seal, nullif(who, auth.uid()));');
    a := 'where version_id = v.id and user_id = auth.uid();' || chr(10) || '  perform esg_log'; if position(a in d) = 0 then raise exception 'esg_attest is not the expected version (6)'; end if;
    d := replace(d, a, 'where version_id = v.id and user_id = who;' || chr(10) || '  perform esg_log');
    a := 'jsonb_build_object(''signature'', sig_id,'; if position(a in d) = 0 then raise exception 'esg_attest is not the expected version (7)'; end if;
    d := replace(d, a, 'jsonb_build_object(''signature'', sig_id, ''on_behalf_of'', nullif(who, auth.uid()),');
    execute d;
  end if;
  d := pg_get_functiondef('public.ex_bd_statement_sign(uuid,text)'::regprocedure);
  if position('esg_act_for' in d) = 0 then
    a := 'if not ex_bd_my_sign_turn(p_id) then'; b := 'perform esg_attest(v,';
    if position(a in d) = 0 or position(b in d) = 0 then raise exception 'ex_bd_statement_sign is not the expected version'; end if;
    execute replace(replace(d, a, 'if not ex_bd_may_sign_turn(p_id) then'), b, 'perform esg_act_for(ex_bd_pending_signer(p_id)); ' || b);
  end if;
  d := pg_get_functiondef('public.esg_fin_subject(text,uuid)'::regprocedure);
  if position('ex_bd_may_sign_turn' in d) = 0 then
    a := 'not coalesce(ex_bd_my_sign_turn(p_id), false)'; b := 'select g.role_title into role from esg_signers g where g.version_id = ex_bd_open_version(p_id) and g.user_id = auth.uid();';
    if position(a in d) = 0 or position(b in d) = 0 then raise exception 'esg_fin_subject is not the expected version'; end if;
    execute replace(replace(d, a, 'not ex_bd_may_sign_turn(p_id)'), b, 'select g.role_title || case when g.user_id <> auth.uid() then '' (به نیابت از '' || coalesce(nullif(p.full_name, ''''), p.email) || '')'' else '''' end into role from esg_signers g join profiles p on p.id = g.user_id where g.version_id = ex_bd_open_version(p_id) and g.user_id = ex_bd_pending_signer(p_id);');
  end if;
  d := pg_get_functiondef('public.ex_bd_statement_signs(uuid,uuid)'::regprocedure);
  if position('ex_bd_may_sign_turn' in d) = 0 then
    a := '''my_turn'', ex_bd_my_sign_turn(s.id)';
    if position(a in d) = 0 or position('k.user_id = g.user_id' in d) = 0 or position('where u.user_id = g.user_id' in d) = 0 then raise exception 'ex_bd_statement_signs is not the expected version'; end if;
    d := replace(d, a, '''my_turn'', ex_bd_may_sign_turn(s.id), ''proxy'', ex_bd_may_sign_turn(s.id) and not ex_bd_my_sign_turn(s.id)');
    d := replace(replace(d, 'k.user_id = g.user_id', 'coalesce(k.on_behalf_of, k.user_id) = g.user_id'), 'where u.user_id = g.user_id', 'where u.user_id = k.user_id');
    execute d;
  end if;
  d := pg_get_functiondef('public.esg_seal_input(uuid)'::regprocedure);
  if position('on_behalf_of' in d) = 0 then
    if position('k.user_id = g.user_id' in d) = 0 then raise exception 'esg_seal_input is not the expected version'; end if;
    execute replace(d, 'k.user_id = g.user_id', 'k.user_id = coalesce(g.on_behalf_of, g.user_id)');
  end if;
  -- minutes: the chair's decision
  d := pg_get_functiondef('public.ofc_mn_chair_decide(uuid,boolean,text)'::regprocedure);
  if position('esg_act_for' in d) = 0 then
    a := 'if auth.uid() is distinct from m.chair_id then raise exception ''تأیید یا برگشت فقط با خود رئیس جلسه است''; end if;';
    if position(a in d) = 0 then raise exception 'ofc_mn_chair_decide is not the expected version'; end if;
    execute replace(d, a, 'if auth.uid() is distinct from m.chair_id then' || chr(10) || '    if not esg_proxy_me() then raise exception ''تأیید یا برگشت فقط با خود رئیس جلسه است''; end if;' || chr(10) || '    perform esg_act_for(m.chair_id);' || chr(10) || '  end if;');
  end if;
end $$;
/* a participant's turn, by the proxy */
create or replace function public.ofc_mn_sign_for(p_minutes uuid, p_user uuid, p_note text default null) returns void language plpgsql security definer set search_path to 'public' as $f$
declare m ofc_minutes; pid uuid;
begin
  if not esg_proxy_me() then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform sec_require_step_up();
  select * into m from ofc_minutes where id = p_minutes;
  if not found or m.deleted_at is not null or m.status <> 'signing' then raise exception 'این صورت‌جلسه در مرحلهٔ تأیید شرکت‌کنندگان نیست'; end if;
  select id into pid from ofc_minutes_people where minutes_id = m.id and user_id = p_user and sign_state = 'pending' for update;
  if pid is null then raise exception 'امضای این فرد در انتظار نیست'; end if;
  perform esg_act_for(p_user);
  perform esg_consent_for(m.id);
  perform set_config('ofc.mn_rpc', 'on', true);
  update ofc_minutes_people set sign_state = 'approved', sign_note = nullif(btrim(coalesce(p_note, '')), ''), signed_at = now(), signed_version = m.version, signed_by = auth.uid() where id = pid;
  perform ofc_mn_step(m.id, 'participant', 'approved', concat_ws(' — ', (select 'به نیابت از ' || coalesce(nullif(full_name, ''), email) from profiles where id = p_user), nullif(btrim(coalesce(p_note, '')), '')));
  perform set_config('ofc.mn_rpc', 'off', true);
end $f$;
/* the acting person's consent to the open version of the minutes */
create or replace function public.esg_consent_for(p_minutes uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare v esg_versions;
begin
  if not esg_proxy_me() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select v2.* into v from esg_documents d join esg_versions v2 on v2.document_id = d.id where d.source_table = 'ofc_minutes' and d.source_id = p_minutes and v2.status = 'signing' order by v2.version desc limit 1;
  if v.id is not null then perform esg_log(v.document_id, v.id, 'consent', jsonb_build_object('content_sha256', v.content_sha256, 'proxy', true)); end if;
end $f$;
-- a working print never shows the picture of somebody who did not sign himself
create or replace function public.ofc_mn_signatures(p_minutes uuid) returns table (user_id uuid, image text) language sql stable security definer set search_path to 'public' as $f$
  select p.user_id, s.image
    from ofc_minutes m
    join ofc_minutes_people p on p.minutes_id = m.id and p.user_id is not null
    join user_signatures s on s.user_id = p.user_id
   where m.id = p_minutes and ofc_mn_can_see(m.id) and m.deleted_at is null and p.signed_by is null
     and (p.sign_state = 'approved' or (p.user_id = m.chair_id and m.status in ('signing', 'final')))
     and not exists (select 1 from esg_documents d join esg_versions v on v.document_id = d.id and v.version = d.current_version join esg_signatures g on g.version_id = v.id where d.source_table = 'ofc_minutes' and d.source_id = m.id and g.on_behalf_of = p.user_id) $f$;
do $$ declare s text; begin
  foreach s in array array['esg_proxy_fits(uuid)', 'esg_proxy_me()', 'esg_proxy_claim()', 'esg_proxy_state()', 'esg_act_for(uuid)', 'ex_bd_pending_signer(uuid)', 'ex_bd_may_sign_turn(uuid)', 'ofc_mn_sign_for(uuid,uuid,text)', 'esg_consent_for(uuid)'] loop execute format('revoke all on function public.%s from public, anon, authenticated', s); end loop;
  foreach s in array array['esg_proxy_claim()', 'esg_proxy_state()', 'ofc_mn_sign_for(uuid,uuid,text)'] loop execute format('grant execute on function public.%s to authenticated', s); end loop;
end $$;
notify pgrst, 'reload schema';
