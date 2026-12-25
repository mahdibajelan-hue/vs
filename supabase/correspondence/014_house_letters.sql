-- Letters like the one being written, out of the company's own issued letters: a start that needs no AI model and speaks in the house's own way.
--   cor_alike   the issued letters this person may read whose subject shares the most telling words with this one (a word that is in every subject says little)
-- Confidential letters and letters of other modules are left out. Nothing is stored. And the drawn letterheads get a text a little smaller than their titles.
-- Needs 001 to 013. Idempotent; no begin/commit. Undo: rollback/014_house_letters.sql.
create or replace function cor_words(p text) returns text[] language sql immutable set search_path to 'public' as $f$
  select coalesce(array_agg(distinct w), '{}') from regexp_split_to_table(regexp_replace(translate(lower(coalesce(p, '')), 'يك' || chr(8204), 'یک '), '[^a-zا-یآئؤأءژپچگ]+', ' ', 'g'), '\s+') w
  where char_length(w) > 2 and w <> all (array['برای','این','های','جهت','خصوص','مورد','درباره','موضوع','نامه','پروژه','شرکت','محترم','منظور','پایان','است','شده','انجام','اعلام','ارسال']) $f$;
create or replace function cor_alike(p_project uuid, p_subject text, p_not uuid default null) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare q text[] := cor_words(p_subject);
begin
  if not cor_member() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if cardinality(q) = 0 then return '[]'; end if;
  return (with l as (select id, project_id, letter_date, subject, body, cor_words(subject) ws from (
        select * from cor_letters where dir = 'out' and status = 'issued' and not secret and source_module is null and about is null and id is distinct from p_not and char_length(body) >= 80 order by issued_at desc limit 1000) z where cor_sees(z.id)),
      w as (select x.t, ln(1 + (select count(*) from l)::numeric / (1 + (select count(*) from l where x.t = any (l.ws)))) v from unnest(q) x(t)),
      s as (select l.*, (select sum(v) from w where w.t = any (l.ws)) / nullif((select sum(v) from w), 0) k from l)
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'date', letter_date, 'subject', subject, 'body', body) order by k desc, (project_id is not distinct from p_project) desc, letter_date desc), '[]')
    from (select * from s where k >= 0.3 order by k desc, (project_id is not distinct from p_project) desc, letter_date desc limit 5) b);
end $f$;
revoke all on function cor_words(text), cor_alike(uuid, text, uuid) from public, anon, authenticated;
grant execute on function cor_alike(uuid, text, uuid) to authenticated;
-- only a template nobody has given sizes of its own
update cor_templates set layout = layout || '{"fontSize":12,"toSize":13,"subjectSize":13,"projectSize":13}' where layout->>'style' in ('iran', 'industrial') and layout->>'fontSize' = '13' and not layout ? 'subjectSize';
notify pgrst, 'reload schema';
