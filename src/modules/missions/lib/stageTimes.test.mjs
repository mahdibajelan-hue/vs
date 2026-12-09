import assert from 'node:assert/strict'
import { durationText, stageTimes } from './stageTimes.ts'

const STEP = { draft: 0, returned: 0, pending_approval: 1, ticket_request: 2, ticketing: 3, approved: 4, debrief: 4, revision_requested: 4, report_review: 5, ready_for_claim: 6, claimed: 7 }
const stepOf = (s) => STEP[s] ?? -1
const t = (d, h = 0) => new Date(Date.UTC(2026, 11, d, h)).toISOString()
const now = Date.parse(t(20))

// the staged flow with `detail.to`: 1 day draft, 2 days approval, 3 days signatures, 1 day support, then the trip
const ev = [
  { event: 'submit_request', at: t(2), to: 'pending_approval' },
  { event: 'approve_request', at: t(4), to: 'ticket_request' },
  { event: 'send_ticket_request', at: t(7), to: 'ticketing' },
  { event: 'issue_ticket', at: t(8), to: 'approved' },
  { event: 'start_debrief', at: t(12), to: 'debrief' },
]
const r = stageTimes({ status: 'debrief', createdAt: t(1) }, ev, stepOf, 7, now)
assert.deepEqual(r.perStep.slice(0, 4), [1, 2, 3, 1])
assert.equal(r.perStep[4], 12, 'approved and debrief are one step: 8th → 20th')
assert.equal(r.perStep[5], null)
assert.equal(r.currentDays, 12, 'waiting since the step began, not since the last status change')
assert.equal(r.currentSince, t(8))

// older events without `to`, a return in between: the request step adds both stretches
const old = [
  { event: 'submit_request', at: t(2) }, { event: 'return_request', at: t(3) }, { event: 'submit_request', at: t(5) },
  { event: 'approve_request', at: t(6) }, { event: 'issue_ticket', at: t(9) },
]
const o = stageTimes({ status: 'approved', createdAt: t(1), needsTicket: true }, old, stepOf, 7, now)
assert.equal(o.perStep[0], 1 + 2, 'draft 1 day + returned 2 days')
assert.equal(o.perStep[1], 1 + 1)
assert.equal(o.perStep[3], 3, 'old flow: approval → ticketing')
assert.equal(o.currentDays, 11)

// finished missions have no waiting time; the last step is not counted forever
const c = stageTimes({ status: 'claimed', createdAt: t(1) }, [{ event: 'submit_request', at: t(2) }, { event: 'approve_claim', at: t(3) }], stepOf, 7, now)
assert.equal(c.currentDays, null)
// a status the log does not know about (missing events) still shows the current step
const g = stageTimes({ status: 'report_review', createdAt: t(1) }, [], stepOf, 7, now)
assert.equal(stepOf('report_review'), 5); assert.ok(g.currentDays != null)

assert.equal(durationText(2.6), '۳ روز')
assert.equal(durationText(0.3), '۷ ساعت')
assert.equal(durationText(0.01), 'کمتر از ۱ ساعت')
console.log('missions stage times: all assertions passed')
