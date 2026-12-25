import assert from 'node:assert/strict'
import { holders, receiptText } from './receipts.ts'
import { swaps } from './phrases.ts'
import { apply, rules } from './proof.ts'

const R = (kind, userId, at, detail = {}) => ({ id: 1, kind, userId, name: userId, title: '', at, eventId: 1, detail })
const h = holders([R('issued', 'boss', '1'), R('delivered', 'b', '2'), R('delivered', 'a', '2', { formal: true }), R('opened', 'a', '3'), R('opened', 'a', '4'), R('ack', 'a', '5'), R('opened', 'boss', '6')], [{ toUser: 'b', doneAt: '7', purpose: 'action' }], [{ id: 'a', name: 'a' }, { id: 'gone', name: 'gone' }])
assert.deepEqual(h.map((x) => x.id), ['a', 'gone', 'b']); assert.equal(h[0].opened, '3'); assert.equal(h[0].times, 2); assert.equal(h[0].ack, '5'); assert.equal(h[1].delivered, null); assert.equal(h[2].done, '7')
assert.match(receiptText(R('proof', 'x', '1', { way: 'courier', to: 'ت' })), /پیک/)

// what a signer's hand teaches: one word for another in the same sentence, never figures or a rewritten sentence
assert.deepEqual(swaps('خواهشمند است گزارشات ماه قبل ارسال شود. مبلغ ۱۲ است.', 'خواهشمند است گزارش‌های ماه قبل ارسال شود. مبلغ ۱۳ است.'), [{ w: 'گزارشات', g: 'گزارش‌های' }])
assert.deepEqual(swaps('این جمله کاملاً عوض شد', 'متن دیگری به جای آن'), [])
const known = { learned: [{ wrong: 'فی‌مابین', good: 'میان', n: 3 }], quiet: ['می‌باشد'], phrases: [] }
assert.equal(rules('قرارداد فی‌مابین موجود می‌باشد', [], known).reduce((t, c) => apply(t, c), 'قرارداد فی‌مابین موجود می‌باشد'), 'قرارداد میان موجود می‌باشد')

