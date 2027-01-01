import assert from 'node:assert/strict'
import { computeHealth, DEFAULT_SETTINGS } from '../../healthcenter/lib/healthCore.ts'
import { today, facts } from '../../reporting/lib/analyticsFixture.mjs'
import { answer, say } from './answer.ts'
import { METRICS } from './metrics.ts'
import { planOf, TOOLS } from './plan.ts'
import { sheetsOf } from './sheets.ts'

const page = (id, name, over) => { const f = facts(id, name, over), h = computeHealth({ today, facts: f, site: null, extra: { punchA: 1, htFailed: 0, capaLate: 0, firstRt: null } }, DEFAULT_SETTINGS, null); return { id, name, day: today, sheets: Object.fromEntries(sheetsOf(f, h).map((s) => [s.domain, structuredClone(s.facts)])) } }
const A = page('a', 'پروژه الف'), B = page('b', 'پروژه ب'), names = [A, B].map((p) => ({ id: p.id, name: p.name }))
const m = (pages, more = {}) => ({ today, names, pages, ...more }), one = (tool, more = {}) => ({ tool, projects: ['a'], all: false, sure: true, ...more }), all = (tool, more = {}) => ({ tool, projects: [], all: true, sure: true, ...more })
const set = (p, id, v) => { const f = p.sheets[METRICS[id].domain].values.find((x) => x.id === id); f.value = v; return p }
const text = (r) => JSON.stringify([r.lead, r.lines, r.say, r.notes])

// every tool answers, says what it understood, and speaks at most three sentences' worth of lines
const EXTRA = { chat: { chat: 'hi' }, topic: { topic: 'land' }, draft: { draft: { kind: 'action', title: 'پیگیری نقشه', due: null } } }
for (const tool of Object.keys(TOOLS)) for (const p of [one(tool, { metric: 'gap', ...EXTRA[tool] }), all(tool, { metric: 'gap', ...EXTRA[tool] })]) {
  const r = answer(p, m(p.all ? [A, B] : [A])); assert.ok((r.understood || ['chat', 'command'].includes(tool)) && r.lead && r.say, tool); assert.ok(!/undefined|NaN|null/.test(text(r)), `${tool}: ${text(r)}`)
}
// a figure in a line is the figure of the sheet, with its date, source and formula
for (const tool of ['project', 'deviations', 'finance', 'portfolio', 'compare', 'figure']) for (const l of answer(tool === 'portfolio' || tool === 'compare' ? all(tool) : one(tool, { metric: 'gap' }), m(tool === 'portfolio' || tool === 'compare' ? [A, B] : [A])).lines) for (const e of l.evidence ?? []) {
  assert.ok(e.source && e.formula && 'asOf' in e, `${tool} ${l.text}`); assert.ok(`${l.text} ${l.sub ?? ''}`.includes(e.value), `${l.text} without ${e.value}`)
}
assert.match(answer(one('project'), m([A])).lead, /۱۲ واحد درصد عقب‌تر از برنامه/)
assert.equal(say('gap', 3), '۳ واحد درصد جلوتر از برنامه'); assert.equal(say('gap', 0), 'هم‌گام با برنامه')

// closed is not the same as not recorded, and neither is zero
const shut = structuredClone(A); delete shut.sheets.finance; delete shut.sheets.risk; delete shut.sheets.issues
assert.match(answer(one('finance'), m([shut])).lead, /باز نیست/); assert.match(answer(one('risks'), m([shut])).lead, /باز نیست/); assert.match(answer(one('figure', { metric: 'cpi' }), m([shut])).lead, /باز نیست/)
for (const tool of Object.keys(TOOLS)) { const t = text(answer(one(tool, { metric: 'spi' }), m([shut]))); assert.ok(!/ریال|عملکرد هزینه|تأخیر تحویل لوله|تأخیر حمل لوله از بندر|وزن رشته/.test(t), `${tool}: ${t}`) }
const blank = set(structuredClone(A), 'cpi', null); assert.match(answer(one('figure', { metric: 'cpi' }), m([blank])).lead, /ثبت نشده است/); assert.ok(!/۰/.test(answer(one('figure', { metric: 'cpi' }), m([blank])).lead))
assert.match(answer(one('project'), m([])).lead, /هنوز عددی/)

// the worst first, for a figure where less is worse and one where more is worse
const bad = set(set(structuredClone(B), 'gap', -30), 'issues_critical', 0); set(A, 'issues_critical', 4)
assert.match(answer(all('portfolio', { metric: 'gap', order: 'worst' }), m([A, bad])).lines[0].text, /پروژه ب/); assert.match(answer(all('portfolio', { metric: 'issues_critical', order: 'worst' }), m([A, bad])).lines[0].text, /پروژه الف/)
assert.match(answer(all('portfolio', { metric: 'gap', order: 'best' }), m([A, bad])).lines[0].text, /پروژه الف/)
// change: which way is better depends on the figure; without an older day nothing is claimed
const old = { ...set(set(structuredClone(A), 'gap', -5), 'issues_critical', 6), day: '2020-01-01' }, ch = answer(one('change', { days: 7 }), m([A], { before: [old] }))
assert.equal(ch.lines.find((l) => l.text.includes('فاصله')).sub, 'بدتر شده'); assert.equal(ch.lines.find((l) => l.text.includes('بحرانی')).sub, 'بهتر شده')
assert.match(answer(one('change', { days: 7 }), m([A])).lead, /ثبت نشده است/)
assert.match(answer({ ...one('compare'), projects: ['a', 'b'] }, m([A, set(structuredClone(B), 'health', 1)])).lead, /«پروژه الف» بهتر از «پروژه ب»/)

// two projects whose names differ only in the brackets keep them
const x = { ...A, name: 'خط شرق (فاز ۱)' }, y = { ...B, name: 'خط شرق (فاز ۲)' }, r2 = answer(all('portfolio'), { ...m([x, y]), names: [x, y].map((p) => ({ id: p.id, name: p.name })) })
assert.ok(r2.lines.every((l) => l.text.includes('فاز')) && r2.say.includes('فاز'))
assert.equal(answer(all('portfolio'), { ...m([x]), names: [{ id: 'a', name: x.name }] }).lines[0].text.includes('فاز'), false)
// overdue: decisions only when only they were asked for
assert.equal(planOf('چه تصمیم‌هایی معوق است؟', names).only, 'decision'); assert.equal(planOf('تعهدهای عقب‌افتاده کدام‌اند؟', names).only, undefined)
assert.ok(answer(all('overdue', { only: 'action' }), m([A, B])).lines.every((l) => !l.text.startsWith('مسئله')))
