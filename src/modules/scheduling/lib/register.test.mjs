import assert from 'node:assert/strict'
import { eventOf, joinRegister, registerOf } from './register.ts'
const ev = (o) => eventOf({ id: 'e', risk_id: 'r1', title: 'old title', probability: .45, days_min: 1, days_likely: 2, days_max: 3, cost_min: 0, cost_likely: 0, cost_max: 0, activity_uids: ['a'], active: true, ...o })
const reg = (o) => registerOf({ risk_id: 'r1', code: 'R-001', title: 'risk', status: 'open', alive: true, probability: '0.7', days: null, cost: null, ...o })
{ const [e] = joinRegister([ev()], [reg()]); assert.equal(e.probability, .7); assert.equal(e.title, 'risk'); assert.equal(e.code, 'R-001'); assert.equal(e.active, true); assert.equal(e.days.likely, 2) }
{ const [e] = joinRegister([ev()], [reg({ status: 'closed', alive: false })]); assert.equal(e.active, false, 'a closed risk leaves the simulation'); assert.equal(e.over, true) }
assert.equal(joinRegister([ev({ active: false })], [reg()])[0].active, false, 'switched off by hand stays off')
assert.equal(joinRegister([ev({ risk_id: null })], [reg()])[0].probability, .45, 'not joined: its own figure')
assert.equal(joinRegister([ev()], null)[0].probability, .45, 'register not read: the last figure')
console.log('schedule risk register: ok')
