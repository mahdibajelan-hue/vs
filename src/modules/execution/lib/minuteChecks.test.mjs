import assert from 'node:assert/strict'
import { minuteChecks } from './minuteChecks.ts'
import { drSheet } from './drSheet.ts'

const R = (id, formKey, reportDate, status = 'approved') => ({ id, projectId: 'p', formKey, reportNo: id.toUpperCase(), reportDate, status, front: '', data: {}, completionOf: null })
const L = (id, reportId, detail, status = 'approved') => ({ id, reportId, detail, status, qty: 0, activityId: null, kmFrom: null, kmTo: null })
const reports = [R('e1', 'pipe_entry', '2026-11-01'), R('e2', 'pipe_entry', '2026-11-02'), R('s1', 'string', '2026-11-03'), R('f1', 'fitup', '2026-11-04'), R('w1', 'welding', '2026-11-05'),
  R('t1', 'rt_report', '2026-11-06'), R('t2', 'rt_report', '2026-11-08'), R('b1', 'backfill', '2026-11-09'), R('b2', 'backfill', '2026-11-10'), R('d1', 'pipe_entry', '2026-11-11', 'draft')]
const lines = [
  L('1', 'e1', { pipeNo: 'P1' }), L('2', 'e2', { pipeNo: 'p1 ' }), L('3', 'e1', { pipeNo: 'P2' }), L('3b', 'd1', { pipeNo: 'P2' }),
  L('4', 's1', { pipeNo: 'P1' }), L('5', 's1', { pipeNo: 'P9' }),
  L('6', 'f1', { sec: '1', jointNo: 'W1' }), L('7', 'w1', { sec: '1', weldNo: 'W1' }), L('8', 'w1', { sec: '1', weldNo: 'W2' }),
  L('9', 't1', { sec: '1', weldNo: 'W1', result: 'rep' }), L('10', 't2', { sec: '1', weldNo: 'W1', round: 1, result: 'acc' }),
  L('11', 'b1', { kind: 'backfill', kmFrom: 10, kmTo: 10.5 }), L('12', 'b2', { kind: 'backfill', kmFrom: 10.4, kmTo: 11 }), L('13', 'b2', { kind: 'bund', kmFrom: 10, kmTo: 10.5 }),
]
const g = minuteChecks(reports, lines)
const s = g.map((x) => x.subject)
// the same pipe delivered twice (case and spaces aside); a draft does not count
assert.ok(s.some((x) => x.startsWith('ورود لوله: لولهٔ P1') && x.includes('۲ بار')))
assert.ok(!s.some((x) => x.includes('P2')))
// a strung pipe never delivered; a weld with no fit-up
assert.ok(s.some((x) => x.startsWith('ریسه: ۱ لولهٔ ریسه‌شده بدون صورتجلسهٔ ورود لوله')))
assert.ok(g.some((x) => x.subject.startsWith('جوشکاری: ۱ سرجوش') && x.missing[0].startsWith('1/W2')))
// a repair's film is not a second first shot
assert.ok(!s.some((x) => x.startsWith('رادیوگرافی')))
// backfill recorded twice over 100 m; the bund is another layer
assert.deepEqual(s.filter((x) => x.includes('دوبار ثبت')), ['بکفیل: ۱۰۰ متر دوبار ثبت شده (کیلومتر 10.400 تا 10.500)'])
assert.ok(g.every((x) => x.kind === 'inconsistent' && x.reportId))

// the daily sheet counts a joint radiographed once (its repair's film is not a new joint)
const dr = drSheet({ activities: [], reports, lines, day: '2026-11-30', baseOf: () => 0 })
assert.equal(dr.find((x) => x.key === 'rt_report').subs[0].lines[0].cum, 1)
console.log('minuteChecks: ok')

// a pace so low that its finish is decades away is no forecast
{
  const { forecast } = await import('./forecast.ts')
  const curve = [{ date: '2026-01-01', actual: 0, planned: 0 }, { date: '2026-11-01', actual: 0.019, planned: 0.4 }]
  const f = forecast({ curve, actual: 0.02, planned: 0.48, activities: [{ plannedEnd: '2027-06-30', active: true, approval: 'approved' }], today: '2026-12-01' })
  assert.equal(f.forecastFinish, null); assert.equal(f.tooSlow, true)
  const g = forecast({ curve: [{ date: '2026-01-01', actual: 0, planned: 0 }, { date: '2026-11-01', actual: 0.4, planned: 0.4 }], actual: 0.48, planned: 0.48, activities: [{ plannedEnd: '2027-06-30', active: true, approval: 'approved' }], today: '2026-12-01' })
  assert.ok(g.forecastFinish && !g.tooSlow)
  console.log('forecast horizon: ok')
}
