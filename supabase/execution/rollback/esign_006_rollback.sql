-- Undo supabase/esign/006: financial signatures ask for the phone key again.
CREATE OR REPLACE FUNCTION public.esg_level_detail(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s sec_settings; p profiles; idn sec_identity; e esg_enrollment; r esg_id_reviews;
        linked boolean; contact boolean; ident boolean; totp boolean; otp boolean; two boolean; commit_ok boolean; sample boolean;
        dev_active int; dev_pending int; review boolean; l1 boolean; l2 boolean; l3 boolean; lvl int; req int;
begin
  select * into s from sec_settings where id = 1;
  select * into p from profiles where id = p_user;
  if p.id is null then return null; end if;
  select * into idn from sec_identity where user_id = p_user;
  select * into e from esg_enrollment where user_id = p_user;
  select * into r from esg_id_reviews where user_id = p_user and revoked_at is null order by verified_at desc limit 1;
  linked := to_regclass('public.ms_bale_links') is not null and exists (select 1 from ms_bale_links l where l.user_id = p_user);
  contact := p.phone_verified_at is not null or (p.bale_verified_at is not null and linked);
  ident := sec_national_id_ok(idn.national_id) and idn.birth_date is not null;
  totp := exists (select 1 from auth.mfa_factors f where f.user_id = p_user and f.status = 'verified' and f.factor_type = 'totp');
  otp := (s.sms_enabled and coalesce((s.sms_uses ->> 'sign_otp')::boolean, false) and 'sms' = any (s.sign_methods) and p.phone_verified_at is not null);
  two := totp or otp;
  commit_ok := e.user_id is not null and e.status = 'active';
  sample := exists (select 1 from user_signatures u where u.user_id = p_user);
  select count(*) filter (where status = 'active'), count(*) filter (where status = 'pending') into dev_active, dev_pending from esg_devices where user_id = p_user and kind = 'phone';
  review := r.id is not null and r.expires_at > now();
  l1 := coalesce(p.account_status, 'active') = 'active' and contact;
  l2 := l1 and ident and two and commit_ok and sample;
  l3 := l2 and dev_active > 0 and review;
  lvl := case when l3 then 3 when l2 then 2 when l1 then 1 else 0 end;
  req := esg_required_level(p_user);
  return jsonb_build_object(
    'user_id', p_user, 'name', coalesce(nullif(p.full_name, ''), p.email), 'level', lvl, 'required', req, 'ok', lvl >= req,
    'suspended', coalesce(e.status in ('suspended', 'revoked'), false),
    'steps', jsonb_build_array(
      jsonb_build_object('key', 'contact', 'level', 1, 'done', contact),
      jsonb_build_object('key', 'identity', 'level', 2, 'done', ident),
      jsonb_build_object('key', 'two_step', 'level', 2, 'done', two, 'totp', totp, 'otp', otp),
      jsonb_build_object('key', 'commitment', 'level', 2, 'done', commit_ok),
      jsonb_build_object('key', 'signature', 'level', 2, 'done', sample),
      jsonb_build_object('key', 'device', 'level', 3, 'done', dev_active > 0, 'active', dev_active, 'pending', dev_pending),
      jsonb_build_object('key', 'in_person', 'level', 3, 'done', review, 'at', r.verified_at, 'expires_at', r.expires_at,
                         'by', (select coalesce(nullif(full_name, ''), email) from profiles where id = r.verified_by))),
    'positions', coalesce((select jsonb_agg(distinct jsonb_build_object('title', up.title, 'level', up.sign_level))
                             from master_project_team t join um_positions up on up.key = t.position_key where t.user_id = p_user), '[]'::jsonb),
    'override', (select jsonb_build_object('level', o.required_level, 'reason', o.reason) from esg_level_override o where o.user_id = p_user),
    'financial', coalesce((select jsonb_agg(jsonb_build_object('project', coalesce(mp.official_name, 'همهٔ پروژه‌ها'), 'project_id', a.project_id))
                             from esg_authority a left join master_projects mp on mp.id = a.project_id
                            where a.user_id = p_user and a.doc_class = 'financial' and a.revoked_at is null), '[]'::jsonb),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'label', d.label, 'kind', d.kind, 'status', d.status, 'registered_at', d.registered_at,
                                                             'activated_at', d.activated_at, 'last_used_at', d.last_used_at) order by d.registered_at desc)
                           from esg_devices d where d.user_id = p_user and d.status <> 'revoked'), '[]'::jsonb));
end $function$;

CREATE OR REPLACE FUNCTION public.esg_step_up()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s sec_settings; v record;
begin
  select * into s from sec_settings where id = 1;
  select method, verified_at into v from sec_verified
   where user_id = auth.uid() and session_id = auth.jwt() ->> 'session_id' and purpose = 'sign'
     and verified_at > now() - make_interval(mins => coalesce(s.step_up_minutes, 10))
   order by verified_at desc limit 1;
  if v is null then return null; end if;
  return jsonb_build_object('method', v.method, 'at', v.verified_at);
