-- Undo of 017: places already corrected or divided stay as they are; only the two functions go.
drop function if exists mtl_design_place(jsonb);
drop function if exists mtl_design_rename_place(uuid, text, text, text);
