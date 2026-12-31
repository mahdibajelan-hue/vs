-- Undo office/021_voice_again.sql. Texts already written stay.
drop function if exists ofc_vc_again(uuid);
do $d$ declare body text := pg_get_functiondef('ofc_vc_rules()'::regprocedure); begin
  body := regexp_replace(body, '\n[^\n]*a turn written by hand[^\n]*', '');
  execute replace(body, 'if coalesce(old.raw, '''') <> '''' and new.raw is distinct from old.raw', 'if old.raw is not null and new.raw is distinct from old.raw');
end $d$;
revoke all on function ofc_vc_rules() from public, anon, authenticated;
notify pgrst, 'reload schema';
