import assert from 'node:assert/strict'
import { ask } from '../../../../supabase/functions/ex-assistant/pricing.ts'
const q = ask('price_sort', { works: ['کابل‌کشی', 'روشنایی'], rows: [{ i: 0, t: 'کابل قدرت', u: 'متر', c: '', price: 999 }, { i: 1, t: 'x', u: '' }, { i: 'a', t: 'bad' }], contract: 'نام پیمان' })
assert.ok(!q.user.includes('999') && !q.user.includes('نام پیمان'), 'no price, no name leaves')
assert.deepEqual(q.read({ rows: [{ i: 0, work: 'کابل کشی', sure: 2 }, { i: 0, work: 'روشنایی' }, { i: 7, work: 'روشنایی' }, { i: 1, work: 'کار تازه', sure: 1 }] }), [{ i: 0, work: 'کابل‌کشی', sure: 1, fresh: false }, { i: 1, work: 'کار تازه', sure: .7, fresh: true }])
const x = ask('price_surcharge', { extra: { t: 'اضافه بها', u: 'متر' }, rows: [{ i: 3, t: 'ردیف' }] }); assert.deepEqual(x.read({ rows: [3, 3, 9], question: 'آیا؟', sure: .5 }), { rows: [3], question: 'آیا؟', sure: .5 })
assert.equal(ask('price_sort', {}), null); assert.equal(ask('other', {}), null)
console.log('price-list AI contract: ok')
