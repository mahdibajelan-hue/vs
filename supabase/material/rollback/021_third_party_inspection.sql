-- Undo of 021: the inspection requests, reports and analyses are lost; their files stay in the bucket.
drop function if exists mtl_inspection_save(uuid, uuid, jsonb), mtl_inspection_step(uuid, text, jsonb);
drop table if exists mtl_inspections;
