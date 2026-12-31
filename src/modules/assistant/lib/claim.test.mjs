import assert from 'node:assert/strict'
import { check, shareIn, workOf } from './claim.ts'
import { decimal, hasMoney, inWords, partsOf, spoken } from './speech.ts'

for (const [q, v] of [['هفتاد درصد', 70], ['هفتاد و پنج درصد لوله‌گذاری', 75], ['۷۰٪', 70], ['۷۲٫۵ درصد', 72.5], ['نصف کار تمام شده', 50], ['صد درصد', 100], ['کار و ده درصد', 10], ['۴۸ اینچ', undefined], ['چند درصد', undefined], ['۲۵۰ درصد', undefined]]) assert.equal(shareIn(q), v, q)
for (const [q, w] of [['لوله‌گذاری', 'lower'], ['جوشکاری', 'weld'], ['حفاری کانال', 'trench'], ['خاکبرداری', 'earth'], ['خرید', 'proc'], ['کل پروژه', 'actual'], ['نماز', undefined]]) assert.equal(workOf(q), w, q)

const row = (title, unit, base, done, weight = 1, entered = done) => ({ title, unit, base, done, weight, entered })
const rows = [row('تکمیل عایق کاری لوله های از پیش عایق شده و قراردادن آن در کانال برای لوله به قطر ۵۶ اینچ', 'متر', 50000, 20000, 5, 25000), row('حفاری کانال در زمین سنگی', 'مترمکعب', 100, 50, 3), row('حفاری کانال در زمین غیر سنگی', 'مترمکعب', 300, 50, 1), row('پیچیدن نوار محافظ عایق دور لوله', 'متر طول', 10, 1),
  row('خاکبرداری در زمین نوع I', 'مترمکعب', 100, 100, 1), row('کندن زمین با بولدوزر', 'مترمربع', 100, 0, 3), row('اضافه بها به ردیف حفاری کانال', 'مترمکعب', 9999, 0, 99)]
rows.push(row('آزمایش تعیین کیفیت پوشش عایق خط لوله پس از لوله گذاری', 'کیلومتر', 50, 0, 9)) // a test after the work is not the work
const low = check(rows, 'lower'); assert.equal(low.approved, 40); assert.equal(low.entered, 50); assert.deepEqual(low.sum, { unit: 'متر', base: 50000, done: 20000, entered: 25000 })
assert.equal(check(rows, 'coat').rows.length, 1) // the lowering row, though it says «عایق», is not coating work
assert.equal(check(rows, 'trench').approved, 25) // one unit: by quantity, and the surcharge row is not work
const mix = check(rows, 'earth'); assert.equal(mix.sum, null); assert.equal(mix.approved, 25) // two units are weighted, never added
assert.equal(check(rows, 'hydro'), null); assert.equal(check(rows, undefined, 'نوار محافظ').rows.length, 1); assert.equal(check([], 'weld'), null)
assert.equal(check([row('جوشکاری لوله', 'اینچ قطر', 10, 15)], 'weld').approved, 100)

assert.equal(inWords(48), 'چهل و هشت'); assert.equal(inWords(19320), 'نوزده هزار و سیصد و بیست'); assert.equal(inWords(1000), 'هزار'); assert.equal(inWords(0), 'صفر'); assert.equal(inWords(1_000_000), 'یک میلیون')
assert.equal(decimal('48.5'), 'چهل و هشت و نیم'); assert.equal(decimal('0.92'), 'نود و دو صدم'); assert.equal(decimal('12.0'), 'دوازده')
assert.equal(spoken('سلامت «خط» ۴۸٫۵ از ۱۰۰ است؛ ۱۹٬۳۲۰ متر'), 'سلامت خط چهل و هشت و نیم از صد است، نوزده هزار و سیصد و بیست متر')
assert.equal(spoken('تا ۱۴۰۵/۱۰/۱۲ ساعت ۱۰:۳۰'), 'تا دوازده دی ساعت ده و سی دقیقه'); assert.equal(spoken('SPI: ۷۰٪'), 'اِس پی آی، هفتاد درصد')
assert.ok(hasMoney('۳ میلیارد ریال') && !hasMoney('۳ متر'))
const parts = partsOf({ say: 'الف. ب', lines: ['ب', 'پ', 'ت', 'ث', 'ج'].map((text) => ({ text })) }); assert.deepEqual(parts, ['الف. ب.', 'پ. ت. ث.', 'ج.'])
