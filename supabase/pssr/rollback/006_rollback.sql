-- run by hand: takes back 006 (the page then needs its older version too)
do $$ declare t text; begin foreach t in array array['pssr_gasin_permits','pssr_punches','pssr_checks','pssr_signers','pssr_systems'] loop execute format('drop trigger if exists trg_pssr_guard on %I', t); end loop; end $$;
grant insert, update, delete on pssr_signoffs to authenticated; grant update, delete on pssr_gasin_logs to authenticated;
drop function if exists pssr_sign(uuid, int, text, text, text, text, date, text), pssr_permit_set(uuid, text, numeric, text), pssr_guard(), pssr_turn(uuid), pssr_blocker(uuid), pssr_may(uuid), pssr_me();
