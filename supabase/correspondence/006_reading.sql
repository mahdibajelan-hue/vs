-- «مکاتبات»: which letters each person has opened, and the signatures of a transmittal beside its registered entry.
--   cor_reads         one row for each letter a person has opened; the list shows the others as unread. Everybody sees only his own rows
--   cor_letter_signs  who issued and who received a transmittal, with the picture of the signature, for whoever may open its letter
-- Needs 001-004, execution/094. Idempotent. Undo: rollback/006_reading.sql.
create table if not exists cor_reads (
  user_id uuid not null default auth.uid() references profiles (id) on delete cascade, letter_id uuid not null references cor_letters (id) on delete cascade, at timestamptz not null default now(), primary key (user_id, letter_id)
);
create index if not exists cor_reads_letter on cor_reads (letter_id);
alter table cor_reads enable row level security;
revoke all on cor_reads from anon, authenticated; grant select on cor_reads to authenticated;
drop policy if exists cor_reads_sel on cor_reads;
create policy cor_reads_sel on cor_reads for select to authenticated using (user_id = (select auth.uid()));

create or replace function cor_read_set(p_ids uuid[], p_read boolean default true) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_read then insert into cor_reads (user_id, letter_id) select auth.uid(), l.id from cor_letters l where l.id = any (p_ids) and cor_sees(l.id) on conflict do nothing;
  else delete from cor_reads where user_id = auth.uid() and letter_id = any (p_ids); end if;
end $f$;

create or replace function cor_letter_signs(p_id uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare l cor_letters; v jsonb;
begin
  if not cor_sees(p_id) then return '[]'; end if;
  select * into l from cor_letters where id = p_id;
  if l.source_id is null or l.source_module !~ '^(bd|dd)_transmittal$' then return '[]'; end if;
  execute format('select coalesce(jsonb_agg(jsonb_build_object(''kind'', kind, ''user_id'', user_id, ''name'', name, ''title'', title, ''image'', image, ''at'', at, ''method'', method) order by at), ''[]'') from %I where ref_id = $1 and kind in (''tr_issue'', ''tr_receive'')', 'ex_' || left(l.source_module, 2) || '_signs') into v using l.source_id;
  return v;
end $f$;
revoke all on function cor_read_set(uuid[], boolean), cor_letter_signs(uuid) from public, anon;
grant execute on function cor_read_set(uuid[], boolean), cor_letter_signs(uuid) to authenticated;
notify pgrst, 'reload schema';
