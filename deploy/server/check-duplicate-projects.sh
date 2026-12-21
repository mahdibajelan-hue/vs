#!/usr/bin/env bash
# Read-only: lists master projects whose name matches a word (default: اهواز)
# and counts every row that references each one (and its issue/office mirror).
# Nothing is changed. Usage: bash check-duplicate-projects.sh [word]
set -euo pipefail
DB="${DB_CONTAINER:-supabase-db}"
WORD="${1:-اهواز}"
docker exec -i "$DB" psql -h localhost -U supabase_admin -d postgres -X -q -v word="$WORD" <<'SQL'
begin transaction read only;
select set_config('chk.word', :'word', true);
do $$
declare mp record; ip record; fk record; n bigint; total bigint;
begin
  for mp in select id, project_code, official_name, created_at from master_projects
             where official_name ilike '%' || current_setting('chk.word') || '%'
                or coalesce(short_name, '') ilike '%' || current_setting('chk.word') || '%'
             order by created_at loop
    raise notice '==== master % | % | % | %', mp.id, coalesce(mp.project_code, '-'), mp.official_name, mp.created_at::date;
    total := 0;
    for fk in select c.conrelid::regclass::text tbl, a.attname col
                from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
               where c.contype = 'f' and c.confrelid = 'master_projects'::regclass loop
      execute format('select count(*) from %s where %I = $1', fk.tbl, fk.col) into n using mp.id;
      if n > 0 then raise notice '   % rows in %.%', n, fk.tbl, fk.col; total := total + n; end if;
    end loop;
    for ip in select id, name from im_projects where master_ref_id = mp.id loop
      raise notice '   mirror im_projects % | %', ip.id, ip.name;
      for fk in select c.conrelid::regclass::text tbl, a.attname col
                  from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
                 where c.contype = 'f' and c.confrelid = 'im_projects'::regclass loop
        execute format('select count(*) from %s where %I = $1', fk.tbl, fk.col) into n using ip.id;
        if n > 0 then raise notice '      % rows in %.%', n, fk.tbl, fk.col; total := total + n; end if;
      end loop;
      select count(*) into n from ofc_settings where ip.id = any(review_projects);
      if n > 0 then raise notice '      chosen in office settings (review_projects)'; end if;
    end loop;
    raise notice '   TOTAL linked rows: %', total;
  end loop;
end $$;
rollback;
SQL
