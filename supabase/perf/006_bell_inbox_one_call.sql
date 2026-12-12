-- One round trip for the header bell and one for the work inbox, instead of 9 + 5 separate calls on every page.
-- Each wrapper calls the existing functions unchanged, as the signed-in user (SECURITY INVOKER: every inner function keeps its
-- own security mode, RLS and permission checks). A part that fails is returned as null with its error text, so one broken source
-- never empties the bell or the inbox (the screen treats a null part exactly like a failed call before).
-- Idempotent; no begin/commit of its own.

create or replace function my_notifications_all()
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v jsonb := '{}'::jsonb; f text; r jsonb;
begin
  foreach f in array array['my_notifications', 'my_finance_notifications', 'my_land_notifications', 'cm_my_notifications', 'my_material_notifications',
                           'my_engineering_notifications', 'my_execution_notifications', 'my_supervision_notifications', 'my_mission_notifications'] loop
    begin
      execute format('select %I()', f) into r;
      v := v || jsonb_build_object(f, coalesce(r, '[]'::jsonb));
    exception when others then
      v := v || jsonb_build_object(f, null, f || '__error', sqlerrm);
    end;
  end loop;
  return v;
end $$;
revoke execute on function my_notifications_all() from public, anon;
grant execute on function my_notifications_all() to authenticated;

create or replace function inbox_my_all()
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v jsonb := '{}'::jsonb; f text; r jsonb;
begin
  foreach f in array array['inbox_my_items', 'inbox_my_delays', 'inbox_my_finance', 'inbox_my_project_work', 'inbox_my_stakeholder_work'] loop
    begin
      execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from %I() t', f) into r;
      v := v || jsonb_build_object(f, r);
    exception when others then
      v := v || jsonb_build_object(f, null, f || '__error', sqlerrm);
    end;
  end loop;
  return v;
end $$;
revoke execute on function inbox_my_all() from public, anon;
grant execute on function inbox_my_all() to authenticated;
