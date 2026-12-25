-- The look of one letter, chosen by its writer, and the slogans of an occasion.
--   cor_letters.look   {fontSize, lead, top}: the size of the text, the space between its lines, and the line at the top («باسمه تعالی», a slogan or nothing).
--                      It is over the look of the template until the letter is signed; the signed letter keeps its whole look in «layout», as before
--   cor_slogans        a line for a week or an occasion: offered at the top of every new letter written in its days
-- Needs 001 to 011. Idempotent; no begin/commit. Undo: rollback/012_letter_look.sql.
alter table cor_letters add column if not exists look jsonb not null default '{}';
do $$ declare d text; a text; begin
  d := pg_get_functiondef('public.cor_save(uuid,jsonb)'::regprocedure);
  if position('look = ' in d) = 0 then
    a := 'cc = coalesce(p->>''cc'', '''')'; if position(a in d) = 0 then raise exception 'cor_save is not the expected version'; end if;
    execute replace(d, a, 'look = case when jsonb_typeof(p->''look'') = ''object'' and length((p->''look'')::text) < 1000 then p->''look'' else look end, ' || a);
  end if;
  d := pg_get_functiondef('public.cor_open(uuid)'::regprocedure);
  if position('l.look' in d) = 0 then
    a := '''to_users'', to_jsonb(l.to_users)'; if position(a in d) = 0 then raise exception 'cor_open is not the expected version'; end if;
    execute replace(d, a, a || ', ''look'', l.look');
  end if;
end $$;

create table if not exists cor_slogans (
  id uuid primary key default gen_random_uuid(), text text not null check (length(btrim(text)) between 2 and 120), from_date date not null, to_date date not null, created_by uuid default auth.uid(), created_at timestamptz not null default now(), check (to_date >= from_date)
);
alter table cor_slogans enable row level security;
revoke all on cor_slogans from public, anon, authenticated;
grant select on cor_slogans to authenticated;
drop policy if exists cor_slogans_sel on cor_slogans;
create policy cor_slogans_sel on cor_slogans for select to authenticated using (cor_member());
create or replace function cor_slogan_save(p_id uuid, p_text text, p_from date, p_to date) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare v uuid := p_id;
begin
  if not cor_may_design() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_text, ''))) not between 2 and 120 or p_from is null or p_to is null or p_to < p_from then raise exception 'slogan_invalid'; end if;
  if v is null then insert into cor_slogans (text, from_date, to_date) values (btrim(p_text), p_from, p_to) returning id into v;
  else update cor_slogans set text = btrim(p_text), from_date = p_from, to_date = p_to where id = v; if not found then raise exception 'not_found'; end if; end if;
  return v;
end $f$;
create or replace function cor_slogan_remove(p_id uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
begin if not cor_may_design() then raise exception 'not_allowed' using errcode = '42501'; end if; delete from cor_slogans where id = p_id; end $f$;
revoke all on function cor_slogan_save(uuid, text, date, date), cor_slogan_remove(uuid) from public, anon, authenticated;
grant execute on function cor_slogan_save(uuid, text, date, date), cor_slogan_remove(uuid) to authenticated;
notify pgrst, 'reload schema';
