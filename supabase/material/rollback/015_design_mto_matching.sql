-- Undo of 015: the design rows, revisions and matching decisions are lost; detail_qty on the items keeps its last sums.
drop function if exists mtl_design_discard(uuid);
drop function if exists mtl_design_activate(uuid);
drop function if exists mtl_design_decide(uuid, jsonb);
drop function if exists mtl_design_import(uuid, text, text, text, boolean, jsonb);
drop function if exists mtl_design_put(uuid, jsonb);
drop function if exists mtl_design_outside(uuid);
drop function if exists mtl_design_recalc(uuid, uuid[]);
drop table if exists mtl_design_links;
drop table if exists mtl_design_lines;
drop table if exists mtl_design_revisions;
