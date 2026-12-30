import assert from 'node:assert/strict'
import { dictation } from './dictation.ts'

/** a recogniser and a clock moved by hand */
function stage(o = {}) {
  let t = 0, id = 0; const q = [], recs = [], text = [], end = []
  const later = (f, ms) => { q.push({ at: t + ms, f, id: ++id }); return id }, clear = (x) => { const i = q.findIndex((y) => y.id === x); if (i >= 0) q.splice(i, 1) }
  const run = (ms) => { const to = t + ms; for (;;) { q.sort((a, b) => a.at - b.at || a.id - b.id); if (!q.length || q[0].at > to) break; const x = q.shift(); t = x.at; x.f() } t = to }
  const make = () => { const r = { start() { if (o.start?.(recs.length)) throw new Error('InvalidState'); r.on = true }, stop() { if (r.on) { r.on = false; r.last?.(); r.onend() } } }; recs.push(r); return r }
  const d = dictation({ make, continuous: true, onText: (a, b) => { if (a) text.push(a.trim()); d0.part = b }, onEnd: (w, h) => end.push([w, h]), now: () => t, later, clear })
  const say = (words, isFinal = false) => recs.at(-1).onresult({ resultIndex: 0, results: [{ isFinal, 0: { transcript: words } }] })
  return { recs, text, end, run, say, d, last: () => recs.at(-1), fail: (e) => { const r = recs.at(-1); r.on = false; r.onerror({ error: e }); r.onend() } }
}
const d0 = {}
// a minute of talk without a pause: the browser closes the session with the words still unsettled; none is lost and the talk goes on
let s = stage(); s.say('جملهٔ اول', true); s.say('جملهٔ بلند دوم که تمام نشده'); s.last().on = false; s.last().onend(); s.run(200)
assert.equal(s.recs.length, 2); s.say('ادامهٔ آن', true); assert.deepEqual(s.text, ['جملهٔ اول', 'جملهٔ بلند دوم که تمام نشده', 'ادامهٔ آن']); assert.deepEqual(s.end, [])
// the person stops: what was heard is written once, and only once
s.say('پایان'); s.last().last = () => s.last().onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'پایان' } }] }); s.d.stop(); s.run(5000); assert.deepEqual([s.text.length, s.text.at(-1), s.end], [4, 'پایان', [['', true]]])
// a hiccup of the network in the middle: a new session, no message; five in a row end it and say so
s = stage(); s.say('الف'); s.fail('network'); s.run(700); assert.equal(s.recs.length, 2); s.say('ب', true); assert.deepEqual(s.text, ['الف', 'ب'])
for (let i = 0; i < 5; i++) { s.fail('network'); s.run(4000) } assert.deepEqual(s.end, [['network', true]])
s = stage(); s.fail('network'); s.run(700); s.fail('network'); assert.deepEqual(s.end, [['network', false]])
// words that hang unsettled are settled; a recogniser that went dead is renewed
s = stage(); s.say('آویزان'); s.run(7000); assert.deepEqual(s.text, ['آویزان']); assert.equal(s.recs.length, 2); s.run(23000); assert.ok(s.recs.length >= 3); assert.deepEqual(s.end, [])
// a pause after speech goes on; silence from the start, or no permission, ends it
s = stage(); s.say('الف', true); for (let i = 0; i < 9; i++) { s.fail('no-speech'); s.run(8000) } assert.deepEqual(s.end, [])
s = stage(); s.fail('no-speech'); s.run(16000); s.fail('no-speech'); assert.deepEqual(s.end, [['no-speech', false]]); s = stage(); s.fail('not-allowed'); assert.deepEqual(s.end, [['not-allowed', false]])
// a session that cannot start at once is tried again; a late word of a closed session is not written twice
s = stage({ start: (n) => n === 2 }); s.say('الف'); const old = s.last(); s.fail('aborted'); s.run(600); assert.equal(s.recs.length, 3); old.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'الف' } }] }); assert.deepEqual(s.text, ['الف'])
