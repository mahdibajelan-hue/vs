import assert from 'node:assert/strict'
import { formOf, valuesFrom, textOf, extrasOf, filledCount } from './answerForm.ts'

const tpl = 'پیشرفت واقعی (درصد): \nفعالیت‌های عقب‌تر: \n\nاقدام ۱: \nمسئول: \nمهلت (تاریخ): \n\nهدف ۱ — «بررسی جوش»\nنتیجه (محقق شد / تا حدی / محقق نشد): \nتوضیح: '
const g = formOf(tpl)
assert.equal(g.length, 3)
assert.equal(g[0].rows[0].kind, 'field'); assert.equal(g[0].rows[0].label, 'پیشرفت واقعی'); assert.equal(g[0].rows[0].numeric, true)
assert.equal(g[1].table, true)
assert.equal(g[2].rows[0].kind, 'header')
assert.deepEqual(g[2].rows[1].options, ['محقق شد', 'تا حدی', 'محقق نشد'])
assert.equal(g[0].table, false)

const draft = 'پیشرفت واقعی (درصد): ۴۲\nفعالیت‌های عقب‌تر: جوشکاری\n\nاقدام ۱: نامه تسریع\nمسئول: \nمهلت (تاریخ): \n\nهدف ۱ — «بررسی جوش»\nنتیجه (محقق شد / تا حدی / محقق نشد): \nتوضیح: \n\nاز گزارش‌های شبانه:\n- کمبود جوشکار'
const v = valuesFrom(tpl, draft)
assert.equal(v[0], '۴۲'); assert.equal(v[3], 'نامه تسریع'); assert.equal(v[4], '')
assert.deepEqual(extrasOf(tpl, draft), ['کمبود جوشکار'])
v[8] = 'تا حدی'; v[4] = 'رضایی\nپیمانکار'
const out = textOf(tpl, v)
assert.ok(out.includes('نتیجه (محقق شد / تا حدی / محقق نشد): تا حدی'))
assert.ok(out.includes('مسئول: رضایی پیمانکار'))
assert.ok(out.includes('هدف ۱ — «بررسی جوش»'))
assert.equal(out.split('\n').length, tpl.split('\n').length)
assert.equal(filledCount(v), 5)
console.log('answer form ok')
