-- A one-time code (Google Authenticator / SMS) is asked for the signatures that settle something between the parties, whatever the general switch
-- «sign_2fa» says: the minutes of meetings, the site minutes (every form of the execution module but the daily work report) and the money of a
-- mission (its claim). Statements ask for a commitment and a code of their own (esign/006). A mission request or ticket needs none.
-- It was the browser alone that asked before a minutes signature; now the server refuses it too.
-- Needs esign/006 (esg_step_up). Idempotent; no begin/commit. Undo: rollback/016_code_for_minutes_and_money.sql.
create or replace function sec_need_code() returns void language plpgsql stable security definer set search_path to 'public' as $f$
begin if esg_step_up() is null then raise exception 'step_up_required'; end if; end $f$;
revoke all on function sec_need_code() from public, anon;

do $do$
declare x record; d text; old constant text := 'perform sec_require_step_up();';
begin
  for x in select * from (values
    ('ofc_mn_sign_for', old, 'perform sec_need_code();'),
    ('ex_report_sign', old, 'if exists (select 1 from ex_reports q where q.id = p_report and q.form_key <> ''work'') then perform sec_need_code(); end if;'),
    ('ms_sign_form', old, 'if p_doc = ''claim'' then perform sec_need_code(); end if;'),
    ('ms_sign_step', old, 'if p_step in (''claim_requester'', ''claim_manager'', ''approve_claim'') then perform sec_need_code(); end if;'),
    ('ofc_mn_sign', E'begin\n  select * into m from ofc_minutes where id = p_minutes;', E'begin\n  perform sec_need_code();\n  select * into m from ofc_minutes where id = p_minutes;'),
    ('ofc_mn_chair_decide', E'begin\n  select * into m from ofc_minutes where id = p_minutes for update;', E'begin\n  perform sec_need_code();\n  select * into m from ofc_minutes where id = p_minutes for update;')
  ) v(fn, a, b) loop
    for d in select pg_get_functiondef(p.oid) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.fn loop
      continue when position('sec_need_code()' in d) > 0;
      if position(x.a in d) = 0 then raise exception '016: % is not as expected', x.fn; end if;
      execute replace(d, x.a, x.b);
    end loop;
  end loop;
end $do$;
