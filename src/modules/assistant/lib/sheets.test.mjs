import assert from 'node:assert/strict'
import { computeHealth, DEFAULT_SETTINGS, INDICATORS } from '../../healthcenter/lib/healthCore.ts'
import { deviations } from '../../reporting/lib/analyticsCore.ts'
import { today, facts, input } from '../../reporting/lib/analyticsFixture.mjs'
import { METRICS, OPENED_BY } from './metrics.ts'
import { disagreements, sheetsOf } from './sheets.ts'

const run = (f) => computeHealth({ today, facts: f, site: null, extra: { punchA: 1, htFailed: 0, capaLate: 0, firstRt: null } }, DEFAULT_SETTINGS, null)
const f = facts('a', 'پروژه الف'), h = run(f), sheets = sheetsOf(f, h), of = (d) => sheets.find((s) => s.domain === d).facts, val = (d, id) => of(d).values.find((v) => v.id === id)?.value

// every indicator of the health centre is in the dictionary, with a definition and a domain
for (const d of INDICATORS) { const m = METRICS[d.id]; assert.ok(m && m.label && m.formula && m.source && OPENED_BY[m.domain], d.id) }
// the figures are those of the pages
assert.equal(val('project', 'health'), h.index)
assert.equal(val('project', 'actual'), 30); assert.equal(val('project', 'planned'), 42); assert.equal(val('project', 'gap'), -12)
assert.equal(val('finance', 'cpi'), 0.85); assert.equal(val('finance', 'changes_cost'), 60)
assert.equal(val('issues', 'issues_overdue'), deviations(f).find((d) => d.key === 'issues').variance)
assert.deepEqual(disagreements(f, h), [])
// money, risks and issues stand only on their own sheets: the others are read by people who may not see them
for (const s of sheets) {
  for (const v of s.facts.values) assert.equal(METRICS[v.id].domain, s.domain, v.id)
  if (s.domain !== 'finance') assert.ok(!s.facts.items.some((i) => i.kind === 'change') && !/CPI|VAC|ریال/.test(JSON.stringify(s.facts)), `${s.domain} speaks of money`)
  if (s.domain !== 'finance') assert.ok(!JSON.stringify(s.facts).includes('وزن رشته'), `${s.domain} gives the money weight of a part`)
  if (s.domain !== 'risk') assert.ok(!JSON.stringify(s.facts).includes('تأخیر تحویل لوله'), `${s.domain} names a risk`)
  if (s.domain !== 'issues') assert.ok(!JSON.stringify(s.facts).includes('تأخیر حمل لوله از بندر'), `${s.domain} names an issue`)
}
// nothing recorded is null, never zero
const none = facts('b', 'ب', { issues: null, changes: null, contractValue: null }, { metrics: null, risks: null }), hs = sheetsOf(none, run(none))
for (const id of ['actual', 'issues_open', 'risks_open', 'changes_cost', 'contract_value']) { const v = hs.flatMap((s) => s.facts.values).find((x) => x.id === id); assert.equal(v.value, null, id); assert.equal(v.asOf, null) }
assert.ok(input)
