-- run by hand: takes back 006 (the page then needs its older version too); the added columns stay, they hold data
do $$ declare t text; begin foreach t in array array['ht_sections','ht_packs','ht_readings','ht_forms'] loop execute format('drop trigger if exists trg_ht_guard on %I', t); end loop; end $$;
grant insert, update, delete on ht_events to authenticated;
drop function if exists ht_stage_set(text, uuid, text, boolean, text), ht_plan_replace(uuid, jsonb), ht_guard(), ht_hold_blocker(uuid, int, text, numeric, numeric, numeric), ht_may_write(uuid);
