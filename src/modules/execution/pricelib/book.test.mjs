import assert from 'node:assert/strict'
import { build, compare } from './book.ts'
import { rowsFromPages } from './pdfTable.ts'
const R = (itemNo, description, unit, unitPrice, o = {}) => ({ itemNo, description, unit, unitPrice, spec: '', chapter: 'فصل 1- ریسه', chapterNo: '1', starred: false, remark: '', pct: null, doubt: '', ...o })
const y1 = build([R('510101026', 'ریسه لوله 56 اینچ', 'متر', 1000), R('510101027', 'اضافه بها به ردیف 510101026 بابت لوله عایق شده', 'متر', 70), R('510101030', 'حمل لوله', 'تن', 5)])
assert.deepEqual([y1[1].kind, y1[1].parents, y1[1].surchargePct, y1[1].condition], ['surcharge', ['510101026'], 7, 'بابت لوله عایق شده'])
const y2 = build([R('510101026', 'ریسه  لوله‌ ۵۶ اینچ', 'متر', 1500), R('510101027', 'اضافه بها به ردیف 510101026 بابت لوله عایق شده یا دفنی', 'متر', 105), R('510101031', 'بارگیری لوله', 'تن', 9)])
assert.deepEqual(compare(y1, y2).map((c) => [c.kind, (c.now ?? c.before).itemNo]), [['price', '510101026'], ['text', '510101027'], ['new', '510101031'], ['gone', '510101030']])
// a page as pdf.js gives it: Persian digits in pieces, a two-line description, header of two lines
const h = .012, bit = (raw, x, y, w) => ({ raw, box: { x, y, w, h } })
const page = { ratio: .7, bits: [bit('فصل ۳- عملیات خاکی', .6, .05, .2), bit('شماره', .86, .1, .05), bit('شرح', .6, .1, .04), bit('واحد', .38, .1, .04), bit('بهای واحد', .2, .1, .08), bit('مقدار', .1, .1, .04), bit('(ریال)', .22, .115, .04),
  bit('۰۳۰۱۰۳', .85, .15, .07), bit('کندن زمین در زمین', .6, .15, .2), bit('سنگی تا ۲ متر', .65, .167, .15), bit('مترمکعب', .37, .15, .06), bit('۷۹', .2, .15, .02), bit(',', .22, .15, .004), bit('۷۰۰', .225, .15, .03),
  bit('030105', .85, .2, .07), bit('حمل خاک', .7, .2, .1), bit('مترمکعب', .37, .2, .06)] }
const { rows, warnings } = rowsFromPages([page, { ratio: .7, bits: [] }])
assert.deepEqual(rows.map((r) => [r.itemNo, r.description, r.unit, r.unitPrice, r.chapter, r.doubt]), [['030103', 'کندن زمین در زمین سنگی تا 2 متر', 'مترمکعب', 79700, 'فصل 3- عملیات خاکی', ''], ['030105', 'حمل خاک', 'مترمکعب', 0, 'فصل 3- عملیات خاکی', 'بها خوانده نشد یا خالی است']])
assert.equal(warnings.length, 1)
assert.match(rowsFromPages([{ ratio: 1, bits: [] }]).warnings[0], /اسکن/)
console.log('price-list book: ok')