end $function$;

CREATE OR REPLACE FUNCTION public.esg_require_financial(p_project uuid)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare lvl int; up jsonb; e esg_enrollment;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into e from esg_enrollment where user_id = auth.uid();
  if e.status in ('suspended', 'revoked') then raise exception 'امضای الکترونیکی شما تعلیق یا ابطال شده است'; end if;
  lvl := esg_level(auth.uid());
  if lvl < 3 then
    raise exception 'برای امضای اسناد مالی احراز هویت سطح ۳ لازم است و سطح فعلی شما % است؛ از «پروفایل من ← احراز هویت من» مراحل باقی‌مانده را کامل کنید',
      translate(lvl::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹');
  end if;
  if not exists (select 1 from esg_authority a where a.user_id = auth.uid() and a.doc_class = 'financial' and a.revoked_at is null
                   and (a.project_id is null or a.project_id = p_project)) then
    raise exception 'اختیار امضای اسناد مالی این پروژه به شما داده نشده است';
  end if;
  up := esg_step_up();
  if up is null or up ->> 'method' <> 'passkey' then raise exception 'passkey_required'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.esg_may_sign(p_user uuid, p_class text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare e esg_enrollment; need int; lvl int; up jsonb;
begin
  select * into e from esg_enrollment where user_id = p_user;
  if e.status in ('suspended', 'revoked') then return 'امضای الکترونیکی شما ' || case e.status when 'suspended' then 'تعلیق' else 'ابطال' end || ' شده است'; end if;
  need := case when p_class = 'financial' then 3 else 2 end;
  lvl := esg_level(p_user);
  if lvl < need then
    return format('برای امضای این سند احراز هویت سطح %s لازم است و سطح فعلی شما %s است؛ از «حساب من ← احراز هویت من» مراحل باقی‌مانده را کامل کنید',
                  translate(need::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹'), translate(lvl::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹'));
  end if;
  if p_class = 'financial' then
    if not exists (select 1 from esg_authority a where a.user_id = p_user and a.doc_class = 'financial' and a.revoked_at is null) then
      return 'اختیار امضای اسناد مالی به شما داده نشده است';
    end if;
    if p_user = auth.uid() then
      up := esg_step_up();
      if up is not null and up ->> 'method' <> 'passkey' then return 'passkey_required'; end if;
    end if;
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.esg_attest(p_version uuid, p_decision text, p_note text, p_chair boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v esg_versions; d esg_documents; sg esg_signers; st esg_settings; up jsonb; why text; c jsonb := esg_ctx();
        p profiles; consent_at timestamptz; sig_id uuid := gen_random_uuid(); seal text; blocked int;
begin
  select * into st from esg_settings where id = 1;
  select * into v from esg_versions where id = p_version for update;
  if v.id is null then raise exception 'نسخهٔ سند پیدا نشد'; end if;
  select * into d from esg_documents where id = v.document_id;
  select * into sg from esg_signers where version_id = v.id and user_id = auth.uid();
  if sg.user_id is null then raise exception 'امضای این سند از شما خواسته نشده است'; end if;
  if v.status <> 'signing' or sg.state <> 'pending' then raise exception 'این نسخه منتظر امضای شما نیست'; end if;
  why := esg_may_sign(auth.uid(), d.doc_class);
  if why is not null then perform esg_log(d.id, v.id, 'sign_refused', jsonb_build_object('reason', why)); raise exception '%', why; end if;
  select count(*) into blocked from esg_signers x where x.version_id = v.id and x.required and x.seq < sg.seq and x.state <> 'signed';
  if blocked > 0 then raise exception 'نوبت امضای شما هنوز نرسیده است (% امضای پیشین مانده)', blocked; end if;
  up := esg_step_up();
  if up is null then
    if (select sign_2fa from sec_settings where id = 1) or d.doc_class = 'financial' then raise exception 'step_up_required'; end if;
  end if;
  select max(e.at) into consent_at from esg_events e
   where e.version_id = v.id and e.user_id = auth.uid() and e.kind = 'consent' and e.at > now() - make_interval(mins => st.consent_minutes);
  if consent_at is null and not p_chair then raise exception 'esg_consent_required'; end if;
  select * into p from profiles where id = auth.uid();
  seal := esg_sha256(concat_ws('|', sig_id::text, v.id::text, v.content_sha256, auth.uid()::text, p_decision,
                               coalesce(up ->> 'method', 'session'), coalesce(c ->> 'sid', '')));
  perform set_config('esg.rpc', 'on', true);
  insert into esg_signatures (id, document_id, version_id, user_id, signer_name, signer_role, signer_position, decision, note, content_sha256,
                              consent_at, auth_method, auth_at, ip, user_agent, session_id, seal)
  values (sig_id, d.id, v.id, auth.uid(), coalesce(nullif(p.full_name, ''), p.email, ''), sg.role_title, coalesce(p.position_title, ''),
          p_decision, nullif(btrim(coalesce(p_note, '')), ''), v.content_sha256, coalesce(consent_at, now()),
          coalesce(up ->> 'method', 'session'), (up ->> 'at')::timestamptz, nullif(c ->> 'ip', ''), nullif(c ->> 'ua', ''), nullif(c ->> 'sid', ''), seal);
  update esg_signers set state = case when p_decision = 'approve' then 'signed' else 'rejected' end where version_id = v.id and user_id = auth.uid();
  perform esg_log(d.id, v.id, case when p_decision = 'approve' then 'signed' else 'rejected' end,
                  jsonb_build_object('signature', sig_id, 'seal', seal, 'content_sha256', v.content_sha256, 'role', sg.role_title,
                                     'auth', coalesce(up ->> 'method', 'session'), 'note', nullif(btrim(coalesce(p_note, '')), '')));
  perform set_config('esg.rpc', 'off', true);
  return sig_id;
end $function$;

CREATE OR REPLACE FUNCTION public.ex_bd_statement_sign(p_id uuid, p_note text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s ex_bd_statements; v uuid; h text;
begin
  select * into s from ex_bd_statements where id = p_id for update;
  if s.id is null then raise exception 'not_found'; end if;
  if not app_module_open('basicdesign') then raise exception 'not_allowed' using errcode = '42501'; end if;
  v := ex_bd_open_version(p_id);
  if s.status <> 'submitted' or v is null then raise exception 'این صورت‌وضعیت در گردش امضا نیست؛ صفحه را تازه کنید.'; end if;
  if not ex_bd_my_sign_turn(p_id) then raise exception 'اکنون نوبت امضای شما نیست.'; end if;
  select content_sha256 into h from esg_versions where id = v;
  if esg_sha256(ex_bd_statement_content(p_id)::text) is distinct from h then raise exception 'محتوای صورت‌وضعیت با نسخهٔ ارسال‌شده یکی نیست؛ امضا انجام نشد. آن را برگردانید تا دوباره ارسال شود.'; end if;
  perform esg_require_financial(s.project_id);
  perform esg_attest(v, 'approve', p_note, false);
  if not exists (select 1 from esg_signers where version_id = v and required and state <> 'signed') then
    perform esg_close(v, 'signed', null);
    update ex_bd_statements set status = 'approved', approved_by = auth.uid(), approved_at = now() where id = p_id;
    return 'approved';
  end if;
  return 'signed';
end $function$;

CREATE OR REPLACE FUNCTION public.pst_set_status(p_stmt uuid, p_status text, p_reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s pst_statements%rowtype; bad text;
begin
  select * into s from pst_statements where id = p_stmt for update;
  if s.id is null then raise exception 'not_found'; end if;
  if p_status = 'submitted' and s.status = 'draft' then
    if not coalesce(pst_can_write(s.master_project_id), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
    select string_agg(l.code, '، ' order by l.code) into bad
    from (select code from pst_lines where statement_id = p_stmt and gen = s.gen and srv_ok is false limit 5) l;
    if bad is not null then raise exception 'source_mismatch:%', bad; end if;
    update pst_statements set status = 'submitted', submitted_by = auth.uid(), submitted_at = now() where id = p_stmt;
  elsif p_status = 'approved' and s.status in ('submitted', 'posted') then
    if not coalesce(pst_can_approve(s.master_project_id), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
    if s.status = 'submitted' and to_regprocedure('public.esg_require_financial(uuid)') is not null then
      perform esg_require_financial(s.master_project_id);
    end if;
    perform pst_certify_in_finance(p_stmt);
  elsif p_status = 'rejected' and s.status = 'submitted' then
    if not coalesce(pst_can_approve(s.master_project_id), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
    if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;
    update pst_statements set status = 'rejected', reject_reason = p_reason where id = p_stmt;
  elsif p_status = 'draft' and s.status in ('submitted','rejected') then
    if not coalesce(pst_can_write(s.master_project_id), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
    update pst_statements set status = 'draft', submitted_by = null, submitted_at = null where id = p_stmt;
  else raise exception 'bad_transition';
  end if;
end $function$;

drop function if exists public.esg_fin_open(text, uuid), public.esg_fin_confirm(uuid, text, boolean), public.esg_fin_use(text, uuid), public.esg_fin_gate(uuid), public.esg_fin_subject(text, uuid);
drop table if exists public.esg_fin_confirms;
alter table public.esg_settings drop column if exists financial_text, drop column if exists financial_version;
