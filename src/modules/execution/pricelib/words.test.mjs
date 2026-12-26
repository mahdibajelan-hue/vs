import assert from 'node:assert/strict'
import { classify, familyOf, parentsOf, unitKey } from './words.ts'
const W = (d, t) => `خم زدن و جوشکاری لوله به قطر ${d} اینچ تا ضخامت جدار ${t} اینچ`
const a = familyOf(W(56, '0.625')), b = familyOf(W('۴۲', '۰٫۷۵۰')), c = familyOf(W(42, '0/500'))
assert.equal(a.key, b.key); assert.equal(a.key, c.key)
assert.deepEqual(a.slots, [{ name: 'قطر', op: 'eq', v: 56 }, { name: 'ضخامت', op: 'max', v: .625 }]); assert.equal(b.slots[1].v, .75); assert.equal(c.slots[1].v, .5)
assert.notEqual(a.key, familyOf('ریسه لوله 56 اینچ در کنار کانال').key)
assert.deepEqual(familyOf('کابل کشی با کابل به مقطع بیش از 10 تا 25 میلی متر مربع').slots, [{ name: 'مقطع', op: 'range', v: 10, to: 25 }])
assert.deepEqual(familyOf('نصب شیر کنترل به قطر 6 اینچ و کلاس 600').slots.map((s) => [s.name, s.op, s.v]), [['قطر', 'eq', 6], ['کلاس', 'eq', 600]])
assert.equal(unitKey('متر مکعب'), 'm3'); assert.equal(unitKey('مترطول'), 'm'); assert.equal(unitKey('سر جوش'), 'joint'); assert.equal(unitKey('inch-dia'), 'dia')
// surcharges as they are written in the price lists
const S = (d, r) => classify(d, r)
assert.equal(S('ریسه لوله').kind, 'main')
let s = S('اضافه بها به ردیف 510101026 بابت ریسه لوله های عایق شده', 'به میزان 7 درصد'); assert.deepEqual([s.kind, s.codes, s.condition, s.pct], ['surcharge', [['510101026']], 'بابت ریسه لوله های عایق شده', 7])
s = S('اضافه بها به ردیف های 510226001 تا 510226012 در صورت کار در شب'); assert.deepEqual(s.codes, [['510226001', '510226012']]); assert.equal(s.condition, 'در صورت کار در شب')
s = S('اضافه بها به ردیف های بتن ریزی، هرگاه ضخامت بتن برابر ١۵ سانتی متر یا کمتر باشد.'); assert.equal(s.on, 'بتن ریزی'); assert.match(s.condition, /^هرگاه ضخامت بتن برابر 15/)
s = S('اضافه بها به ردیف های جوشکاری لوله 56 اینچ برای جوشکاری با لوله با مقاومت مکانیکی بالاتر از X65'); assert.equal(s.on, 'جوشکاری لوله 56 اینچ')
assert.equal(S('کسر بها به ردیف 030101 در صورت عدم حمل').kind, 'deduct')
const rows = [
  { itemNo: '510226007', description: W(56, '0.625'), unit: 'سرجوش', chapterNo: '26' }, { itemNo: '510226009', description: W(56, '0.750'), unit: 'سرجوش', chapterNo: '26' }, { itemNo: '510226003', description: W(42, '0.625'), unit: 'سرجوش', chapterNo: '26' },
  { itemNo: '080101', description: 'تهیه و اجرای بتن با عیار 150', unit: 'متر مکعب', chapterNo: '8' }, { itemNo: '510226018', description: 'اضافه بها به ردیف های جوشکاری لوله 56 اینچ برای جوشکاری با لوله با مقاومت بالاتر', unit: 'سرجوش', chapterNo: '26' },
  { itemNo: '080302', description: 'اضافه بها برای بتن ریزی سقف ها', unit: 'متر مکعب', chapterNo: '8' },
]
const main = (r) => classify(r.description).kind === 'main', P = (i) => { const p = parentsOf(rows[i], classify(rows[i].description), rows, main); return [p.rows.map((r) => r.itemNo), !!p.doubt] }
assert.deepEqual(P(4), [['510226007', '510226009'], false], 'named by its words: every 56-inch welding row and no other')
assert.deepEqual(P(5), [['080101'], true], 'no row named: its chapter, said as a doubt')
assert.deepEqual(familyOf('کابل های قدرت — 16 <S<= 40 MM2').slots, [{ name: 'مقطع', op: 'range', v: 16, to: 40 }]); assert.deepEqual(familyOf('اتصال زمین S> 70 mm2').slots, [{ name: 'مقطع', op: 'min', v: 70 }])
assert.deepEqual(S('اضافه بهاء به ردیف 510301002 به ازای پرتونگاری در شب').codes, [['510301002']]); assert.equal(S('اضافه بها به ردیف 510701026شیب های بیش از 8 درصد - 25 % بهای ردیف 510701026').pct, 25)
console.log('price-list words: ok')
