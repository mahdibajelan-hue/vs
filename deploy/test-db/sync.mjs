// Brings the test database level with the server: the SQL files of deploy/server/sql-updates.txt that it does not have yet
// are run there, in order, each one whole or not at all (as deploy/server/auto-update.sh does on the server). Run by
// .github/workflows/test-db.yml with the address in the TEST_DB_URL secret; it refuses any other database.
//   node deploy/test-db/sync.mjs           run what is missing, then report what still differs
//   node deploy/test-db/sync.mjs --report  only report
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const TEST_PROJECT = 'chtsobdbmszmxhlzeoxu'

/** what each file leaves behind that no later file replaces: tables, functions, columns */
export function footprints(files, read) {
  const table = {}, fn = {}, column = {}
  for (const f of files) {
    const s = read(f).replace(/--.*$/gm, '')
    for (const m of s.matchAll(/create table (?:if not exists )?(?:public\.)?"?(\w+)"?/gi)) table[m[1].toLowerCase()] ??= f
    for (const m of s.matchAll(/alter table (?:if exists )?(?:only )?(?:public\.)?"?(\w+)"?([^;]*)/gi)) for (const c of m[2].matchAll(/add column (?:if not exists )?"?(\w+)"?/gi)) column[`${m[1]}.${c[1]}`.toLowerCase()] ??= f
    // in the order they stand: a function dropped and made again in one file is there afterwards
    for (const m of s.matchAll(/(drop|create(?: or replace)?) function (?:if exists )?([^;$]*)/gi)) {
      if (/^drop/i.test(m[1])) for (const x of m[2].matchAll(/(?:public\.)?(\w+)\s*(?=\()/g)) delete fn[x[1].toLowerCase()]
      else { const n = m[2].match(/^(?:public\.)?"?(\w+)/)?.[1]?.toLowerCase(); if (n) fn[n] = f }
    }
    for (const m of s.matchAll(/drop table (?:if exists )?([^;]*)/gi)) for (const x of m[1].matchAll(/(?:public\.)?(\w+)/g)) delete table[x[1].toLowerCase()]
    for (const m of s.matchAll(/drop column (?:if exists )?"?(\w+)"?/gi)) for (const k of Object.keys(column)) if (k.endsWith(`.${m[1].toLowerCase()}`)) delete column[k]
  }
  return { table, fn, column }
}
/** files with something of theirs missing from the database */
export function behind(files, feet, has) {
  const gone = new Map()
  for (const kind of ['table', 'fn', 'column']) for (const [name, f] of Object.entries(feet[kind])) if (!has[kind].has(name)) gone.set(f, [...(gone.get(f) ?? []), name])
  return files.filter((f) => gone.has(f)).map((f) => ({ file: f, missing: gone.get(f) }))
}

function main() {
  const url = process.env.TEST_DB_URL ?? ''
  if (!url) { console.log('::notice::TEST_DB_URL is not set: the test database was not brought up to date'); return 0 }
  if (!url.includes(TEST_PROJECT)) { console.log('::error::TEST_DB_URL is not the test project'); return 1 }
  // the address goes in the environment, never on a command line or in the log
  const psql = (sql, extra = []) => spawnSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', ...extra], { input: sql, encoding: 'utf8', env: { ...process.env, PGDATABASE: url, PGCONNECT_TIMEOUT: '20' }, maxBuffer: 1 << 26 })
  const ask = (sql) => { const r = psql(sql, ['-t', '-A']); if (r.status !== 0) throw new Error(r.stderr.split(url).join('…').slice(0, 800)); return r.stdout.split('\n').filter(Boolean) }
  const files = readFileSync('deploy/server/sql-updates.txt', 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean)
  const feet = footprints(files, (f) => readFileSync(f, 'utf8'))
  const has = () => ({
    table: new Set(ask("select tablename from pg_tables where schemaname = 'public'")), fn: new Set(ask("select proname from pg_proc where pronamespace = 'public'::regnamespace")),
    column: new Set(ask("select table_name || '.' || column_name from information_schema.columns where table_schema = 'public'")),
  })
  const first = ask("select to_regclass('farin_ops.applied_sql') is null")[0] === 't'
  if (process.argv.includes('--report')) { report(behind(files, feet, has())); return 0 }
  ask('create schema if not exists farin_ops; revoke all on schema farin_ops from public; create table if not exists farin_ops.applied_sql (file text primary key, applied_at timestamptz not null default now(), commit text)')
  if (first) {
    // the list starts now: a file whose tables, functions and columns are all there was run by hand before
    const late = new Set(behind(files, feet, has()).map((x) => x.file)), done = files.filter((f) => !late.has(f))
    ask(`insert into farin_ops.applied_sql (file, commit) values ${done.map((f) => `('${f}', 'found')`).join(',')} on conflict do nothing`)
    console.log(`first run: ${done.length} files found in place, ${late.size} to run`)
  }
  const applied = new Set(ask('select file from farin_ops.applied_sql')), failed = []
  for (const f of files.filter((x) => !applied.has(x))) {
    const r = psql(`${readFileSync(f, 'utf8')}\ninsert into farin_ops.applied_sql (file, commit) values ('${f}', '${(process.env.GITHUB_SHA ?? '').slice(0, 8)}');\n`, ['--single-transaction'])
    if (r.status === 0) console.log(`  ok ${f}`)
    else { failed.push(f); console.log(`::error::${f}: ${r.stderr.split(url).join('…').split('\n').filter((l) => /ERROR|DETAIL/.test(l)).join(' ').slice(0, 400)}`); break }
  }
  ask("notify pgrst, 'reload schema'")
  report(behind(files, feet, has()))
  return failed.length ? 1 : 0
}
function report(list) {
  if (!list.length) { console.log('the test database is level with the server list'); return }
  for (const x of list) console.log(`::warning::${x.file}: missing ${x.missing.slice(0, 8).join(', ')}${x.missing.length > 8 ? ` and ${x.missing.length - 8} more` : ''}`)
}
if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main())
