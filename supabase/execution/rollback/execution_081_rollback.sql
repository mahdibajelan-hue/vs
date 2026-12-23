-- Rollback of 081: run 076 and 078 again for their functions. Comments with the new markings become points first.
update ex_bd_comments set geom = jsonb_build_array(geom->0), shape = 'point' where shape in ('underline', 'strike', 'squiggle', 'caret', 'check', 'cross', 'line', 'ellipse', 'text', 'callout');
alter table ex_bd_comments drop constraint if exists ex_bd_comments_shape_ck;
alter table ex_bd_comments add constraint ex_bd_comments_shape_ck check (shape is null or shape in ('point', 'note', 'highlight', 'box', 'cloud', 'arrow', 'pen'));
