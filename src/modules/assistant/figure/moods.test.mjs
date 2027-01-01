import assert from 'node:assert/strict'
import { LOOKS, REST_FACE, moodOf } from './moods.ts'

const rest = { hearing: false, working: false, speaking: false, fresh: null, long: false }, answer = { error: false, unsure: false, bad: false }
const is = (n, mood) => assert.equal(moodOf({ ...rest, ...n }), mood, JSON.stringify(n))
is({}, 'idle')
// the microphone wins over everything; sound wins over work, because the lips must follow it
is({ hearing: true, working: true, speaking: true }, 'listening'); is({ speaking: true, working: true }, 'speaking'); is({ speaking: true, long: true }, 'explaining')
is({ working: true, fresh: answer }, 'thinking')
is({ fresh: answer }, 'success'); is({ fresh: { ...answer, bad: true } }, 'warning'); is({ fresh: { ...answer, bad: true, unsure: true } }, 'uncertain'); is({ fresh: { error: true, unsure: true, bad: true } }, 'error')
// every look uses only what the face can do, within what the picture bears
for (const [m, l] of Object.entries(LOOKS)) {
  assert.equal(l.hand.length, 6, m)
  for (const [k, v] of Object.entries(l.face)) { assert.ok(k in REST_FACE, `${m}: ${k}`); assert.ok(Math.abs(v) <= 1, `${m}: ${k}`) }
}
