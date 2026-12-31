-- Turns of a recorded talk for which the engine wrote nothing can be written again. Until now an empty answer was kept as if it were evidence:
-- the turn stayed «empty» for good, and a later text would have been thrown away by the rule that what the engine wrote is written once.
do $d$ declare body text := pg_get_functiondef('ofc_vc_rules()'::regprocedure); old_rule text := 'if old.raw is not null and new.raw is distinct from old.raw'; new_rule text := 'if coalesce(old.raw, '''') <> '''' and new.raw is distinct from old.raw';
  old_edit text := 'new.edited_by := auth.uid(); new.edited_at := now();'; new_edit text := E'\n        /* a turn written by hand */ if old.state in (''empty'', ''failed'') and btrim(new.text) <> '''' and new.text is distinct from old.text then new.state := ''done''; new.error := ''''; end if;'; begin
  if position(old_rule in body) > 0 or position(new_rule in body) = 0 then
    if position(old_rule in body) = 0 then raise exception 'ofc_vc_rules is not as expected'; end if;
    body := replace(body, old_rule, new_rule); execute body;
  end if;
  -- a turn the engine left empty and the secretary wrote by hand is a written turn
  if position(old_edit in body) > 0 and position('a turn written by hand' in body) = 0 then
    execute replace(body, old_edit, old_edit || new_edit);
  end if;
end $d$;
revoke all on function ofc_vc_rules() from public, anon, authenticated;

create or replace function ofc_vc_again(p_minutes uuid) returns int language plpgsql security definer set search_path = public as $f$
declare n int;
begin
  if p_minutes not in (select ofc_vc_mine(true)) then raise exception 'not_allowed' using errcode = '42501'; end if;
  update ofc_vc_segments s set state = 'wait', asked_by = auth.uid(), at = now(), tries = 0, error = '' from ofc_vc_records r
   where s.minutes_id = p_minutes and r.id = s.record_id and not r.inside and r.sound_gone_at is null and s.state = 'empty';
  get diagnostics n = row_count; return n;
end $f$;
revoke all on function ofc_vc_again(uuid) from public, anon;
grant execute on function ofc_vc_again(uuid) to authenticated, service_role;
notify pgrst, 'reload schema';
