import assert from 'node:assert/strict'
import { playInTurn } from './playInTurn.ts'
import { sentencesOf } from './speech.ts'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
/** a loudspeaker with its own clock; each sentence takes `make` ms to be made and lasts `long` s */
function stage({ make = () => 5, long = 0.04, fail = () => false } = {}) {
  const t0 = performance.now(), s = { asked: [], played: [], stopped: 0, ends: [], heard: 0, together: 0, most: 0 }
  const now = () => (performance.now() - t0) / 1000
  return { s, p: { now, pause: 0.01, heard: () => { s.heard++ }, end: (bad) => s.ends.push(bad),
    fetch: async (t, signal) => { s.asked.push(t); s.together++; s.most = Math.max(s.most, s.together); await wait(make(t)); s.together--; if (signal.aborted) throw new Error('off'); if (fail(t)) throw new Error('voice'); return { duration: long, t } },
    play: (sound, at, done) => { s.played.push({ t: sound.t, at, to: at + sound.duration }); const h = setTimeout(done, Math.max(0, (at + sound.duration - now()) * 1000)); return () => { clearTimeout(h); s.stopped++ } } } }
}
// in order, one after another, never two at once, one request at a time
let { s, p } = stage({ make: (t) => (t === 'ب' ? 70 : 3) }); playInTurn(['الف', 'ب', 'ج', 'د'], p); await wait(420)
assert.deepEqual(s.played.map((x) => x.t), ['الف', 'ب', 'ج', 'د']); for (let i = 1; i < 4; i++) assert.ok(s.played[i].at >= s.played[i - 1].to)
assert.equal(s.most, 1); assert.equal(s.heard, 1); assert.deepEqual(s.ends, [false]); assert.equal(s.stopped, 0)
// the first is heard before the others are made, and no more than two are made ahead
;({ s, p } = stage({ long: 0.3 })); let q = playInTurn(['۱', '۲', '۳', '۴', '۵'], p); await wait(60); assert.equal(s.heard, 1); assert.equal(s.asked.length, 2)
// stopped: silent at once, nothing more is asked, the end is told once
q.stop(); q.stop(); await wait(60); assert.equal(s.stopped, 2); assert.equal(s.asked.length, 2); assert.deepEqual(s.ends, [false])
// stopped while the first is being made: nothing is heard later
;({ s, p } = stage({ make: () => 40 })); q = playInTurn(['۱', '۲'], p); await wait(5); q.stop(); await wait(70); assert.equal(s.played.length, 0); assert.deepEqual(s.ends, [false])
// one is lost: what came before it is heard to its end, then the fault is told
;({ s, p } = stage({ fail: (t) => t === '۲' })); playInTurn(['۱', '۲', '۳'], p); await wait(150); assert.deepEqual(s.played.map((x) => x.t), ['۱']); assert.equal(s.stopped, 0); assert.deepEqual(s.ends, [true])
;({ s, p } = stage({ fail: () => true })); playInTurn(['۱'], p); await wait(40); assert.equal(s.heard, 0); assert.deepEqual(s.ends, [true])
// a text in sentences: numbers with a point stay whole, short ones go with the next, nothing is lost
assert.deepEqual(sentencesOf('پیشرفت 60.4 درصد است. مهم‌ترین علت، تأخیر تحویل لوله است. ادامه بدهم؟'), ['پیشرفت 60.4 درصد است. مهم‌ترین علت، تأخیر تحویل لوله است.', 'ادامه بدهم؟'])
assert.deepEqual(sentencesOf('سلام!\nوضعیت کل پروژه‌ها امروز خوب است'), ['سلام! وضعیت کل پروژه‌ها امروز خوب است']); assert.deepEqual(sentencesOf(' … '), [])
const long = Array.from({ length: 120 }, (_, i) => `واژهٔ${i}${i % 15 === 14 ? '،' : ''}`).join(' '); const parts = sentencesOf(long); assert.ok(parts.length > 1 && parts.every((x) => x.length <= 400)); assert.equal(parts.join(' '), long)
console.log('playInTurn ok')
