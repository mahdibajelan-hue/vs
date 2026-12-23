-- Financial signatures: a commitment the signer accepts + a one-time code asked for that very document, instead of the
-- phone key (a passkey needs iCloud Keychain on an iPhone, which most people here cannot turn on).
--
--   esg_fin_open     what is about to be signed (title, figures), the commitment text, the codes this person can use
--   esg_fin_confirm  the person accepted the text and has just passed a fresh code; one code confirms one document once
--   esg_fin_use      the signing function spends that confirmation (3 minutes, same session, unchanged content)
--
-- What replaces the strength of the key: the authenticator is tied to the check in person. An authenticator set up after
-- that check does not count until the officer sees the person again, so a stolen password alone cannot sign.
-- Idempotent; no begin/commit.

alter table public.esg_settings add column if not exists financial_text text not null default
  'اینجانب {name} با سمت «{role}»، {title} را با مشخصات و مبالغ بالا شخصاً بررسی کرده‌ام و با علم و آگاهی کامل از آثار حقوقی، مالی و اداری آن، امضا می‌کنم. صحت تأیید خود را در حدود سمت و اختیاراتم گواهی می‌کنم و همهٔ مسئولیت‌های ناشی از این امضا را می‌پذیرم. رمز یک‌بارمصرف را خودم و از گوشی خودم وارد می‌کنم و آن را در اختیار دیگری نگذاشته‌ام. می‌پذیرم که این تأیید به‌منزلهٔ امضای من است و سوابق ثبت‌شدهٔ آن در سامانه، مبنای رسیدگی و استناد خواهد بود.';
alter table public.esg_settings add column if not exists financial_version int not null default 1;

create table if not exists public.esg_fin_confirms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id text not null,
  fn text not null,
  source_id uuid not null,
  content_sha256 text not null,
  commitment text not null,
  commitment_version int not null,
  created_at timestamptz not null default now(),
  method text check (method in ('totp', 'sms')),
  proof_at timestamptz,
  confirmed_at timestamptz,
  used_at timestamptz
);
create unique index if not exists esg_fin_confirms_proof on public.esg_fin_confirms (user_id, method, proof_at);
create index if not exists esg_fin_confirms_src on public.esg_fin_confirms (source_id, user_id);
alter table public.esg_fin_confirms enable row level security;
revoke all on public.esg_fin_confirms from anon, authenticated;

-- ── level 3 without the phone key; the check in person holds only for the authenticator the person had at that time
create or replace function public.esg_level_detail(p_user uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare s sec_settings; p profiles; idn sec_identity; e esg_enrollment; r esg_id_reviews;
        linked boolean; contact boolean; ident boolean; totp_at timestamptz; totp boolean; otp boolean; two boolean; commit_ok boolean; sample boolean;
        changed boolean; review boolean; l1 boolean; l2 boolean; l3 boolean; lvl int; req int;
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
  select max(f.created_at) into totp_at from auth.mfa_factors f where f.user_id = p_user and f.status = 'verified' and f.factor_type = 'totp';
  totp := totp_at is not null;
  otp := (s.sms_enabled and coalesce((s.sms_uses ->> 'sign_otp')::boolean, false) and 'sms' = any (s.sign_methods) and p.phone_verified_at is not null);
  two := totp or otp;
  commit_ok := e.user_id is not null and e.status = 'active';
  sample := exists (select 1 from user_signatures u where u.user_id = p_user);
  changed := r.id is not null and totp and totp_at > r.verified_at;
  review := r.id is not null and r.expires_at > now() and not changed;
  l1 := coalesce(p.account_status, 'active') = 'active' and contact;
  l2 := l1 and ident and two and commit_ok and sample;
  l3 := l2 and review;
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
      jsonb_build_object('key', 'in_person', 'level', 3, 'done', review, 'changed', changed, 'at', r.verified_at, 'expires_at', r.expires_at,
                         'by', (select coalesce(nullif(full_name, ''), email) from profiles where id = r.verified_by))),
    'positions', coalesce((select jsonb_agg(distinct jsonb_build_object('title', up.title, 'level', up.sign_level))
                             from master_project_team t join um_positions up on up.key = t.position_key where t.user_id = p_user), '[]'::jsonb),
    'override', (select jsonb_build_object('level', o.required_level, 'reason', o.reason) from esg_level_override o where o.user_id = p_user),
    'financial', coalesce((select jsonb_agg(jsonb_build_object('project', coalesce(mp.official_name, 'همهٔ پروژه‌ها'), 'project_id', a.project_id))
                             from esg_authority a left join master_projects mp on mp.id = a.project_id
                            where a.user_id = p_user and a.doc_class = 'financial' and a.revoked_at is null), '[]'::jsonb),
    'devices', '[]'::jsonb);
