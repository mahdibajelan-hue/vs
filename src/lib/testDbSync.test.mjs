import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { behind, footprints } from '../../deploy/test-db/sync.mjs'

const sql = { a: 'create table if not exists t1 (id int); create or replace function f1() returns int; create function f2(x int) returns int;', b: 'alter table t1 add column if not exists c1 int, add column c2 text; drop function if exists f2(int); create or replace function f1() returns text;', c: '-- create table no_table (\ncreate table public.t2 (id int);' }
const feet = footprints(['a', 'b', 'c'], (f) => sql[f])
assert.deepEqual(feet, { table: { t1: 'a', t2: 'c' }, fn: { f1: 'b' }, column: { 't1.c1': 'b', 't1.c2': 'b' } })
assert.deepEqual(behind(['a', 'b', 'c'], feet, { table: new Set(['t1']), fn: new Set(['f1']), column: new Set(['t1.c1']) }), [{ file: 'b', missing: ['t1.c2'] }, { file: 'c', missing: ['t2'] }])
// the real list can be read, and the newest files are recognised
const files = readFileSync('deploy/server/sql-updates.txt', 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean)
const real = footprints(files, (f) => readFileSync(f, 'utf8'))
assert.equal(real.fn.pssr_sign, 'supabase/pssr/006_server_approval.sql'); assert.equal(real.table.mtl_inspections, 'supabase/material/021_third_party_inspection.sql')
console.log('test database list: ok')
