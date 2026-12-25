import assert from 'node:assert/strict'
import { readSpecs, compareSpecs, unitFactor } from './specs.ts'
const r = (description, o = {}) => readSpecs({ description, ...o })
const show = (a) => [a.type, a.size, a.cls, a.wall, a.grade.join('+')].join('|')
const v = (a, b, code) => compareSpecs(typeof a === 'string' ? r(a) : a, typeof b === 'string' ? r(b) : b, code)
const is = (a, b, want) => { const c = v(a, b); assert.equal(c.verdict, want, `${JSON.stringify(a)} ~ ${JSON.stringify(b)} → ${c.verdict}: ${c.notes.join(' | ')}`) }

assert.equal(show(r('شیر کشویی ۶ اینچ کلاس ۶۰۰ RF A216 WCB')), 'valve:gate|6|600||a216wcb')
assert.equal(show(r('GATE VALVE, 6", 600#, RF, ASTM A216 Gr. WCB')), 'valve:gate|6|600||a216wcb')
assert.equal(show(r('Pipe API 5L X65 PSL2, DN1200, WT 17.5 mm, SAWL')), 'pipe|48||17.5mm|x65psl2')
assert.equal(show(r('لولهٔ ۴۸ اینچ API 5L Gr. X65 PSL-2 ضخامت ۱۷٫۵ میلی‌متر')), 'pipe|48||17.5mm|x65psl2')
assert.equal(show(r('Pipe seamless 2" SCH 80 A106 Gr.B')), 'pipe|2||sch80|a106b')
assert.equal(show(r('Reducing Tee 6"x4" SCH40 A234 WPB')), 'tee|6x4||sch40|a234wpb')
assert.equal(show(r('سه راهی تبدیلی ۶ اینچ در ۴ اینچ رده ۴۰ A234 WPB')), 'tee|6x4||sch40|a234wpb')
assert.equal(show(r('Stud bolt 3/4" x 110 mm A193 B7')), 'stud|0.75|||a193b7'); assert.equal(r('Stud bolt 3/4" x 110 mm').len, '110')
assert.equal(r('Elbow 90 deg LR 1 1/2" SCH40').size, '1.5'); assert.equal(r('Elbow 90 deg LR 1½" SCH40').type, 'elbow:90')
assert.equal(r('valve', { size: '150' }).size, '6'); assert.equal(r('valve', { size: '6' }).size, '6'); assert.equal(r('valve', { size: '20' }).sizeSure, false)
assert.equal(r('valve', { rating: '600' }).cls, '600')

is('شیر کشویی ۶ اینچ کلاس ۶۰۰ RF A216 WCB', 'Gate Valve 6" 600# RF A216-WCB', 'same')
is('Gate valve DN150 class 600 RF A216 WCB', 'Gate Valve 6" 600# RF A216-WCB', 'same')
is('زانویی ۹۰ درجه ۴ اینچ SCH40 A234 WPB', 'Elbow 90° LR 4" SCH 40 A234-WPB', 'same')
// the same goods in the words of a Persian contract and of an English design list
is('واشر اسپیرال وند ۶ اینچ کلاس ۶۰۰ SS316', 'Gasket, spiral wound 6" 600# SS316', 'same'); is('استاد بولت با دو مهره 1" x 170 mm A193 B7', 'Stud bolt w/ 2 nuts 1" x 170 mm A193 B7', 'same')
is('زانو ۹۰ درجه شعاع بلند BW ۶ اینچ رده ۴۰', 'Elbow 90 LR, BW 6" SCH 40', 'same'); is('زانو ۹۰ درجه شعاع کوتاه BW ۶ اینچ رده ۴۰', 'Elbow 90 LR, BW 6" SCH 40', 'maybe')
is('شیرینک اسلیو پلی اتیلن سه لایه ۲۴ اینچ', 'Heat shrink sleeve, 3LPE 24"', 'same'); is('لوله درزجوش SAW ۲۴ اینچ X65', 'Pipe SAW BE 24" X65', 'same')
is('واشر تخت ۱ اینچ', 'Gasket 1"', 'no'); is('Pipe 2" SCH80 PE', 'Pipe 2" SCH80', 'maybe')
// what must never be joined
is('Gate Valve 6" 600# RF', 'Gate Valve 8" 600# RF', 'no'); is('Gate Valve 6" 600# RF', 'Gate Valve 6" 300# RF', 'no'); is('Gate Valve 6" 600# RF', 'Ball Valve 6" 600# RF', 'no')
is('Pipe 6" SCH40 A106 B', 'Pipe 6" SCH80 A106 B', 'no'); is('Elbow 45 deg 4" SCH40', 'Elbow 90 deg 4" SCH40', 'no'); is('Tee 6"x4" SCH40', 'Tee 6"x3" SCH40', 'no'); is('Stud bolt 3/4" x 110 mm', 'Stud bolt 3/4" x 120 mm', 'no')
// what needs a person
is('Gate Valve 6" 600# RF', 'Gate Valve 6" 600# RTJ', 'maybe'); is('Gate Valve 6" RF', 'Gate Valve 6" 600# RF', 'maybe'); is('Pipe 6" SCH40 A106 B', 'Pipe 6" SCH40 A333 Gr.6', 'maybe'); is('Pipe 6" SCH40', 'Pipe 6" 7.1mm thk', 'maybe')
is('Gate Valve 6" 600# RF motor operated', 'Gate Valve 6" 600# RF gear operated', 'maybe'); is('Pipe 6" SCH40 3LPE', 'Pipe 6" SCH40', 'maybe'); is('Cable 3x2.5 mm2', 'Cable 4x2.5 mm2', 'maybe'); is(r('Gate Valve 600#', { size: '20' }), r('Gate Valve 600#', { size: '20' }), 'maybe')
is('Pipe 48" X65 SAWL', 'Pipe 48" X65 SAWH', 'maybe'); assert.equal(r('Stud bolt for flange 3/4"').type, 'stud')
is('Pump skid', 'Office chair', 'no'); is('Special item KX-12', 'special item kx-12', 'same')
assert.equal(v('Gate Valve 6"', 'Gate Valve 6" 600#', true).verdict, 'same', 'the same code settles what is missing'); assert.equal(v('Gate Valve 6"', 'Gate Valve 8"', true).verdict, 'no', 'but not a contradiction')
assert.equal(unitFactor('متر', 'M'), 1); assert.equal(unitFactor('تن', 'kg'), 1000); assert.equal(unitFactor('شاخه', 'm'), null); assert.equal(unitFactor('', 'm'), null); assert.equal(unitFactor('عدد', 'EA'), 1)
console.log('material specs: ok')
