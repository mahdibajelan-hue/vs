import assert from 'node:assert/strict'
import { against, fieldsOf } from './fields.ts'
import { letterNet, readLetters } from './letters.ts'
import { random } from './net.ts'
// the words of a real film, as the engine reads them
const f = fieldsOf([{ side: 'top', text: '1GEDC 1GAT 1X56 GAS M1AND0AB-AJABSH1R DATE0407 18' }, { side: 'bottom', text: '00 56 TMK 1125 J675 WS 190 19 20 16 4 27 40' }])
assert.equal(f.joint, '675'); assert.equal(f.day, '1404/07/18'); assert.equal(f.od, '56'); assert.equal(f.thk, '1125'); assert.deepEqual(f.stamps, ['190', '19', '20', '16', '4', '27', '40'])
assert.equal(fieldsOf([{ side: 'bottom', text: '0D 56 TMK 1 125 J67S WS 19 20' }]).thk, '1.125'); assert.equal(fieldsOf([{ side: 'bottom', text: 'J67S WS 19' }]).joint, '675')
const a = against(f, { weld: 'W-675', odIn: 56, thkMm: 28.575, date: '', stamps: ['190', '74'] }), by = Object.fromEntries(a.map((x) => [x.k, x]))
assert.equal(by.joint.say, 'ok'); assert.equal(by.od.say, 'ok'); assert.equal(by.thk.say, 'ok'); assert.deepEqual(by.stamps.missing, ['74']); assert.equal(against(f, { weld: 'W-406', odIn: 48, thkMm: 15.9, date: '', stamps: [] }).filter((x) => x.say === 'diff').length, 3)
// letters drawn on a film, right way up and turned round
const FONT = { J: '..111...1....1....1....1.1..1..11..', 6: '.111.1...11....1111.1...11...1.111.', 7: '11111....1...1...1...1....1....1...', E: '111111....1111.1....1....1....11111', 5: '111111....1111.....1....11...1.111.' }
const w = 1600, h = 400, r = random(4), d = new Uint8Array(w * h).map(() => 40 + r() * 10), k = 5
for (let y = 170; y < 230; y++) for (let x = 0; x < w; x++) d[y * w + x] = 120 + r() * 8
;[...'J77J77J7'].forEach((c, n) => { for (let j = 0; j < 7 * k; j++) for (let i = 0; i < 5 * k; i++) if (FONT[c][Math.floor(j / k) * 5 + Math.floor(i / k)] === '1') for (let q = 0; q < 2; q++) d[(300 + j) * w + 300 + n * 38 + (n > 2 ? 120 : 0) + i + q] = 200 })
const bead = { turned: false, light: true, block: w, top: [170], bottom: [230], width: 60 }, net = await letterNet(), text = (R) => R.lines.map((l) => l.words.map((x) => x.text).join(' ')).join('|')
const one = readLetters({ w, h, d }, bead, null, 4, net); assert.equal(one.turned, ''); assert.match(text(one), /J77/)
const back = readLetters({ w, h, d: d.slice().reverse() }, { ...bead, top: [h - 230], bottom: [h - 170] }, null, 4, net); assert.equal(back.turned, 'both'); assert.match(text(back), /J77/)
console.log('lead letters: ok', text(one))
