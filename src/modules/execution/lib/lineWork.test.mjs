import assert from 'node:assert/strict'
import { bendRow, bendsByPipe, carriedHeader, coatRow, dewPoint, rtRepairRequestRow, rtRequestRow, dayReport, jointRecords, jointStage, loweredSections, loweringRow, lineEndKm, repairRow, rtRow, stampField, strungPipes, weldRow } from './lineWork.ts'
import { DEFAULT_SECTION_PLAN, lineSections } from './sections.ts'
import { registerKey } from './registers.ts'

const pipe = (raw, wt, len) => ({ id: raw, projectId: 'p', key: registerKey(raw), raw, entryDate: '2026-10-27', heatNo: '', odIn: 42, wtIn: wt, lengthM: len, grade: '', coating: '', supplier: '', wayBill: '', materialId: null, entryLineId: null, receiptId: null, status: 'in_stock', note: '' })
const reports = [
  { id: 'S1', formKey: 'string', reportDate: '2026-11-01', front: 'F', status: 'approved', data: { thkSet: '0.562', seed: 'x' } },
  { id: 'F1', formKey: 'fitup', reportDate: '2026-11-02', front: 'F', status: 'approved', data: { wpsNo: 'WPS-1', pipeSpec: 'X70' } },
  { id: 'W1', formKey: 'welding', reportDate: '2026-11-03', front: 'F', status: 'draft', data: {} },
  { id: 'B1', formKey: 'bend', reportDate: '2026-11-03', front: 'F', status: 'approved', data: {} },
  { id: 'F2', formKey: 'fitup', reportDate: '2026-11-04', front: 'G', status: 'draft', data: { wpsNo: 'WPS-2' } },
]
const lines = [
  { id: 'a', reportId: 'S1', status: 'approved', detail: { pipeNo: 'sp-1', km: 40, lengthM: 12 } },
  { id: 'b', reportId: 'S1', status: 'approved', detail: { pipeNo: 'SP-2', km: 40.012, lengthM: '' } },
  { id: 'c', reportId: 'S1', status: 'rejected', detail: { pipeNo: 'SP-3', km: 40.024 } },
  { id: 'd', reportId: 'F1', status: 'approved', detail: { sec: '3', jointNo: 'J-1', pipeNo2: 'SP-1', pipeNo: 'SP-2' } },
  { id: 'e', reportId: 'W1', status: 'pending', detail: { sec: '3', weldNo: 'J-1' } },
  { id: 'f', reportId: 'B1', status: 'approved', detail: { pipeNo: 'SP-2', dirLR: 'IPR 6°', dirSO: '', result: 'acc' } },
]
const pipes = [pipe('SP-1', 0.562, 11.9), pipe('SP-2', 0.688, 12.2)]

const sp = strungPipes(lines, reports, pipes)
assert.deepEqual(sp.map((p) => [p.raw, p.km, p.lengthM, p.thkIn]), [['SP-1', 40, 12, 0.562], ['SP-2', 40.012, 12.2, 0.688]]) // rejected row out, length from register when the row has none
assert.equal(lineEndKm(sp), 40.024)
const js = jointRecords(lines, reports)
assert.deepEqual(js.map((j) => [j.before, j.after, j.no, j.welded]), [['SP-1', 'SP-2', 'J-1', true]])
assert.equal(jointRecords(lines, reports, 'F1', [{ sec: '3', jointNo: 'J-2', pipeNo2: 'SP-2', pipeNo: 'SP-3' }]).map((j) => j.no + (j.mine ? '*' : '')).join(), 'J-2*')
assert.deepEqual(bendsByPipe(lines, reports).get('SP-2'), { lr: 'IPR 6°', so: '', result: 'acc' })

