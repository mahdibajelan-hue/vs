#!/usr/bin/env python3
"""Builds the SQL that brings this server's competency data (comp_* and personality_* tables) into the cloud database.

Called by copy-competency-to-cloud.sh, which passes the connections in the environment. It reads the table structure
of both databases, then writes one SQL file that, run on the cloud in one transaction:
  - adds the user accounts made only on this server (account, login, profile, module access, signature)
  - puts each competency table's rows of this server into a temporary table and compares them with the cloud's:
      new here             -> added
      changed here         -> the cloud row is replaced (this server's copy is the record)
      clashing cloud row   -> removed where nothing depends on it (same record or role under another id)
      the same             -> left alone
    rows that exist only in the cloud are never touched or removed
  - prints what it found, then ends with ROLLBACK (check) or COMMIT (--apply).
The file holds the rows themselves, so the caller keeps it in a private folder and deletes it at the end.

Environment: DB (container), SRC_CONN + PGPASSWORD (cloud), OUT (the SQL file), APPLY (1 = commit)
"""
import json
import os
import re
import subprocess
import sys

DB = os.environ.get("DB", "supabase-db")
OUT = os.environ["OUT"]
APPLY = os.environ.get("APPLY") == "1"
MODULE = re.compile(r"^(comp|personality)_")
SKIP = re.compile(r"_backup_\d+$")  # one-off copies of a table, not module data
USER_TABLES = [("public", "profiles"), ("public", "rasta_user_module_access"), ("public", "user_signatures")]


def here_cmd(*args):
    return ["docker", "exec", DB, "psql", "-h", "localhost", "-U", "supabase_admin", "-d", "postgres", "-X", "-q", "-v", "ON_ERROR_STOP=1", *args]


def cloud_cmd(*args):
    return ["docker", "exec", "-e", "PGPASSWORD=" + os.environ["PGPASSWORD"], DB, "psql", os.environ["SRC_CONN"], "-X", "-q", "-v", "ON_ERROR_STOP=1", *args]


CATALOG = r"""
select coalesce(json_agg(json_build_object(
  's', n.nspname, 't', c.relname,
  'cols', (select json_agg(json_build_object('n', a.attname, 'gen', a.attgenerated <> '', 'ident', a.attidentity <> '') order by a.attnum)
           from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped),
  'pk', (select json_agg(a.attname order by array_position(p.conkey, a.attnum)) from pg_constraint p
         join pg_attribute a on a.attrelid = p.conrelid and a.attnum = any(p.conkey) where p.conrelid = c.oid and p.contype = 'p'),
  -- every unique index other than the primary key (constraints, partial «one lead per panel», expressions
  -- «md5(stem)»): its key expressions, its WHERE clause and the columns it reads
  'uniq', (select json_agg(json_build_object(
              'keys', (select json_agg(pg_get_indexdef(i.indexrelid, k, true) order by k) from generate_series(1, i.indnkeyatts) k),
              'pred', pg_get_expr(i.indpred, i.indrelid, true),
              'cols', (select json_agg(a.attname) from pg_attribute a where a.attrelid = c.oid and a.attnum > 0
                         and (a.attnum = any(i.indkey::int2[]) or a.attnum in (select d.refobjsubid from pg_depend d
                              where d.classid = 'pg_class'::regclass and d.objid = i.indexrelid and d.refobjid = c.oid)))))
           from pg_index i where i.indrelid = c.oid and i.indisunique and not i.indisprimary),
  'refd', exists (select 1 from pg_constraint f where f.confrelid = c.oid and f.contype = 'f'))), '[]')
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r' and ((n.nspname = 'public' and (c.relname ~ '^(comp|personality)_' or c.relname in ('profiles', 'rasta_user_module_access', 'user_signatures')))
                        or (n.nspname = 'auth' and c.relname in ('users', 'identities')))
"""


def catalog(cmd):
    out = subprocess.run(cmd("-tA", "-c", CATALOG), check=True, capture_output=True, text=True).stdout
    return {(t["s"], t["t"]): t for t in json.loads(out)}


def q(name):
    return '"' + name.replace('"', '""') + '"'


def lit(s):
    return "'" + s.replace("'", "''") + "'"


here, cloud = catalog(here_cmd), catalog(cloud_cmd)
notes = []


def shared_cols(key):
    """columns both sides can write (generated columns are computed, never copied)"""
    h = {c["n"]: c for c in here[key]["cols"] if not c["gen"]}
    cl = {c["n"]: c for c in cloud[key]["cols"] if not c["gen"]}
    only_here = [n for n in h if n not in cl]
    if only_here:
        notes.append(f"{key[0]}.{key[1]}: column(s) only on this server, not copied: {', '.join(only_here)}")
    return [n for n in h if n in cl], cl


