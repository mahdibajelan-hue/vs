import assert from 'node:assert/strict'
import { byMetre, filmBalance, isFilm } from './filmUse.ts'
import { resolvePlace, SECTIONS, viewOf } from './nav.ts'

const f = (o) => ({ round: 0, quality: 'accepted', lenMm: 400, date: '2026-10-01', odMm: null, ...o })
const b = filmBalance([f({}), f({ quality: 'retake' }), f({ round: 1, date: '2026-11-01' })], [{ date: '2026-10-05', qty: 10 }, { date: '2026-10-06', qty: -2 }, { date: '2026-12-01', qty: 5 }])
assert.equal(b.issued, 13); assert.equal(b.total.films, 3); assert.equal(b.total.retake, 1); assert.equal(b.total.rs, 1)
assert.equal(b.months.length, 3); assert.equal(b.months[0].issued, 8); assert.equal(b.months.at(-1).use, null)
assert.ok(isFilm({ description: 'فیلم رادیوگرافی D7' })); assert.ok(!isFilm({ description: 'الکترود' })); assert.ok(byMetre(' متر ') && !byMetre('عدد'))

// every page keeps its first name, and every old address still finds its page
for (const s of SECTIONS) for (const x of s.subs ?? []) { const [t, v] = viewOf(s.id, x.id), to = resolvePlace(t, v || undefined); assert.deepEqual([to.tab, to.sub], [s.id, x.id], `${s.id}:${x.id}`) }
assert.deepEqual(resolvePlace('track', 'receiving'), { tab: 'receive', sub: 'receiving' }); assert.deepEqual(resolvePlace('track'), { tab: 'packages', sub: 'files' })
assert.deepEqual(resolvePlace('stock', 'vouchers'), { tab: 'stock', sub: 'vouchers' }); assert.deepEqual(resolvePlace('consumption', 'weld'), { tab: 'use', sub: 'weld' })
assert.equal(SECTIONS.filter((s) => s.part === 2).length, 5)