assert.equal(dayReport(reports, 'welding', '2026-11-03', 'F').id, 'W1')
assert.equal(dayReport(reports, 'welding', '2026-11-03', 'G'), undefined)
assert.deepEqual(carriedHeader(reports, 'fitup', 'F'), { wpsNo: 'WPS-1', pipeSpec: 'X70' })
assert.deepEqual(carriedHeader(reports, 'fitup', 'Z'), { wpsNo: 'WPS-2' }) // no minute on that front yet: the latest of the form
assert.deepEqual(carriedHeader(reports, 'string', 'F'), { thkSet: '0.562' })

assert.deepEqual(bendRow(sp[1], { plan: 'IPL', planDeg: 6.25, profile: 'SB', profileDeg: 3, ovalPct: 1.2, ovalMm: null, result: 'acc' }),
  { km: 40.012, pipeNo: 'SP-2', diaIn: 42, lengthM: 12.2, wtMm: 17.48, dirLR: 'IPL 6.3°', dirSO: 'SB 3°', ovalPct: 1.2, result: 'acc' })
assert.equal(bendRow(sp[1], { plan: '', planDeg: null, profile: 'OB', profileDeg: 0, ovalPct: null, ovalMm: null, result: 'rej' }).dirSO, '')

assert.equal(stampField('Root', 'C'), 'stampRootC')
assert.deepEqual(weldRow(js[0], sp[1], { stampRoot: 'A1', stampHot: '', stampCapC: '4' }, 'acc'),
  { sec: '3', weldNo: 'J-1', pipeNo: 'SP-2', lengthM: 12.2, thkIn: 0.688, sizeIn: 42, stampRoot: 'A1', stampCapC: '4', vt: 'acc' })

