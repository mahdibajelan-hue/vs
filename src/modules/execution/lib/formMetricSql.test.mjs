import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BASE_FORMS } from './formCatalog.ts'
// the database counts the minutes with the same counters as the app: supabase/execution/095, ex_form_metric()
const sql = readFileSync(new URL('../../../../supabase/execution/095_minutes_in_statements.sql', import.meta.url), 'utf8')
const body = sql.slice(sql.indexOf('ex_form_metric()\nreturns'), sql.indexOf('create or replace function public.ex_num'))
const inSql = [...body.matchAll(/^\s+\(('.*')\),?$/gm)].map((m) => m[1].split(/',\s*'/).map((x) => x.replace(/^'|'$/g, '')).join('|')).sort()
const inApp = BASE_FORMS.flatMap((f) => f.metrics.map((m) => [f.key, m.key, m.op, (m.fields ?? []).join(','), m.groupBy ?? '', m.where?.field ?? '', m.where?.eq ?? ''].join('|'))).sort()
assert.ok(inApp.length > 40)
assert.deepEqual(inSql, inApp, 'a counter changed: write a new migration that replaces ex_form_metric()')
console.log('counters in the database = counters in the app: ok')
