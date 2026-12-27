import assert from 'node:assert/strict'
import { tableOf } from './table.ts'
const d = (discipline, status, x = {}) => ({ discipline, docNo: '', status, critical: false, plannedPrepared: '2026-10-01', plannedApproved: '2026-10-20', actualPrepared: null, actualApproved: null, ...x })
const t = tableOf([d('Pipeline', 'approved'), d('pipeline', 'required'), d('Geotechnical', 'issued', { critical: true }), d('', 'approved', { docNo: 'X-CP-1' }), d('Something', 'superseded')], '2026-10-10')
assert.deepEqual(t.map((x) => [x.key, x.n, x.done, x.late, x.critical]), [['pipeline', 2, 1, 1, 0], ['civil', 1, 0, 0, 1], ['cp', 1, 1, 0, 0]])
console.log('design table ok')
