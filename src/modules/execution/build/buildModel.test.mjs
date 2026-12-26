import assert from 'node:assert/strict'
import { alongX, behind, END, headline, pace, spansOf, spread, START } from './buildModel.ts'
assert.deepEqual(spansOf(.025, .63), { solid: 1, planned: 25 }); assert.deepEqual(spansOf(0, null), { solid: 0, planned: 0 })
assert.deepEqual(spansOf(.001, .999), { solid: 1, planned: 39 }, 'begun is one span; only the end is the end'); assert.deepEqual(spansOf(1, 1), { solid: 40, planned: 40 }); assert.equal(spansOf(.994, 1).solid, 39)
assert.equal(alongX(0), START); assert.equal(alongX(1), END); assert.equal(alongX(3), END)
const apart = (xs, sep) => xs.every((x, i) => !i || xs[i - 1] - x >= sep - 1e-9)
for (const xs of [[.93, .82, .62, .417, .2], [.93, .5, .49, .48, .2], [.93, .84, .84, .84, .2], [.93, .2, .19, .18, .17]]) { const o = spread(xs, .11, .07, .945); assert.ok(apart(o, .11) && o[0] <= .945 && o.at(-1) >= .07, String(o)) }
assert.deepEqual(spread([.93, .7, .5], .11, .07, .945), [.93, .7, .5], 'labels with room stay where they are')
const say = (x) => { const h = headline(x); return `${h.before}${h.strong}${h.rest}|${h.second}` }
assert.equal(say({ approved: .025, planned: .63, started: true, finish: { date: '2030-11-24', atLeast: true, slip: 1301, weekGain: .0078 } }), 'کار، ۶۰٫۵ واحد عقب‌تر از برنامه|پایان، دست‌کم ۱٬۳۰۱ روز دیرتر')
assert.equal(say({ approved: .5, planned: .45, started: true, finish: { date: 'x', atLeast: false, slip: -12, weekGain: 0 } }), 'کار، ۵ واحد جلوتر از برنامه|پایان، ۱۲ روز زودتر')
assert.equal(say({ approved: .5, planned: .503, started: true, finish: { date: 'x', atLeast: true, slip: -3, weekGain: 0 } }), 'کار، هم‌پای برنامه است|', 'an earliest date that looks early promises nothing')
assert.match(say({ approved: .2, planned: null, started: true, finish: null }), /^۲۰٪ کار تأیید شده؛ برنامه‌ای/)
assert.match(say({ approved: 0, planned: null, started: false, finish: null }), /هنوز تعریف نشده/); assert.match(say({ approved: 1, planned: 1, started: true, finish: null }), /تمام شده/)
const p = pace({ approved: .025, plannedFinish: '2027-05-03', today: '2026-12-26', weekGain: .0078, recentPerDay: null }); assert.ok(Math.abs(p.need - .0533) < .0002); assert.equal(p.recent, 0); assert.equal(p.over, false)
assert.equal(pace({ approved: .5, plannedFinish: '2026-01-01', today: '2026-12-26', weekGain: 0, recentPerDay: .001 }).over, true)
const b = behind([{ points: .3 }, { points: .1 }, { points: -.2 }, { points: 0 }]); assert.equal(b.list.length, 2); assert.ok(Math.abs(b.list[0].share - .75) < 1e-9)
console.log('build page: ok')
