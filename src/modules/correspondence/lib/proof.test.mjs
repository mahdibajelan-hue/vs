import assert from 'node:assert/strict'
import { advice, apply, factGap, facts, holds, insert, figureGap, rules, safeChanges, spoken, tidy, touched } from './proof.ts'
import { ask, itemLines, mask, shape, unmask } from '../../../../supabase/functions/cor-ai/clean.ts'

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
assert.deepEqual(shape('rewrite', { text: 'الف [[1]]' }, ['K']), { text: 'الف K', open: [] })

// the words of the company: the wrong form is corrected, the right one that holds it inside is left alone
const T = [{ id: '1', term: 'صورت‌وضعیت', wrong: ['صورت وضعیت'], en: 'Statement' }, { id: '2', term: 'ایستگاه تقویت فشار', wrong: ['ایستگاه تقویت'], en: 'Compressor Station' }, { id: '3', term: 'IGEDC', wrong: ['NIGC-ED'], en: '' }]
const tx = 'صورت وضعیت ایستگاه تقویت فشار و ایستگاه تقویت دوم به NIGC-ED رسید.', tc = rules(tx, T)
assert.equal(tc.length, 3); assert.ok(tc.every((c) => c.kind === 'term'))
assert.equal(tc.reduce(apply, tx), 'صورت‌وضعیت ایستگاه تقویت فشار و ایستگاه تقویت فشار دوم به IGEDC رسید.')
assert.deepEqual(rules('ایستگاه تقویت فشار', T), []); assert.equal(holds('ایستگاه تقویت فشار', tc.find((c) => c.keep)), false)
assert.deepEqual(figureGap('تا ۱۵ مهر ۱۴۰۵، KS42-0012', 'by 15 Mehr 1405, drawing KS42-0012'), { lost: [], added: [] })
assert.deepEqual(figureGap('شیر ۴۲ اینچ، ۱۲۵٬۰۰۰ یورو و ۲٫۵ درصد', '42-inch valve, 125,000 Euros and 2.5 percent'), { lost: [], added: [] })
assert.deepEqual(figureGap('۲۰ روز', 'within 30 days'), { lost: ['20'], added: ['30'] })
// each task sends only what it needs
assert.deepEqual(Object.keys(ask('proof', { subject: 's', body: 'b', points: 'p', to: 't', tone: 'firm' })), ['subject', 'body'])
assert.equal(ask('rewrite', { tone: 'rude' }).tone, 'polite'); assert.deepEqual(ask('english', { terms: T, body: 'b' }).terms.map((t) => t.en), ['Statement', 'Compressor Station'])

// a letter from its subject alone; only the words of the task and of its tone go out; a list run together is set on its own lines
const { heat, system, TONE } = await import('../../../../supabase/functions/cor-ai/prompts.ts')
assert.deepEqual(ask('write', { subject: 'S', points: 'p', body: 'x', size: 'huge', tone: 'firm' }), { subject: 'S', points: 'p', size: 'normal', tone: 'firm' })
assert.deepEqual(shape('write', { subject: 'S', text: 'الف: ۱. ب. ۲. ج.', open: ['o'] }, []), { subject: 'S', text: 'الف:\n۱. ب.\n۲. ج.', open: ['o'] })
assert.equal(itemLines('فشار ۱. ۵ بار است'), 'فشار ۱. ۵ بار است'); assert.equal(itemLines('۱. الف\n۲. ب'), '۱. الف\n۲. ب')
for (const t of ['write', 'rewrite', 'reply']) for (const k of Object.keys(TONE)) { const w = system(t, { tone: k }); assert.ok(w.includes(TONE[k]) && Object.keys(TONE).every((o) => o === k || !w.includes(TONE[o])) && w.length < 6500, `${t} ${k} ${w.length}`) }
assert.ok(heat('write') > heat('proof')); assert.match(system('english', {}), /business English/)
const { factGap: gapOf, noMarks } = await import('./proof.ts'); assert.deepEqual(gapOf(noMarks('ظرف ۵ روز'), noMarks('۱. الف\n۲. ظرف ۵ روز')), { lost: [], added: [] })
assert.equal(shape('rewrite', { text: ['الف', '۱. ب'] }, []).text, 'الف\n۱. ب')
const { claims } = await import('./proof.ts'); assert.equal(claims('بررسی ذخیره', 'مطالعات تاکنون انجام نپذیرفته است.').length, 1); assert.deepEqual(claims('گزارش با تأخیر رسید', 'مطالعات تاکنون انجام نپذیرفته است.'), []); assert.deepEqual(claims('بررسی', 'مسئولیت تأخیر بر عهدهٔ آن شرکت است. تاکنون دو جلسه برگزار شده است.'), [])
assert.ok(!system('write', {}).includes('[[1]]') && system('write', {}, true).includes('[[1]]')); assert.ok(heat('write', 'firm') < heat('write', 'polite'))
assert.equal(ask('write', { subject: 'S', to: 'مدیر پروژه، شرکت نمونه' }).to, 'مدیر پروژه، شرکت نمونه'); assert.equal(tidy('تا تاریخ 1405/10/12به این'), 'تا تاریخ 1405/10/12 به این')
