import test from 'node:test'
import assert from 'node:assert/strict'
import { answerOf, changeStage, countAnswers, firstStage, packState, silenceStep, stages } from './freezeCore.ts'

const item = (doc_id, answer = 'none') => ({ id: doc_id, doc_id, answer })
const pack = (o = {}) => ({ id: 'p', no: 1, status: 'sent', due_on: '2026-01-20', due2: null, rule: { silence: 'meeting' }, items: [item('a')], ...o })
const data = (o = {}) => ({ head: true, operator: false, packs: [], points: [], reviews: [], freezes: [], changes: [], ...o })

test('a package is overdue the day after its last day, and never once everything is answered', () => {
  assert.equal(packState(pack(), '2026-01-20'), 'waiting'); assert.equal(packState(pack(), '2026-01-21'), 'overdue')
  assert.equal(packState(pack({ items: [item('a', 'lapsed')] }), '2026-02-01'), 'answered'); assert.equal(packState(pack({ status: 'void' }), '2026-02-01'), 'void')
  assert.equal(packState(pack({ due2: '2026-02-05' }), '2026-02-01'), 'waiting')
})
test('silence: the rule the package was sent under decides the next step', () => {
  assert.equal(silenceStep(pack(), '2026-01-10'), 'wait'); assert.equal(silenceStep(pack(), '2026-02-01'), 'lapse')
  const r = { rule: { silence: 'remind' } }
  assert.equal(silenceStep(pack(r), '2026-02-01'), 'remind'); assert.equal(silenceStep(pack({ ...r, due2: '2026-02-05' }), '2026-02-01'), 'wait'); assert.equal(silenceStep(pack({ ...r, due2: '2026-02-05' }), '2026-02-06'), 'lapse')
  assert.equal(silenceStep(pack({ items: [item('a', 'comment')] }), '2026-02-06'), null)
})
test('the answer of a document is the one of its latest valid package', () => {
  const old = pack({ no: 1, items: [item('a', 'comment')] }), late = pack({ no: 2, items: [item('a', 'no_objection')] }), gone = pack({ no: 3, status: 'void' })
  assert.equal(answerOf('a', [old, gone, late]).item.answer, 'no_objection'); assert.equal(answerOf('b', [old]), null)
  assert.deepEqual(countAnswers([item('a'), item('b', 'comment'), item('c')]), { none: 2, no_objection: 0, comment: 1, reservation: 0, lapsed: 0 })
})
test('a change request goes from the change module to the new certificate', () => {
  const c = { status: 'draft', approved_at: null, released_at: null, closed_by: null }
  assert.equal(changeStage(c), 'deciding'); assert.equal(changeStage({ ...c, status: 'rejected' }), 'dead'); assert.equal(changeStage({ ...c, status: 'implementing' }), 'deciding') // run under an exception, never approved
  assert.equal(changeStage({ ...c, status: 'approved', approved_at: 'x' }), 'approved'); assert.equal(changeStage({ ...c, status: 'approved', approved_at: 'x', released_at: 'y' }), 'revising'); assert.equal(changeStage({ ...c, released_at: 'y', closed_by: 'f' }), 'done')
})
test('the page opens where the person is awaited', () => {
  assert.equal(firstStage(stages(data(), '2026-01-01', 'u')), 1)
  const st = stages(data({ packs: [pack()], points: [{ status: 'answered' }] }), '2026-02-01', 'u')
  assert.equal(st[0].tone, 'bad'); assert.equal(st[0].count, 1); assert.equal(firstStage(st), 1)
  const f = { status: 'signing', code: 'F', my_turn: true, docs: [] }
  assert.equal(firstStage(stages(data({ head: false, packs: [pack()], freezes: [f] }), '2026-01-01', 'u')), 3)
  assert.equal(firstStage(stages(data({ freezes: [{ status: 'frozen', no: 0, docs: [] }] }), '2026-01-01', 'u')), 3)
})