def stage(f, key, cols, where=""):
    """a temporary table on the cloud with this server's rows (the data follows inline, as in a pg_dump file)"""
    s, t = key
    tmp = f"s_{s}_{t}"
    collist = ", ".join(q(c) for c in cols)
    f.write(f"create temp table {q(tmp)} as select {collist} from {q(s)}.{q(t)} with no data;\n")
    f.write(f"copy {q(tmp)} ({collist}) from stdin;\n")
    f.flush()
    sel = f"select {collist} from {q(s)}.{q(t)}{where}"
    subprocess.run(here_cmd("-c", f"\\copy ({sel}) to stdout"), check=True, stdout=f)
    f.write("\\.\n")
    return tmp


def row(alias, cols):
    return "row(" + ", ".join(f"{alias}.{q(c)}" for c in cols) + ")::text"


with open(OUT, "w") as f:
    f.write("set client_min_messages = warning;\nbegin;\nset local session_replication_role = replica;\n")
    f.write("create temp table _rep (tbl text, here int, added int, updated int, cloud_newer int, same int);\n")
    f.write("create temp table _twins (tbl text, twins int, server_newer int, has_children boolean);\n")

    # 1. accounts made only on this server
    for key in [("auth", "users"), ("auth", "identities")] + USER_TABLES:
        if key not in here or key not in cloud:
            notes.append(f"{key[0]}.{key[1]}: missing on one side, skipped")
    ucols, _ = shared_cols(("auth", "users"))
    stage(f, ("auth", "users"), ucols)
    f.write("create temp table _new_users as select id, email from s_auth_users s where not exists (select 1 from auth.users u where u.id = s.id);\n")
    f.write("""do $$ declare e text; begin
  select string_agg(n.email, ', ') into e from _new_users n join auth.users u on lower(u.email) = lower(n.email);
  if e is not null then raise exception 'These people already have a cloud account under another id: %%. Nothing was changed.', e; end if;
end $$;\n""".replace("%%", "%"))
    cl = ", ".join(q(c) for c in ucols)
    f.write(f"insert into auth.users ({cl}) select {cl} from s_auth_users where id in (select id from _new_users);\n")
    f.write("insert into _rep select 'accounts (auth.users)', (select count(*) from s_auth_users), (select count(*) from _new_users), 0, 0, (select count(*) from s_auth_users) - (select count(*) from _new_users);\n")
    for key, ucol in [(("auth", "identities"), "user_id")] + [(k, "id" if k[1] == "profiles" else "user_id") for k in USER_TABLES]:
        if key not in here or key not in cloud:
            continue
        cols, _ = shared_cols(key)
        tmp = stage(f, key, cols)
        cl = ", ".join(q(c) for c in cols)
        f.write(f"insert into {q(key[0])}.{q(key[1])} ({cl}) select {cl} from {q(tmp)} where {q(ucol)} in (select id from _new_users) on conflict do nothing;\n")

    # 2. the competency tables
    for key in sorted(k for k in here if k[0] == "public" and MODULE.match(k[1]) and not SKIP.search(k[1])):
        if key not in cloud:
            notes.append(f"{key[1]}: table only on this server, not copied")
            continue
        pk = cloud[key]["pk"] or []
        if not pk:
            notes.append(f"{key[1]}: no primary key, not copied")
            continue
        cols, clcols = shared_cols(key)
        if any(p not in cols for p in pk):
            notes.append(f"{key[1]}: key columns differ, not copied")
            continue
        tmp, tq = stage(f, key, cols), f"public.{q(key[1])}"
        cl = ", ".join(q(c) for c in cols)
        ident_pk = len(pk) == 1 and clcols[pk[0]]["ident"]
        if ident_pk:
            # a number the database hands out (1, 2, 3 …): the same number can mean different rows on the two sides,
            # so rows are matched by their content and new ones get the cloud's next number
            rest = [c for c in cols if c != pk[0]]
            rl = ", ".join(q(c) for c in rest)
            same = f"exists (select 1 from {tq} t where {row('t', rest)} = {row('s', rest)})"
            f.write(f"insert into _rep select {lit(key[1])}, count(*), count(*) filter (where not {same}), 0, 0, count(*) filter (where {same}) from {q(tmp)} s;\n")
            f.write(f"insert into {tq} ({rl}) select {rl} from {q(tmp)} s where not {same};\n")
            continue
        # «twins»: a cloud row with another id that clashes with a row of this server on a unique key (a score of the same
        # assessment and competency recalculated on each side; a second «lead» of the same panel). This server's copy is
        # the record: where nothing else depends on the cloud row it is removed; otherwise the copy stops with the list.
        # The cloud side counts only rows this copy does not replace - a row this server also has takes the server's values.
        uniq = [u for u in (cloud[key].get("uniq") or []) if u and u.get("keys") and all(c in cols for c in (u.get("cols") or []))]
        if uniq:
            ts = next((c for c in ("updated_at", "computed_at", "submitted_at", "created_at") if c in cols), None)
            pl = ", ".join(q(p) for p in pk)
            tw = f"tw_{key[1]}"
            parts = []
            for u in uniq:
                ks = ", ".join(f"({k}) as {q('_u' + str(n))}" for n, k in enumerate(u["keys"]))
                wh = f" where ({u['pred']})" if u.get("pred") else ""
                tsc = f", {q(ts)} as _ts" if ts else ""
                on_u = " and ".join(f"t.{q('_u' + str(n))} = s.{q('_u' + str(n))}" for n in range(len(u["keys"])))
                pkdiff = " or ".join(f"t.{q(p)} is distinct from s.{q(p)}" for p in pk)
                newer_s = "true"  # this server's copy wins (decided: what is on this server is the record)
                parts.append(
                    f"select {', '.join(f's.{q(p)} as {q(chr(115) + p)}' for p in pk)}, {', '.join(f't.{q(p)} as {q(chr(116) + p)}' for p in pk)}, {newer_s} as server_newer"
                    f" from (select {pl}{tsc}, {ks} from {q(tmp)}{wh}) s"
                    f" join (select {pl}{tsc}, {ks} from {tq} c{wh}) t on {on_u}"
                    f" where ({pkdiff}) and not exists (select 1 from {q(tmp)} x where {' and '.join(f'x.{q(p)} = t.{q(p)}' for p in pk)})")
            sk = ", ".join(q('s' + p) for p in pk); tk = ", ".join(q('t' + p) for p in pk)
            f.write(f"create temp table {q(tw)} as select {sk}, {tk}, bool_and(bool_and(server_newer)) over (partition by {sk}) as server_newer"
                    f" from ({' union all '.join(parts)}) p group by {sk}, {tk};\n")
            f.write(f"insert into _twins select {lit(key[1])}, count(*), count(*) filter (where server_newer), {'true' if cloud[key].get('refd') else 'false'} from {q(tw)} having count(*) > 0;\n")
            if not cloud[key].get("refd"):
                # the cloud's clashing row gives way
                f.write(f"delete from {tq} where ({pl}) in (select {tk} from {q(tw)} where server_newer);\n")
                f.write(f"delete from {q(tmp)} where ({pl}) in (select {sk} from {q(tw)} where not server_newer);\n")
        on = " and ".join(f"t.{q(p)} = s.{q(p)}" for p in pk)
        differ = f"{row('s', cols)} is distinct from {row('t', cols)}"
        newer = "true"  # this server's copy replaces a different cloud copy, whichever was edited later
        f.write(f"""insert into _rep select {lit(key[1])}, count(*), count(*) filter (where t.ctid is null),
  count(*) filter (where t.ctid is not null and {differ} and {newer}), count(*) filter (where t.ctid is not null and {differ} and not {newer}),
  count(*) filter (where t.ctid is not null and not {differ}) from {q(tmp)} s left join {tq} t on {on};\n""")
        upd = [c for c in cols if c not in pk]
        excl = newer.replace("s.", "excluded.")
        conflict = (f"do update set " + ", ".join(f"{q(c)} = excluded.{q(c)}" for c in upd)
                    + f" where {row('t', cols)} is distinct from {row('excluded', cols)} and {excl}") if upd else "do nothing"
        # two passes: rows that give up a «one per …» role first, then the rows that take one, so a role moving from one
        # row to another on this server never meets itself half-way (unique indexes are checked row by row)
        held = " or ".join(f"coalesce(({u['pred']}), false)" for u in uniq if u.get("pred"))
        for wh in ([f" where not ({held})", f" where ({held})"] if held else [""]):
            f.write(f"insert into {tq} as t ({cl}) select {cl} from {q(tmp)}{wh} on conflict ({', '.join(q(p) for p in pk)}) {conflict};\n")

    f.write("\\pset footer off\n\\echo\n\\echo '    Rows of this server compared with the cloud (added = new, updated = changed here, cloud newer = kept as in the cloud):'\n")
    f.write("select tbl as \"table\", here as \"on this server\", added, updated, cloud_newer as \"cloud newer\", same from _rep where here > 0 order by tbl = 'accounts (auth.users)' desc, tbl;\n")
    f.write("select coalesce(sum(added), 0) as \"rows added\", coalesce(sum(updated), 0) as \"rows updated\" from _rep;\n")
    f.write("\\echo '    New accounts (people who exist only on this server):'\nselect coalesce(string_agg(email, ', '), '(none)') as accounts from _new_users;\n")
    f.write("\\echo '    Same record on both sides under different ids (twins) - newer copy kept where nothing depends on the row:'\n")
    f.write("select tbl as \"table\", twins, server_newer as \"this server newer (replaces cloud)\", twins - server_newer as \"cloud newer (kept)\", case when has_children then 'STOPS: other data depends on these rows' else 'ok' end as action from _twins order by tbl;\n")
    f.write("do $$ begin if exists (select 1 from _twins where has_children) then raise exception 'Twins in tables other data depends on (see the list above) - nothing was changed. Send this list.'; end if; end $$;\n")
    f.write("commit;\n" if APPLY else "rollback;\n")

for n in notes:
    print("    ! " + n)
