-- execution/081: comments may be placed on every submission that still waits for its status, whichever way its transmittal
-- was issued («status only» transmittals used to refuse them, and the review desk showed no tool and no reason), and
-- more kinds of marking: underline, strike-out, wavy line, insert mark, check, cross, line, ellipse, text and callout.
--   A check mark is the reviewer's own control mark: it is kept «internal» and does not go to the designer.
--   «At least one comment» for a status other than Approved is still asked only of «comments» transmittals.
-- Needs 076, 078. Idempotent. Rollback: rollback/execution_081_rollback.sql
alter table ex_bd_comments drop constraint if exists ex_bd_comments_shape_ck;
alter table ex_bd_comments add constraint ex_bd_comments_shape_ck check (shape is null or shape in
  ('point', 'note', 'highlight', 'box', 'cloud', 'arrow', 'pen', 'underline', 'strike', 'squiggle', 'caret', 'check', 'cross', 'line', 'ellipse', 'text', 'callout'));

do $$ declare d text; begin
  d := pg_get_functiondef('public.ex_bd_comment_save(uuid,uuid,jsonb)'::regprocedure);
  if position('''check''' in d) = 0 then
    d := replace(d, 'if t.mode <> ''comments'' then raise exception ''این ترانسمیتال در حالت «فقط ثبت وضعیت» صادر شده است.''; end if;', '');
    d := replace(d, 'update ex_bd_comments set body = v_body,', 'update ex_bd_comments set status = case when p_id is null and x.shape = ''check'' then ''internal'' else status end, body = v_body,');
    if position('''check''' in d) = 0 or position('فقط ثبت وضعیت' in d) > 0 then raise exception 'ex_bd_comment_save is not the expected version'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.ex_bd_review(uuid,jsonb,boolean)'::regprocedure);
  if position('if t.mode = ''comments'' and x.result' in d) = 0 then
    d := regexp_replace(d, 'if t\.mode = ''comments'' then\s+if x\.result <> ''approved''', 'if true then if t.mode = ''comments'' and x.result <> ''approved''');
    if position('if t.mode = ''comments'' and x.result' in d) = 0 then raise exception 'ex_bd_review is not the expected version'; end if;
    execute d;
  end if;
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = 'ex_bd_comment_place' and p.pronamespace = 'public'::regnamespace;
  if position('''callout''' in d) = 0 then
    d := replace(d, '''arrow'', ''pen'')', '''arrow'', ''pen'', ''underline'', ''strike'', ''squiggle'', ''caret'', ''check'', ''cross'', ''line'', ''ellipse'', ''text'', ''callout'')');
    if position('''callout''' in d) = 0 then raise exception 'ex_bd_comment_place is not the expected version'; end if;
    execute d;
  end if;
end $$;
notify pgrst, 'reload schema';
