// Run: npx tsx src/modules/usercenter/lib/explain.test.mjs
import assert from 'node:assert/strict'
import { choiceOf, explain, isException } from './explain.ts'

const m = (x) => ({ key: 'missions', label: 'مأموریت', open: true, level: 'approve', inner: [], actions: ['view', 'approve'], position_level: 'approve', positions: [{ position: 'امور اداری طرح', place: 'طرح خط ششم', scope: 'program', level: 'approve' }], hand: null, own: [], roles: [], source: 'position', ...x })
const hand = (x) => ({ has_access: true, reason: 'جانشین', expires_at: null, at: '2026-12-26T08:00:00Z', by: 'مدیر نمونه', ...x })

assert.equal(choiceOf(m()), 'position'); assert.equal(isException(m()), false)
let e = explain(m({ inner: ['امور اداری'] }), true)
assert.equal(e.has, 'تأیید'); assert.match(e.why, /از سمت «امور اداری طرح»، طرح خط ششم/); assert.match(e.why, /نقش «امور اداری»/)

e = explain(m({ source: 'closed', open: false, level: 'none', hand: hand({ has_access: false }) }), true)
assert.equal(e.has, 'بسته'); assert.match(e.why, /مدیر نمونه/); assert.match(e.why, /بدون پایان/); assert.match(e.why, /جانشین/); assert.match(e.why, /سمت او «تأیید» می‌دهد/)
assert.equal(choiceOf(m({ source: 'closed' })), 'closed')

e = explain(m({ source: 'own', level: 'view', positions: [], hand: hand({ expires_at: '2027-01-20T00:00:00Z' }) }), true)
assert.equal(e.has, 'مشاهده'); assert.match(e.why, /تا /); assert.match(e.why, /سمت او این ماژول را نمی‌دهد/)
// permissions by hand that do not include «view» do not open the module, and the page says so
e = explain(m({ source: 'own', open: false, positions: [], own: [{ action: 'edit', effect: 'allow', reason: '', expires_at: null, at: '2026-12-26T08:00:00Z', by: null }] }), true)
assert.equal(e.has, 'بسته'); assert.match(e.why, /مشاهده ندارد/)
e = explain(m({ source: 'own', level: null }), true); assert.match(e.has, /ترکیب دستی: مشاهده، تأیید/)

e = explain(m({ key: 'office', source: 'everyone', inner: ['مسئول دفتر'], positions: [] }), true); assert.equal(e.has, 'مسئول دفتر')
assert.match(explain(m({ source: 'none', open: false, positions: [] }), true).why, /نمی‌دهد/)
// with the rule off the positions decide nothing, so nothing is said about them
assert.doesNotMatch(explain(m({ source: 'closed', open: false, hand: hand({}) }), false).why, /سمت او/)
console.log('usercenter/lib/explain: all assertions passed')
