-- The company's own words: how a name or a term is written in every letter, the ways it should not be written, and its English.
-- Read by whoever works with letters; kept by those who may keep the templates. Idempotent; no begin/commit. Rollback: rollback/008_terms.sql
create table if not exists cor_terms (
  id uuid primary key default gen_random_uuid(), term text not null, wrong text[] not null default '{}', en text not null default '',
  created_by uuid default auth.uid(), updated_at timestamptz not null default now()
);
create unique index if not exists cor_terms_one on cor_terms (term);
alter table cor_terms enable row level security;
revoke all on cor_terms from public, anon, authenticated;
grant select on cor_terms to authenticated;
drop policy if exists cor_terms_sel on cor_terms;
create policy cor_terms_sel on cor_terms for select to authenticated using ((select is_admin_user()) or exists (select 1 from cor_people p where p.user_id = (select auth.uid())));

create or replace function cor_term_save(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare v_id uuid := p_id; v_term text := regexp_replace(btrim(coalesce(p->>'term', '')), '\s+', ' ', 'g'); v_wrong text[];
begin
  if not cor_may_design() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if char_length(v_term) not between 2 and 120 then raise exception 'term_invalid'; end if;
  select coalesce(array_agg(distinct w), '{}') into v_wrong from (select regexp_replace(btrim(x), '\s+', ' ', 'g') w from jsonb_array_elements_text(case when jsonb_typeof(p->'wrong') = 'array' then p->'wrong' else '[]'::jsonb end) x) y where char_length(w) between 2 and 120 and w <> v_term;
  if cardinality(v_wrong) > 12 then raise exception 'term_invalid'; end if;
  if exists (select 1 from cor_terms t where t.id is distinct from p_id and (t.term = v_term or v_term = any (t.wrong) or t.term = any (v_wrong) or t.wrong && v_wrong)) then raise exception 'term_taken'; end if;
  if v_id is null then
    if (select count(*) from cor_terms) >= 500 then raise exception 'term_invalid'; end if;
    insert into cor_terms (term) values (v_term) returning id into v_id;
  end if;
  update cor_terms set term = v_term, wrong = v_wrong, en = left(btrim(coalesce(p->>'en', '')), 160), updated_at = now() where id = v_id;
  if not found then raise exception 'not_found'; end if;
  return v_id;
end $f$;
create or replace function cor_term_remove(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
begin if not cor_may_design() then raise exception 'not_allowed' using errcode = '42501'; end if; delete from cor_terms where id = p_id; end $f$;
revoke all on function cor_term_save(uuid, jsonb), cor_term_remove(uuid) from public, anon, authenticated;
grant execute on function cor_term_save(uuid, jsonb), cor_term_remove(uuid) to authenticated;
notify pgrst, 'reload schema';
