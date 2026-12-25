-- The built-in editor learns from use, without any outside service: a small correction the writers accept (or a signer makes by hand) three times becomes a
-- suggestion of its own, one they keep refusing goes quiet, and the sentences the company uses again and again are offered for new letters.
-- Only words are kept, never a letter; no figures. Needs 001, 009. Idempotent; no begin/commit. Undo: rollback/010_lessons.sql.
create table if not exists cor_lessons_log (
  wrong text not null, good text not null, user_id uuid not null default auth.uid(), yes int not null default 0, no int not null default 0, at timestamptz not null default now(), primary key (wrong, good, user_id)
);
alter table cor_lessons_log enable row level security;
revoke all on cor_lessons_log from public, anon, authenticated;

create or replace function cor_learn(p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare x record;
begin
  if not cor_member() then raise exception 'not_allowed' using errcode = '42501'; end if;
  for x in select regexp_replace(btrim(v->>'w'), '\s+', ' ', 'g') w, regexp_replace(btrim(v->>'g'), '\s+', ' ', 'g') g, coalesce((v->>'ok')::boolean, false) ok from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality z(v, o) where o <= 20 loop
    if x.w is null or x.g is null or x.w = x.g or char_length(x.w) not between 2 and 60 or char_length(x.g) not between 2 and 60 or (x.w || x.g) ~ '[0-9۰-۹٠-٩@]' then continue; end if;
    insert into cor_lessons_log as t (wrong, good, yes, no) values (x.w, x.g, x.ok::int, (not x.ok)::int) on conflict (wrong, good, user_id) do update set yes = t.yes + excluded.yes, no = t.no + excluded.no, at = now();
  end loop;
end $f$;
create or replace function cor_lessons() returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not cor_member() then return '{}'; end if;
  return jsonb_build_object(
    'learned', coalesce((select jsonb_agg(jsonb_build_object('wrong', wrong, 'good', good, 'n', y)) from (select wrong, good, sum(yes) y from cor_lessons_log group by wrong, good having sum(yes) >= 3 and sum(yes) > 2 * sum(no) order by 3 desc limit 200) q), '[]'),
    'quiet', coalesce((select jsonb_agg(wrong) from (select wrong from cor_lessons_log group by wrong, good having sum(no) >= 3 and sum(no) > 2 * sum(yes) limit 200) q), '[]'),
    -- whole sentences of issued letters this person may read, used in at least two of them; one with a figure or a code belongs to its own letter
    'phrases', coalesce((select jsonb_agg(jsonb_build_object('text', t, 'n', n) order by n desc, t) from (
      select t, count(distinct id) n from (select l.id, btrim(regexp_replace(s, '\s+', ' ', 'g')) t from (select * from cor_letters where dir = 'out' and status = 'issued' and not secret and source_module is null order by issued_at desc limit 500) l, regexp_split_to_table(l.body, '(?<=[.؟!])\s+|\n+') s where cor_sees(l.id)) q
      where char_length(t) between 25 and 260 and t !~ '[0-9۰-۹A-Za-z]' group by t having count(distinct id) >= 2 order by 2 desc limit 40) w), '[]'));
end $f$;
revoke all on function cor_learn(jsonb), cor_lessons() from public, anon, authenticated;
grant execute on function cor_learn(jsonb), cor_lessons() to authenticated;
notify pgrst, 'reload schema';
