#!/usr/bin/env bash
# Farin PMIS — «دستیار جلسه»: where the time of one set of minutes went. It only reads, and shows only times and counts: no words, no names.
#   bash /opt/farin-src/deploy/server/voice-times.sh              the minutes analysed last
#   bash /opt/farin-src/deploy/server/voice-times.sh 1405-008     the minutes with this number
set -euo pipefail
want=${1:-}; [[ "$want" =~ ^[0-9-]*$ ]] || { echo "Write only digits, for example: 1405-008"; exit 1; }
docker exec -i "${DB_CONTAINER:-supabase-db}" psql -h localhost -U supabase_admin -d postgres -X -q -t -A -v ON_ERROR_STOP=1 -v want="$want" <<'SQL'
set client_min_messages = error;
create temp table m as select x.id, translate(x.code, '۰۱۲۳۴۵۶۷۸۹', '0123456789') code from ofc_minutes x
 where x.deleted_at is null and exists (select 1 from ofc_vc_records r where r.minutes_id = x.id) and (:'want' = '' or translate(x.code, '۰۱۲۳۴۵۶۷۸۹', '0123456789') like '%' || :'want')
 order by (select max(at) from ofc_vc_runs u where u.minutes_id = x.id) desc nulls last limit 1;
select case when count(*) = 0 then 'No minutes with a recording were found for this number.' else 'minutes ' || right(max(code), 8) end from m;
with r as (select v.kind, v.created_at, v.ms, (select min(created_at) from ofc_vc_parts p where p.record_id = v.id) a, (select max(created_at) from ofc_vc_parts p where p.record_id = v.id) b, (select count(*) from ofc_vc_parts p where p.record_id = v.id) n from ofc_vc_records v join m on m.id = v.minutes_id)
select format('1 sound      %s, %s s long: %s pieces on the server; first after %s s, last after %s s', kind, ms / 1000, n, round(extract(epoch from a - created_at)), round(extract(epoch from b - created_at))) from r order by created_at;
select format('2 text       %s turns (%s written, %s empty, %s failed), %s characters; asked %s, engine %s', count(*), count(*) filter (where state = 'done'), count(*) filter (where state = 'empty'), count(*) filter (where state = 'failed'), sum(length(text)), to_char(min(at) at time zone 'Asia/Tehran', 'HH24:MI:SS'), max(engine)) from ofc_vc_segments s join m on m.id = s.minutes_id where s.part_id is not null having count(*) > 0;
-- the button writes first and then analyses: from the asking to the first analysis after it is the writing
select format('             from asking to the first analysis: %s s', round(extract(epoch from min(u.at) - max(s.at)))) from m join ofc_vc_runs u on u.minutes_id = m.id join lateral (select min(at) at from ofc_vc_segments where minutes_id = m.id and part_id is not null) s on u.at > s.at having count(*) > 0;
select format('3 analysis   %s: %s, %s turns, %s', to_char(u.at at time zone 'Asia/Tehran', 'HH24:MI:SS'), u.state, u.turns, coalesce('took ' || round(extract(epoch from (select min(i.created_at) from ofc_vc_items i where i.run_id = u.id) - u.at)) || ' s', 'its proposals were replaced later')) || coalesce(', model ' || nullif(u.model, ''), '') || coalesce(', note ' || nullif(u.error, ''), '') from ofc_vc_runs u join m on m.id = u.minutes_id order by u.at desc limit 5;
select format('  step %s  %s  %s s  n=%s  %s', rpad(t.step, 8), to_char(t.at at time zone 'Asia/Tehran', 'HH24:MI:SS'), round(t.ms / 1000.0, 1), t.n, t.note) from ofc_vc_times t join m on m.id = t.minutes_id order by t.at desc limit 60;
SQL