// the line of work after welding: radiography → repair → radiography again → coating, and the minutes behind it
{
  const R = (id, formKey, reportDate, status = 'approved', reportNo = id) => ({ id, formKey, reportDate, front: 'F', status, data: {}, reportNo })
  const rs = [R('S', 'string', '2026-11-01'), R('F', 'fitup', '2026-11-02'), R('W', 'welding', '2026-11-03'), R('T1', 'rt_report', '2026-11-04'), R('P', 'weld_repair', '2026-11-05'),
    R('T2', 'rt_report', '2026-11-06', 'submitted', 'RT-002'), R('C', 'fj_coating', '2026-11-07')]
  const L = (id, reportId, detail) => ({ id, reportId, status: 'pending', detail })
  const base = [L('1', 'S', { pipeNo: 'P1', km: 40, lengthM: 12 }), L('2', 'S', { pipeNo: 'P2', km: 40.012, lengthM: 12 }), L('3', 'S', { pipeNo: 'P3', km: 40.024, lengthM: 12 }),
    L('4', 'F', { sec: '3', jointNo: 'W1', pipeNo2: 'P1', pipeNo: 'P2' }), L('5', 'F', { sec: '3', jointNo: 'W2', pipeNo2: 'P2', pipeNo: 'P3' }),
    L('6', 'W', { sec: '3', weldNo: 'W1', stampRoot: 'A1' }), L('7', 'W', { sec: '3', weldNo: 'W2' })]
  const st = (ls) => Object.fromEntries(jointRecords(ls, rs).map((j) => [j.no, jointStage(j)]))
  assert.deepEqual(st(base), { W1: 'req', W2: 'req' }) // welded, not yet requested for radiography
  const withRt = [...base, L('8', 'T1', { sec: '3', weldNo: 'W1', result: 'rep', repairKind: 'RS', defect: 'PO 120' }), L('9', 'T1', { sec: '3', weldNo: 'W2', result: 'acc' })]
  assert.deepEqual(st(withRt), { W1: 'repair', W2: 'coat' })
  const j1 = jointRecords(withRt, rs).find((j) => j.no === 'W1')
  assert.deepEqual([j1.rtDefect, j1.rtRepKind, j1.rtReport, j1.stamps], ['PO 120', 'RS', 'T1', { stampRoot: 'A1' }])
  assert.deepEqual(repairRow(j1, { stamp: 'A1', defectType: '', defectLoc: 'cm 120', vtCheck: 'acc' }),
    { sec: '3', weldNo: 'W1', repairDone: 'done', stamp: 'A1', defectType: 'RS PO 120', defectLoc: 'cm 120', vtCheck: 'acc', rtReportNo: 'T1' })
  const fixed = [...withRt, L('10', 'P', { sec: '3', weldNo: 'W1', repairDone: 'done', stamp: 'B4', defectLoc: 'cm (119 - 125)' })]
  assert.equal(st(fixed).W1, 'rereq') // repaired: to be requested again
  // a request covers the joint as it stands: the first request (before the repair) does not count for the repaired joint
  {
    const RQ = { id: 'Q1', formKey: 'rt_request', reportDate: '2026-11-03', front: 'F', status: 'draft', data: { reqNo: 'REQ-12' }, reportNo: 'RTREQ-001' }
    const RQ2 = { id: 'Q2', formKey: 'rt_request_rp', reportDate: '2026-11-05', front: 'F', status: 'draft', data: {}, reportNo: 'RTRP-001' }
    const rs2 = [...rs, RQ, RQ2]
    const st2 = (ls) => Object.fromEntries(jointRecords(ls, rs2).map((j) => [j.no, jointStage(j)]))
    assert.deepEqual(st2([...base, L('q', 'Q1', { sec: '3', weldNo: 'W1' })]), { W1: 'rt', W2: 'req' })
    assert.equal(jointRecords([...base, L('q', 'Q1', { sec: '3', weldNo: 'W1' })], rs2).find((j) => j.no === 'W1').reqNo, 'REQ-12')
    assert.equal(st2([...fixed, L('q', 'Q1', { sec: '3', weldNo: 'W1' })]).W1, 'rereq')
    assert.equal(st2([...fixed, L('q2', 'Q2', { sec: '3', weldNo: 'W1' })]).W1, 'rert')
    // the request rows: stamps of the welding row on a first shot; the repair in the remark on a re-shot (RP/RS/RT form)
    const j0 = jointRecords(base, rs).find((j) => j.no === 'W1')
    assert.deepEqual(rtRequestRow(j0, { thkIn: 0.562, odIn: 42 }, ''), { form: 'rt_request', row: { sec: '3', weldNo: 'W1', thkIn: 0.562, odIn: 42, stampRoot: 'A1' } })
    const jr = jointRecords(fixed, rs).find((j) => j.no === 'W1')
    assert.deepEqual(rtRequestRow(jr, undefined, 'segment 2'), { form: 'rt_request_rp', row: { sec: '3', weldNo: 'W1', repKind: 'RS', stNo: 'B4', segment: '119 - 125', remark: 'PO 120 — segment 2' } })
    // the crew's corrections on the repair step: type, welder, segment («cm» and brackets dropped)
    assert.deepEqual(rtRepairRequestRow(jr, { thkIn: 0.562 }, { repKind: 'RT', stNo: '', segment: 'cm (40-48)', remark: '' }), { sec: '3', weldNo: 'W1', thkIn: 0.562, repKind: 'RT', segment: '40-48', remark: 'PO 120' })
  }
  const reshot = [...fixed, L('11', 'T2', { sec: '3', weldNo: 'W1', result: 'acc' })]
  assert.equal(st(reshot).W1, 'coat')
  const coated = [...reshot, L('12', 'C', { sec: '3', weldNo: 'W1', result: 'acc' }), L('13', 'C', { sec: '3', weldNo: 'W2', result: 'acc' })]
  assert.deepEqual(st(coated), { W1: 'done', W2: 'done' })
  // the work is done but the second radiography minute is not approved: done, not cleared
  const plan = { ...DEFAULT_SECTION_PLAN, startKm: 38 }
  const sec = (ls, reps = rs) => lineSections(strungPipes(ls, reps, []), jointRecords(ls, reps), plan)[0]
  assert.deepEqual([sec(coated).stats.ready, sec(coated).stats.cleared, sec(coated).stats.unsigned], [true, false, ['RT-002']])
  const signed = rs.map((r) => ({ ...r, status: 'approved' }))
  assert.equal(sec(coated, signed).stats.cleared, true)
  assert.equal(sec(withRt).stats.repairs, 1)

  const v = sec(coated)
  assert.deepEqual(rtRow(v.slots[0].joint, v.slots[0].after, { result: 'rep', repairKind: 'RS', defect: ' PO ', rtReqNo: 'Q-7' }), { sec: '3', weldNo: 'W1', result: 'rep', rtReqNo: 'Q-7', repairKind: 'RS', defect: 'PO' })
  assert.deepEqual(rtRow(v.slots[0].joint, undefined, { result: 'acc', repairKind: 'RS', defect: 'x', rtReqNo: '' }), { sec: '3', weldNo: 'W1', result: 'acc' })
  assert.deepEqual(coatRow(v.slots[0].joint, { sheet: { maker: ' Nia ', ambientC: 18, prodNo: '' }, points: { t12_1: 2100, t12_2: 1900, t6_1: 2400, t9_4: null }, result: 'acc', remark: '' }),
    { sec: '3', weldNo: 'W1', result: 'acc', maker: 'Nia', ambientC: 18, t12_1: 2100, t12_2: 1900, thk12: 1900, t6_1: 2400, thk6: 2400 })
  assert.equal(dewPoint(20, 50), 9.3)
  assert.equal(dewPoint(20, 0), null)
  assert.deepEqual(loweringRow(v, { trenchDepthM: 2.1, trenchWidthM: 1.6, trenchOk: true, padHeightCm: 30, padSpacingM: null, padOk: true, holVoltKv: 15, holidayOk: true, remark: '' }),
    { kind: 'main', lineSec: '3', loweredM: 36, loweredNo: 3, holiday: 'acc', trenchOk: 'acc', padOk: 'acc', weldFrom: 'W1', weldTo: 'W2', kmFrom: 40, kmTo: 40.036, trenchDepthM: 2.1, trenchWidthM: 1.6, padHeightCm: 30, holVoltKv: 15 })
  const lw = loweredSections([L('a', 'LW', { kind: 'main', lineSec: 'Sec 3' }), L('b', 'LW', { kind: 'crossing', lineSec: '4' })], [R('LW', 'lowering', '2026-11-09', 'submitted', 'LOW-001')])
  assert.deepEqual([...lw.keys()], ['3']); assert.equal(lw.get('3').approved, false); assert.equal(lw.get('3').reportNo, 'LOW-001')
}
console.log('lineWork ok')

// a film interpretation signed in the quality module becomes a row of the radiography report
{
  const { rtResultRow } = await import('./lineWork.ts')
  assert.deepEqual(rtResultRow({ sec: '9', weldNo: 'W12', reqNo: 'RT-15', odIn: 42, thkIn: 0.562, round: 0, verdict: 'accept', defects: [{ code: 'P', lengthMm: 2, clock: 3, verdict: 'accept' }] }),
    { sec: '9', weldNo: 'W12', result: 'acc', source: 'qc', rtReqNo: 'RT-15', odIn: 42, thkIn: 0.562 })
  const rep = rtResultRow({ sec: '9', weldNo: 'W13', round: 1, verdict: 'repair', defects: [{ code: 'IF', lengthMm: 25.4, clock: 4.5, verdict: 'repair' }, { code: 'BT', lengthMm: 6, clock: null, positionMm: 1190, verdict: 'repair' }] })
  assert.equal(rep.result, 'rep'); assert.equal(rep.round, 1); assert.equal(rep.defect, 'IF 25mm @4.5h · BT 6mm cm 119')
  assert.equal(rtResultRow({ sec: '9', weldNo: 'W14', round: 2, verdict: 'cut_out', defects: [] }).repairKind, 'CO')
}
