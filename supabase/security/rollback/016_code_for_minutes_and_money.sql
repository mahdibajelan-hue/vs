do $do$
declare d text; f text;
begin
  foreach f in array array['ofc_mn_sign_for', 'ex_report_sign', 'ms_sign_form', 'ms_sign_step', 'ofc_mn_sign', 'ofc_mn_chair_decide'] loop
    for d in select pg_get_functiondef(p.oid) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = f loop
      d := regexp_replace(d, 'if [^;]*? then perform sec_need_code\(\); end if;', 'perform sec_require_step_up();');
      if f in ('ofc_mn_sign', 'ofc_mn_chair_decide') then d := replace(d, E'  perform sec_need_code();\n', ''); else d := replace(d, 'perform sec_need_code();', 'perform sec_require_step_up();'); end if;
      execute d;
    end loop;
  end loop;
end $do$;
drop function if exists sec_need_code();