end $f$;

-- ── what is signed: checked again at every step
create or replace function public.esg_fin_subject(p_fn text, p_id uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare b ex_bd_statements; s pst_statements; k fin_contracts; role text;
begin
  if p_fn = 'ex_bd_statement_sign' then
    select * into b from ex_bd_statements where id = p_id;
    if b.id is null then raise exception 'not_found'; end if;
    if b.status <> 'submitted' or not coalesce(ex_bd_my_sign_turn(p_id), false) then raise exception 'اکنون نوبت امضای شما نیست.'; end if;
    select g.role_title into role from esg_signers g where g.version_id = ex_bd_open_version(p_id) and g.user_id = auth.uid();
    return jsonb_build_object('project', b.project_id, 'role', role, 'title', 'صورت‌وضعیت شمارهٔ ' || translate(b.no::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹') || ' خدمات طراحی پایه', 'sha', esg_sha256(ex_bd_statement_content(p_id)::text),
      'facts', jsonb_build_array(jsonb_build_object('k', 'contract', 'v', b.contract ->> 'contract_no'), jsonb_build_object('k', 'cutoff', 'v', b.cutoff),
        jsonb_build_object('k', 'this', 'v', b.totals ->> 'this'), jsonb_build_object('k', 'payable', 'v', b.totals ->> 'payable')));
  elsif p_fn = 'pst_set_status' then
    select * into s from pst_statements where id = p_id;
    if s.id is null then raise exception 'not_found'; end if;
    if s.status <> 'submitted' then raise exception 'bad_transition'; end if;
    if not coalesce(pst_can_approve(s.master_project_id), false) then raise exception 'not_allowed' using errcode = '42501'; end if;
    select * into k from fin_contracts where id = s.contract_id;
    return jsonb_build_object('project', s.master_project_id, 'role', 'تأییدکنندهٔ نهایی (کارفرما)', 'title', 'صورت‌وضعیت ' || s.part || '-' || s.no || ' قرارداد ' || coalesce(k.contract_number, ''),
      'sha', esg_sha256(jsonb_build_object('gen', s.gen, 'to', s.period_to, 'cum', s.cum_amount, 'this', s.this_amount, 'payable', s.payable, 'ded', s.deductions,
        'lines', (select jsonb_agg(jsonb_build_array(l.group_label, l.code, l.cum_amount, l.prev_amount) order by l.group_label, l.code, l.id) from pst_lines l where l.statement_id = s.id and l.gen = s.gen))::text),
      'facts', jsonb_build_array(jsonb_build_object('k', 'contract', 'v', k.contract_number), jsonb_build_object('k', 'cutoff', 'v', s.period_to),
        jsonb_build_object('k', 'this', 'v', s.this_amount), jsonb_build_object('k', 'payable', 'v', s.payable)));
  end if;
  raise exception 'not_allowed' using errcode = '42501';
end $f$;

/* may this person sign financial documents of the project at all (level 3, authority, not suspended) */
create or replace function public.esg_fin_gate(p_project uuid) returns void language plpgsql stable security definer set search_path to 'public' as $f$
declare lvl int; d jsonb; e esg_enrollment;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into e from esg_enrollment where user_id = auth.uid();
  if e.status in ('suspended', 'revoked') then raise exception 'امضای الکترونیکی شما تعلیق یا ابطال شده است'; end if;
  d := esg_level_detail(auth.uid()); lvl := coalesce((d ->> 'level')::int, 0);
  if lvl < 3 then
    if exists (select 1 from jsonb_array_elements(d -> 'steps') x where x ->> 'key' = 'in_person' and (x ->> 'changed')::boolean) then
      raise exception 'Google Authenticator شما پس از تأیید حضوری عوض شده است؛ برای امضای مالی، یک بار دیگر حضوری به امور اداری طرح مراجعه کنید';
    end if;
    raise exception 'برای امضای اسناد مالی احراز هویت سطح ۳ لازم است و سطح فعلی شما % است؛ از «پروفایل من ← احراز هویت من» مراحل باقی‌مانده را کامل کنید', translate(lvl::text, '0123456789', '۰۱۲۳۴۵۶۷۸۹');
  end if;
  if not exists (select 1 from esg_authority a where a.user_id = auth.uid() and a.doc_class = 'financial' and a.revoked_at is null and (a.project_id is null or a.project_id = p_project)) then
    raise exception 'اختیار امضای اسناد مالی این پروژه به شما داده نشده است';
  end if;
end $f$;

create or replace function public.esg_fin_open(p_fn text, p_id uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare j jsonb; st esg_settings; s sec_settings; p profiles; r esg_id_reviews; t text; v uuid; sms boolean;
begin
  j := esg_fin_subject(p_fn, p_id);
  perform esg_fin_gate((j ->> 'project')::uuid);
  if coalesce(auth.jwt() ->> 'session_id', '') = '' then raise exception 'not_authenticated'; end if;
  select * into st from esg_settings where id = 1; select * into s from sec_settings where id = 1; select * into p from profiles where id = auth.uid();
  select * into r from esg_id_reviews where user_id = auth.uid() and revoked_at is null order by verified_at desc limit 1;
  t := replace(replace(replace(st.financial_text, '{name}', coalesce(nullif(p.full_name, ''), p.email)), '{role}', coalesce(j ->> 'role', '')), '{title}', j ->> 'title');
  delete from esg_fin_confirms where user_id = auth.uid() and used_at is null and created_at < now() - interval '1 day';
  insert into esg_fin_confirms (user_id, session_id, fn, source_id, content_sha256, commitment, commitment_version)
    values (auth.uid(), auth.jwt() ->> 'session_id', p_fn, p_id, j ->> 'sha', t, st.financial_version) returning id into v;
  -- a phone number changed after the check in person is not a proof either
  sms := s.sms_enabled and coalesce((s.sms_uses ->> 'sign_otp')::boolean, false) and 'sms' = any (s.sign_methods) and p.phone_verified_at <= r.verified_at;
  return jsonb_build_object('id', v, 'title', j ->> 'title', 'facts', j -> 'facts', 'commitment', t, 'sms', coalesce(sms, false),
    'totp', exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified' and f.factor_type = 'totp'));
end $f$;

create or replace function public.esg_fin_confirm(p_id uuid, p_method text, p_agree boolean) returns void language plpgsql security definer set search_path to 'public' as $f$
declare c esg_fin_confirms; proof timestamptz; s sec_settings; ok boolean;
begin
  if p_agree is not true then raise exception 'fin_commitment_required'; end if;
  select * into c from esg_fin_confirms where id = p_id and user_id = auth.uid() and session_id = auth.jwt() ->> 'session_id' for update;
  if c.id is null or c.confirmed_at is not null or c.created_at < now() - interval '15 minutes' then raise exception 'fin_confirm_required'; end if;
  if p_method = 'totp' then
    -- the token itself says when the authenticator's code was accepted
    select max(to_timestamp((a ->> 'timestamp')::bigint)) into proof from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a where a ->> 'method' = 'totp';
  elsif p_method = 'sms' then
    select * into s from sec_settings where id = 1;
    select s.sms_enabled and coalesce((s.sms_uses ->> 'sign_otp')::boolean, false) and 'sms' = any (s.sign_methods)
      and exists (select 1 from profiles p join esg_id_reviews r on r.user_id = p.id and r.revoked_at is null where p.id = auth.uid() and p.phone_verified_at <= r.verified_at) into ok;
    if ok then select verified_at into proof from sec_verified where user_id = auth.uid() and session_id = c.session_id and purpose = 'sign' and method = 'sms'; end if;
  end if;
  -- only a code given after this document was put before the person
  if proof is null or proof < date_trunc('second', c.created_at) or proof < now() - interval '5 minutes' then raise exception 'fin_code_required'; end if;
  begin
    update esg_fin_confirms set method = p_method, proof_at = proof, confirmed_at = now() where id = c.id;
  exception when unique_violation then raise exception 'fin_code_used'; end;
end $f$;

create or replace function public.esg_fin_use(p_fn text, p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare v uuid; h text := esg_fin_subject(p_fn, p_id) ->> 'sha';
begin
  select id into v from esg_fin_confirms where user_id = auth.uid() and session_id = auth.jwt() ->> 'session_id' and fn = p_fn and source_id = p_id
    and used_at is null and confirmed_at > now() - interval '3 minutes' and content_sha256 = h order by confirmed_at desc limit 1 for update;
  if v is null then raise exception 'fin_confirm_required'; end if;
  update esg_fin_confirms set used_at = now() where id = v;
  perform set_config('esg.fin', v::text, true);
end $f$;

-- ── the second step a signature is stored with: inside a financial signature, the confirmation spent in this transaction
create or replace function public.esg_step_up() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare s sec_settings; v record; c esg_fin_confirms; f text := nullif(current_setting('esg.fin', true), '');
begin
  if f is not null then
    select * into c from esg_fin_confirms where id = f::uuid and user_id = auth.uid() and used_at = now();
    if c.id is not null then
      return jsonb_build_object('method', c.method, 'at', c.proof_at, 'fin', c.id, 'commit', jsonb_build_object('commitment', c.commitment, 'commitment_version', c.commitment_version, 'commitment_sha256', esg_sha256(c.commitment), 'confirm', c.id));
    end if;
  end if;
  select * into s from sec_settings where id = 1;
  select method, verified_at into v from sec_verified
   where user_id = auth.uid() and session_id = auth.jwt() ->> 'session_id' and purpose = 'sign'
     and verified_at > now() - make_interval(mins => coalesce(s.step_up_minutes, 10))
   order by verified_at desc limit 1;
  if v is null then return null; end if;
  return jsonb_build_object('method', v.method, 'at', v.verified_at);
end $f$;

create or replace function public.esg_require_financial(p_project uuid) returns void language plpgsql stable security definer set search_path to 'public' as $f$
begin
  perform esg_fin_gate(p_project);
  if esg_step_up() ->> 'fin' is null then raise exception 'fin_confirm_required'; end if;
end $f$;

do $$ declare d text; a text; b text; begin
  -- may sign: level and authority; the code itself is checked where the signature is stored
  d := pg_get_functiondef('public.esg_may_sign(uuid,text)'::regprocedure);
  if position('passkey_required' in d) > 0 then
    d := regexp_replace(d, '\s+if p_user = auth\.uid\(\) then\s+up := esg_step_up\(\);\s+if up is not null and up ->> ''method'' <> ''passkey'' then return ''passkey_required''; end if;\s+end if;', '');
    if position('passkey_required' in d) > 0 then raise exception 'esg_may_sign is not the expected version'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.esg_attest(uuid,text,text,boolean)'::regprocedure);
  if position('fin_confirm_required' in d) = 0 then
    a := 'up := esg_step_up();'; b := '''auth'', coalesce(up ->> ''method'', ''session''), ''note'', nullif(btrim(coalesce(p_note, '''')), '''')));';
    if position(a in d) = 0 or position(b in d) = 0 then raise exception 'esg_attest is not the expected version'; end if;
    d := replace(d, a, a || chr(10) || '  if d.doc_class = ''financial'' and up ->> ''fin'' is null then raise exception ''fin_confirm_required''; end if;');
    d := replace(d, b, left(b, -2) || ' || coalesce(up -> ''commit'', ''{}''::jsonb));');
    execute d;
  end if;
  d := pg_get_functiondef('public.ex_bd_statement_sign(uuid,text)'::regprocedure);
  if position('esg_fin_use' in d) = 0 then
    a := 'perform esg_require_financial(s.project_id);'; b := 'perform esg_attest(v, ''approve'', p_note, false);';
    if position(a in d) = 0 or position(b in d) = 0 then raise exception 'ex_bd_statement_sign is not the expected version'; end if;
    d := replace(d, a, 'perform esg_fin_use(''ex_bd_statement_sign'', p_id); ' || a);
    d := replace(d, b, 'perform esg_attest(v, ''approve'', p_note, true); -- accepting the commitment is the consent');
    execute d;
  end if;
  d := pg_get_functiondef('public.pst_set_status(uuid,text,text)'::regprocedure);
  if position('esg_fin_use' in d) = 0 then
    a := 'perform esg_require_financial(s.master_project_id);';
    if position(a in d) = 0 then raise exception 'pst_set_status is not the expected version'; end if;
    d := replace(d, a, 'perform esg_fin_use(''pst_set_status'', p_stmt); ' || a);
    execute d;
  end if;
end $$;

revoke all on function public.esg_level_detail(uuid), public.esg_fin_subject(text, uuid), public.esg_fin_gate(uuid), public.esg_fin_use(text, uuid), public.esg_require_financial(uuid) from public, anon, authenticated;
revoke all on function public.esg_fin_open(text, uuid), public.esg_fin_confirm(uuid, text, boolean), public.esg_step_up() from public, anon;
grant execute on function public.esg_fin_open(text, uuid), public.esg_fin_confirm(uuid, text, boolean), public.esg_step_up() to authenticated;
