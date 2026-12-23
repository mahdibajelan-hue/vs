import assert from 'node:assert/strict'
import { defaultPurpose, issuable, listDiff, listItemsOf, rowsOf, sumWeight, trState } from './bdFlow.ts'
import { officialDocs } from '../execution/epcTypes.ts'
import { basicCore, engDocsOf } from '../execution/lib/engCore.ts'
import { say, lensOf, lensLabel } from '../engineering/lib/roles.ts'
import { sgProgress } from '../stagegate/sgProgress.ts'

const cyc = (o) => ({ id: 'c', seq: 1, rev: 'A', purpose: 'IFA', submittedOn: '2026-05-01', result: 'pending', resultOn: null, transmittalId: 't1', receivedOn: '2026-05-03', ...o })
const doc = (id, weight, o = {}) => ({ id, projectId: 'p', docNo: id, title: id, discipline: 'Process', rev: '', contract: '', preparer: '', approver: '', weight, critical: false, status: 'required', plannedPrepared: null, plannedApproved: null, actualPrepared: null, actualApproved: null, targetIssue: '', category: '', price: 0, cycles: [], stream: 'basic', listWeight: weight, afd: [], ...o })
const CR = { first: 60, later: 70, noted: 80, approved: 100 }

// a submission earns its credit only once the employer has received the transmittal, dated the issue day
const sent = (receivedOn) => [doc('a', 50, { status: 'issued', cycles: [cyc({ receivedOn })] }), doc('b', 50)]
assert.equal(basicCore(sent(null), 'p', '2026-06-01', CR).actual, 0)
assert.equal(basicCore(sent('2026-05-03'), 'p', '2026-06-01', CR).actual, 30)
assert.equal(basicCore(sent('2026-05-03'), 'p', '2026-05-01', CR).actual, 30)
assert.equal(basicCore(sent('2026-05-03'), 'p', '2026-04-30', CR).actual, 0)
assert.equal(basicCore([], 'p', '2026-06-01', CR), null)
// a status typed on the register without a submission is worth nothing
assert.equal(basicCore([doc('a', 1, { status: 'approved', actualApproved: '2026-01-01' })], 'p', '2026-06-01', CR).actual, 0)
// detailed engineering keeps its older records
assert.equal(engDocsOf([doc('d', 1, { stream: 'detail', listWeight: null })], 'p')[0].cycles, undefined)

// an open revision changes nothing until it is approved: weights, new rows and dropped rows wait
const open = [doc('a', 80, { listWeight: 50 }), doc('b', 50, { status: 'superseded' }), doc('n', 10, { listWeight: null })]
assert.deepEqual(officialDocs(open).map((d) => [d.id, d.weight, d.status]), [['a', 50, 'required'], ['b', 50, 'in_preparation']])
const first = [doc('a', 80, { listWeight: null })]
assert.equal(officialDocs(first), first) // before the first approval: the register as it is
assert.equal(officialDocs([doc('x', 3, { stream: 'detail', listWeight: null }), ...open]).length, 3)

const was = [{ docId: 'a', docNo: 'a', title: 'a', discipline: '', weight: 50 }, { docId: 'b', docNo: 'b', title: 'b', discipline: '', weight: 50 }]
const df = listDiff(was, listItemsOf(open))
assert.deepEqual([df.added.map((x) => x.docId), df.removed.map((x) => x.docId), df.changed.map((x) => x.now.docId)], [['n'], ['b'], ['a']])
assert.equal(sumWeight([{ weight: 0.1 }, { weight: 0.2 }]), 0.3)

// what can be issued: listed, not with the employer, not finally approved
const set = [doc('new', 1), doc('out', 1, { listWeight: null }), doc('pend', 1, { cycles: [cyc({})] }), doc('ok', 1, { cycles: [cyc({ result: 'approved', resultOn: '2026-05-05' })] }), doc('cm', 1, { cycles: [cyc({ result: 'commented', resultOn: '2026-05-05' })] }), doc('wd', 1, { cycles: [cyc({ result: 'withdrawn', resultOn: '2026-05-01' })] })]
assert.deepEqual(issuable(set).map((d) => d.id), ['new', 'cm', 'wd'])
assert.equal(defaultPurpose(doc('x', 1, { cycles: [cyc({ result: 'approved_as_noted', resultOn: '2026-05-05' })] })), 'IFC')
assert.equal(defaultPurpose(doc('x', 1, { targetIssue: 'IFI' })), 'IFI')
const t = { id: 't1', status: 'issued' }
assert.equal(rowsOf('t1', set).length, 4)
assert.equal(trState(t, rowsOf('t1', set)), 'waiting')
assert.equal(trState({ ...t, status: 'received' }, rowsOf('t1', set)), 'review')
assert.equal(trState({ ...t, status: 'received' }, rowsOf('t1', [set[4]])), 'closed')

// two parties: the wording and the lenses
assert.equal(say('basic', 'تهیه‌نشده نزد پیمانکار'), 'تهیه‌نشده نزد مشاور طراح')
assert.equal(say('basic', 'معوق نزد مشاور'), 'معوق نزد کارفرما')
assert.equal(say('basic', 'پیمانکار / طراح — مشاور نظارت'), 'مشاور طراح — کارفرما')
assert.equal(say('basic', say('basic', 'نزد پیمانکار')), 'نزد مشاور طراح')
assert.equal(say('detail', 'معوق نزد مشاور'), 'معوق نزد مشاور')
assert.deepEqual([['designer'], ['employer'], ['contractor'], ['supervision'], ['manager']].map((r) => lensLabel('basic', lensOf(r, 'basic'))), ['مشاور طراح', 'کارفرما', 'مشاهده‌گر', 'مشاهده‌گر', 'مدیر پروژه'])

// the lifecycle's basic design phase is the module's figure; the manual % only without documents
const phase = (basicLive) => sgProgress({ phases: [{ code: 'G5', engine: 'basic_design' }], phaseRows: [{ phase: 'G5', plannedStart: null, plannedFinish: null, manualPct: 12, weightPct: null }], schedule: [], clientReport: null, basicLive }).phases.get('G5')
assert.deepEqual(phase(basicCore(sent('2026-05-03'), 'p', '2026-06-01', CR)), { actual: 30, planned: 0 })
assert.equal(phase(null).actual, 12)
console.log('basic design flow: ok')
