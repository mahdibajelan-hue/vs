-- Undo supabase/esign/008: nobody signs in the place of another any more. Signatures already given that way stay as they are
-- (table esg_proxy and the columns on_behalf_of / signed_by are part of the record), so they are not dropped. Run before the
-- rollback of 007. The app of that version must be put back too.
do $do$ declare d text; begin
  d := pg_get_functiondef('public.esg_attest(uuid,text,text,boolean)'::regprocedure);
  if position('on_behalf_of' in d) > 0 then
    d := replace(d, $n$jsonb_build_object('signature', sig_id, 'on_behalf_of', nullif(who, auth.uid()),$n$, $n$jsonb_build_object('signature', sig_id,$n$);
    d := replace(d, $n$else 'rejected' end where version_id = v.id and user_id = who;$n$, $n$else 'rejected' end where version_id = v.id and user_id = auth.uid();$n$);
    d := replace(d, $n$seal, nullif(who, auth.uid()));$n$, $n$seal);$n$);
    d := replace(d, $n$coalesce(nullif(p.full_name, ''), p.email, '') || coalesce(other, ''), sg.role_title$n$, $n$coalesce(nullif(p.full_name, ''), p.email, ''), sg.role_title$n$);
    d := replace(d, $n$session_id, seal, on_behalf_of)$n$, $n$session_id, seal)$n$);
    d := replace(d, $n$select * into sg from esg_signers where version_id = v.id and user_id = who;
  if who <> auth.uid() then select ' به نیابت از ' || coalesce(nullif(full_name, ''), email) into other from profiles where id = who; end if;$n$, $n$select * into sg from esg_signers where version_id = v.id and user_id = auth.uid();$n$);
    d := replace(d, $n$up jsonb; why text; who uuid := coalesce(case when esg_proxy_me() then nullif(current_setting('esg.for', true), '')::uuid end, auth.uid()); other text;$n$, $n$up jsonb; why text;$n$);
    if position('on_behalf_of' in d) > 0 then raise exception 'esg_attest(uuid,text,text,boolean) could not be put back'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.ex_bd_statement_sign(uuid,text)'::regprocedure);
  if position('esg_act_for' in d) > 0 then
    d := replace(d, $n$perform esg_act_for(ex_bd_pending_signer(p_id)); $n$, $n$$n$);
    d := replace(d, $n$if not ex_bd_may_sign_turn(p_id) then$n$, $n$if not ex_bd_my_sign_turn(p_id) then$n$);
    if position('esg_act_for' in d) > 0 then raise exception 'ex_bd_statement_sign(uuid,text) could not be put back'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.esg_fin_subject(text,uuid)'::regprocedure);
  if position('ex_bd_may_sign_turn' in d) > 0 then
    d := replace(d, $n$select g.role_title || case when g.user_id <> auth.uid() then ' (به نیابت از ' || coalesce(nullif(p.full_name, ''), p.email) || ')' else '' end into role from esg_signers g join profiles p on p.id = g.user_id where g.version_id = ex_bd_open_version(p_id) and g.user_id = ex_bd_pending_signer(p_id);$n$, $n$select g.role_title into role from esg_signers g where g.version_id = ex_bd_open_version(p_id) and g.user_id = auth.uid();$n$);
    d := replace(d, $n$not ex_bd_may_sign_turn(p_id)$n$, $n$not coalesce(ex_bd_my_sign_turn(p_id), false)$n$);
    if position('ex_bd_may_sign_turn' in d) > 0 then raise exception 'esg_fin_subject(text,uuid) could not be put back'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.ex_bd_statement_signs(uuid,uuid)'::regprocedure);
  if position('ex_bd_may_sign_turn' in d) > 0 then
    d := replace(d, $n$where u.user_id = k.user_id$n$, $n$where u.user_id = g.user_id$n$);
    d := replace(d, $n$coalesce(k.on_behalf_of, k.user_id) = g.user_id$n$, $n$k.user_id = g.user_id$n$);
    d := replace(d, $n$'my_turn', ex_bd_may_sign_turn(s.id), 'proxy', ex_bd_may_sign_turn(s.id) and not ex_bd_my_sign_turn(s.id)$n$, $n$'my_turn', ex_bd_my_sign_turn(s.id)$n$);
    if position('ex_bd_may_sign_turn' in d) > 0 then raise exception 'ex_bd_statement_signs(uuid,uuid) could not be put back'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.esg_seal_input(uuid)'::regprocedure);
  if position('on_behalf_of' in d) > 0 then
    d := replace(d, $n$k.user_id = coalesce(g.on_behalf_of, g.user_id)$n$, $n$k.user_id = g.user_id$n$);
    if position('on_behalf_of' in d) > 0 then raise exception 'esg_seal_input(uuid) could not be put back'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.ofc_mn_chair_decide(uuid,boolean,text)'::regprocedure);
  if position('esg_act_for' in d) > 0 then
    d := replace(d, $n$if auth.uid() is distinct from m.chair_id then
    if not esg_proxy_me() then raise exception 'تأیید یا برگشت فقط با خود رئیس جلسه است'; end if;
    perform esg_act_for(m.chair_id);
  end if;$n$, $n$if auth.uid() is distinct from m.chair_id then raise exception 'تأیید یا برگشت فقط با خود رئیس جلسه است'; end if;$n$);
    if position('esg_act_for' in d) > 0 then raise exception 'ofc_mn_chair_decide(uuid,boolean,text) could not be put back'; end if;
    execute d;
  end if;
end $do$;
create or replace function ofc_mn_signatures(p_minutes uuid) returns table (user_id uuid, image text)
language sql stable security definer set search_path = public as $f$
  select p.user_id, s.image
    from ofc_minutes m
    join ofc_minutes_people p on p.minutes_id = m.id and p.user_id is not null
    join user_signatures s on s.user_id = p.user_id
   where m.id = p_minutes and ofc_mn_can_see(m.id) and m.deleted_at is null
     and (p.sign_state = 'approved' or (p.user_id = m.chair_id and m.status in ('signing', 'final')))
$f$;
do $$ declare s text; begin
  for s in select oid::regprocedure::text from pg_proc where proname = 'ofc_mn_sign_for' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_consent_for' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_proxy_claim' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_proxy_state' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'ex_bd_may_sign_turn' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'ex_bd_pending_signer' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_act_for' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_proxy_me' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
  for s in select oid::regprocedure::text from pg_proc where proname = 'esg_proxy_fits' and pronamespace = 'public'::regnamespace loop execute 'drop function ' || s; end loop;
end $$;
