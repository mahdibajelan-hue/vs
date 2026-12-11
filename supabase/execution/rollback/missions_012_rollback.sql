-- Rollback of missions/012 (visit plan): the plan, its templates and the «plan required» rule are removed.
drop trigger if exists ms_require_plan on ms_missions;
drop function if exists ms_require_plan();
drop function if exists ms_plan_item_result(uuid, text, text, jsonb);
drop function if exists ms_save_plan(uuid, jsonb);
drop function if exists ms_can_plan(uuid);
drop table if exists ms_plan_items;
drop function if exists ms_can_edit_template(text);
drop table if exists ms_plan_templates;
drop function if exists ms_is_participant(uuid);
