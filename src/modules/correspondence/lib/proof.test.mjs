import assert from 'node:assert/strict'
import { advice, apply, factGap, facts, holds, insert, rules, safeChanges, spoken, tidy, touched } from './proof.ts'
import { mask, shape, unmask } from '../../../../supabase/functions/cor-ai/clean.ts'

// spacing only: the meaning, figures and codes stay
assert.equal(tidy('اين  گزارش می شود ، و نقشه های جدید( پیوست ) است .'), 'این گزارش می‌شود، و نقشه‌های جدید(پیوست) است.')
assert.equal(tidy('مهم ترین مورد از از این است'), 'مهم‌ترین مورد از این است')
assert.equal(tidy('کم کم گاز تر جدا شد'), 'کم کم گاز تر جدا شد')
assert.equal(tidy('مدرک KS42-BD-TR-0008 rev. 1.5 و ۱۲٫۵ درصد، نشانی a.b@c.ir'), 'مدرک KS42-BD-TR-0008 rev. 1.5 و ۱۲٫۵ درصد، نشانی a.b@c.ir')
assert.equal(tidy('پاراگراف یک.پاراگراف دو\n- فهرست\n\n\n\n۱. بند'), 'پاراگراف یک. پاراگراف دو\n- فهرست\n\n۱. بند')
for (const t of ['خواهشمند است دستور فرمایید اقدام لازم انجام شود.', 'می‌شود، نقشه‌ها (الف) «ب».']) assert.equal(tidy(t), t)
assert.equal(touched('الف  می شود', 'الف می‌شود'), 2); assert.equal(touched('x', 'x'), 0)

// words of the list, whole words only
const r = rules('گزارشات ارسال می‌باشد و لطفا بررسی شود. بدین ترتیب')
assert.deepEqual(r.map((c) => c.from).sort(), ['لطفا', 'می‌باشد', 'گزارشات'].sort())
assert.equal(r.reduce(apply, 'گزارشات ارسال می‌باشد و لطفا بررسی شود.'), 'گزارش‌ها ارسال است و لطفاً بررسی شود.')
assert.deepEqual(rules('لطفاً گزارش‌ها را بدین ترتیب بفرستید؛ می‌باشدها'), [])
assert.equal(holds('لطفاً', { from: 'لطفا', to: 'لطفاً', word: true }), false)

// figures, dates and document numbers
assert.deepEqual(facts('نامهٔ ۱۴۰۵/خ/۰۰۱۲ و KS42-BD-TR-0008'), ['0012', '1405', 'KS42-BD-TR-0008'])
assert.deepEqual(factGap('مبلغ ۱۲۰ ریال', 'مبلغ ۲۱۰ ریال'), { lost: ['120'], added: ['210'] })
const text = 'مدارک ارسال شد و بررسی کنید تا ۱۵ مهر.'
assert.equal(safeChanges(text, [{ from: text, to: 'مدارک ارسال شد؛ خواهشمند است تا 15 مهر بررسی فرمایید.', why: 'فعل', kind: 'grammar' }]).length, 1)
assert.deepEqual(safeChanges(text, [{ from: text, to: 'خواهشمند است تا ۲۰ مهر بررسی فرمایید.' }, { from: 'نیست در متن', to: 'x' }, { from: 'مدارک', to: 'مدارک' }, null]), [])
assert.equal(apply('الف $& ب', { from: 'الف', to: '$&' }), '$& $& ب')

// before signing
const all = { opening: 'با سلام و احترام', closing: 'با تشکر', attached: false, refers: false, replyBy: false }
assert.equal(advice('سلام\nمدارک پیوست را حداکثر تا شنبه بررسی کنید (فوری\nبا تشکر', all).length, 5)
assert.deepEqual(advice('خواهشمند است مدارک پیوست بررسی شود.', { ...all, attached: true }), [])

// speech: marks are signs, the same words inside a sentence are not
assert.equal(spoken('نقطه'), '.'); assert.equal(spoken('خط جدید'), '\n')
assert.equal(spoken('احداث خط جدید لوله در این نقطه'), 'احداث خط جدید لوله در این نقطه')
assert.equal(spoken('مدارک ارسال شد ویرگول خواهشمند است بررسی شود نقطه'), 'مدارک ارسال شد، خواهشمند است بررسی شود.')
assert.equal(spoken('ارسال شد نقطه سر خط لطفاً اعلام نظر شود'), 'ارسال شد.\nلطفاً اعلام نظر شود')
assert.equal(spoken('پاراگراف جدید'), '\n')
assert.deepEqual(insert('مدارک شد.', 5, 'ارسال'), { text: 'مدارک ارسال شد.', at: 11 })
assert.deepEqual(insert('مدارک ارسال شد', 14, 'نقطه'), { text: 'مدارک ارسال شد.', at: 15 })
assert.deepEqual(insert('الف.\n', 5, 'ب'), { text: 'الف.\nب', at: 6 })
assert.deepEqual(insert('', 0, 'الف'), { text: 'الف', at: 3 })

// what leaves the server: e-mails, phones, cards and national numbers are replaced and put back
const src = 'تماس: 09121234567 یا ۰۹۱۲۱۲۳۴۵۶۷ و a.b@c.ir، شمارهٔ KS42-0008', m = mask(src)
assert.ok(!/0912|۰۹۱۲|@/.test(m.text) && m.text.includes('KS42-0008')); assert.equal(unmask(m.text, m.kept), src)
assert.deepEqual(shape('proof', { changes: [{ from: 'a [[1]]', to: 'b [[1]]', why: 'x', kind: 'zzz' }, { from: 1 }], advice: ['y', 3] }, ['K']), { changes: [{ from: 'a K', to: 'b K', why: 'x', kind: 'zzz' }], advice: ['y'] })
assert.deepEqual(shape('rewrite', { text: 'الف [[1]]' }, ['K']), { text: 'الف K' })
