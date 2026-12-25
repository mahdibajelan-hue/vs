import assert from 'node:assert/strict'
import { DOC_KINDS, SHELVES, docState, monthsOf, shelfOf, shelvesOf } from './shelves.ts'

// a letter goes to the folder of the module that wrote it; what was written here, to the office's — an invitation to the meetings'
assert.deepEqual([['bd_transmittal'], ['dd_pack'], ['mtl_inquiry'], [null, 'ofc_meeting'], [null], ['later_module']].map(([m, about]) => shelfOf({ sourceModule: m, about: about ?? null })), ['basic', 'detail', 'goods', 'meet', 'office', 'office'])
for (const k of Object.values(DOC_KINDS)) assert.ok(SHELVES.some(([s]) => s === k.shelf))
// empty folders are left out, a kind the app does not know is not counted, and only letters are unread
const L = (id, sourceModule) => ({ id, sourceModule, about: null }), D = (kind, id = '1') => ({ kind, id, no: '', title: '', on: null, status: '' })
const days = [{ kind: 'ex_report', day: '2026-11-02', n: 3 }, { kind: 'ex_report', day: '2026-11-20', n: 2 }, { kind: 'ex_report', day: '2026-10-05', n: 1 }, { kind: 'wq_joint', day: '2026-11-02', n: 4 }]
assert.deepEqual(shelvesOf([L('a', 'bd_letter'), L('b', null)], [D('bd_freeze'), D('claim'), D('unknown')], days, { unread: new Set(['a']), mine: new Set(['b']) }),
  [{ id: 'office', letters: 1, docs: 0, unread: 0, mine: 1 }, { id: 'basic', letters: 1, docs: 1, unread: 1, mine: 0 }, { id: 'site', letters: 0, docs: 10, unread: 0, mine: 0 }, { id: 'money', letters: 0, docs: 1, unread: 0, mine: 0 }])
assert.deepEqual(monthsOf(days, 'ex_report', (d) => ({ key: d.slice(0, 7), name: d.slice(0, 7) })), [{ key: '2026-11', name: '2026-11', n: 5, from: '2026-11-02', to: '2026-11-20' }, { key: '2026-10', name: '2026-10', n: 1, from: '2026-10-05', to: '2026-10-05' }])
assert.equal(docState({ ...D('change'), status: 'implementing' }), 'در اجرا'); assert.equal(docState({ ...D('change'), status: 'approved' }), '')
console.log('correspondence shelves ok')
