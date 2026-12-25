import assert from 'node:assert/strict'
import { canonical, sha256Hex } from '../../../supabase/functions/esign/seal.ts'

// canonical JSON: keys sorted at every level, no spaces, undefined dropped — the text the seal signs
assert.equal(canonical({ b: 1, a: { d: [2, { z: 'ی', y: null }], c: true } }), '{"a":{"c":true,"d":[2,{"y":null,"z":"ی"}]},"b":1}')
assert.equal(canonical({ x: undefined, y: 1 }), '{"y":1}')
assert.equal(canonical([]), '[]')
assert.equal(canonical('سند'), '"سند"')
// the same data in another key order gives the same text
assert.equal(canonical({ a: 1, b: 2 }), canonical({ b: 2, a: 1 }))
// SHA-256 (the test vector of FIPS 180-2)
assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
assert.notEqual(await sha256Hex('abc'), await sha256Hex('abd'))
console.log('esign: ok')

// ── authenticity (esign/005): the QR code's payload, the verdicts, and the function's copy of the Persian text rules
import { readFileSync as readA } from 'node:fs'
import { checkMark, pack, pageSeal, rosetteSeed, signMark, unpack } from '../../../supabase/functions/esign/mark.ts'
import { verdictOf, VERDICT } from './verdict.ts'
{
  const root = new URL('../../../', import.meta.url), a = readA(new URL('src/modules/basicdesign/review/faText.ts', root), 'utf8'), b = readA(new URL('supabase/functions/esign/faText.ts', root), 'utf8')
  assert.equal(b.split('\n').slice(1).join('\n').replace('npm:bidi-js@1.0.3', 'bidi-js'), a, 'supabase/functions/esign/faText.ts must be the same as the review desk\'s')
  const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']), pub = Buffer.from(await crypto.subtle.exportKey('raw', kp.publicKey)).toString('base64')
  const m = { key: 1, at: 1798022819, version: 2, pages: 4, code: 'FD-NSU9AQ7CKT', check: 'JW4BZL', hash: 'ab'.repeat(16), facts: [{ k: 'no', v: 'C-2' }, { k: 'payable', v: '6568800000' }] }
  const p = await signMark(m, kp.privateKey)
  assert.deepEqual(unpack(p).mark, m); assert.equal((await checkMark(p, pub)).ok, true)
  for (const i of [3, 40, 66, p.length - 5]) assert.equal((await checkMark(p.slice(0, i) + (p[i] === 'A' ? 'B' : 'A') + p.slice(i + 1), pub))?.ok ?? false, false, `a changed letter at ${i}`)
  assert.equal(unpack('zzz'), null); assert.ok(pack(m).length < 110)
  const k1 = new Uint8Array(32).fill(1), k2 = new Uint8Array(32).fill(2)
  assert.match(await pageSeal(k1, m.code, 1, 1, 'x'), /^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  assert.notEqual(await pageSeal(k1, m.code, 1, 1, 'x'), await pageSeal(k1, m.code, 1, 1, 'y')); assert.notEqual(await pageSeal(k1, m.code, 1, 1, 'x'), await pageSeal(k2, m.code, 1, 1, 'x'))
  assert.notDeepEqual(await rosetteSeed(k1, 'FD-A', 1), await rosetteSeed(k1, 'FD-B', 1))

  const ver = (o = {}) => ({ version: 1, status: 'signed', closed_at: null, intact: true, content_sha256: 'ab'.repeat(32), ...o }), rec = (o = {}) => ({ found: true, status: 'signed', level: 1, current_version: 1, versions: [ver()], ...o })
  const is = (k, v) => { assert.equal(verdictOf(k), v); assert.ok(VERDICT[v].fa) }
  is({ r: { found: false } }, 'unknown'); is({ r: rec() }, 'registered'); is({ r: rec({ held_version: 1, level: 2 }) }, 'paper'); is({ r: rec({ wrong_check: true }) }, 'wrong')
  // a scan alone never says «genuine»: only the holder's comparison or the file does
  assert.equal(VERDICT.paper.tone, 'wait'); is({ r: rec({ held_version: 1, level: 2 }), said: true }, 'matched'); is({ r: rec({ held_version: 1, level: 2 }), said: false }, 'mismatch'); is({ r: rec({ status: 'revoked', held_version: 1 }), said: true }, 'revoked')
  is({ r: rec(), said: true }, 'registered'); is({ r: rec({ held_version: 1 }), said: true, file: { found: true, match: false, ours: true } }, 'altered')
  is({ r: rec({ held_version: 1, current_version: 2, versions: [ver({ version: 2 }), ver()] }) }, 'outdated'); is({ r: rec({ status: 'revoked', held_version: 1 }) }, 'revoked'); is({ r: rec({ status: 'signing' }) }, 'unsigned')
  is({ r: rec(), file: { found: true, match: true, version: 1, ours: true } }, 'genuine'); is({ r: rec(), file: { found: true, match: false, ours: true } }, 'altered'); is({ r: rec(), file: { found: true, match: false, ours: false } }, 'copy')
  is({ r: rec({ status: 'revoked' }), file: { found: true, match: true, version: 1, ours: true } }, 'revoked')
  is({ r: rec({ held_version: 1 }), qr: { ok: false, version: 1, hash: '' } }, 'forged'); is({ r: rec({ held_version: 1 }), qr: { ok: true, version: 1, hash: 'cd'.repeat(16) } }, 'forged'); is({ r: rec({ versions: [ver({ intact: false })] }) }, 'damaged')
}

// ── hidden layers, the ZIP of the dispute dossier and the comparison of pages (esign/007)
import { DOT, EMBLEM, GRAIN, RECORD, dotsOf, grainScore, grains, hide, readDots, readRecord, readTile, readWeave, recordOf, tileOf, unhide, weave, weaveScore } from '../../../supabase/functions/esign/hidden.ts'
import { crc32, zip } from '../../../supabase/functions/esign/zip.ts'
import { keyStream, tagBits } from '../../../supabase/functions/esign/mark.ts'
import { pageDiff } from './lab/labCore.ts'
{
  const tag = { code: 'FD-NSU9AQ7CKT', version: 4, copy: 27 }, tile = tileOf(tag); assert.deepEqual(readTile(tile), tag)
  const hurt = tile.map((r) => [...r]); hurt[5][4] ^= 1; assert.notDeepEqual(readTile(hurt), tag, 'a changed dot is noticed')
  // the margins of an A4 page at 300 dpi
  const W = 595, H = 842, k = 300 / 72, g = { w: Math.round(W * k), h: Math.round(H * k), data: null }; g.data = new Uint8Array(g.w * g.h).fill(255)
  for (const [x, y] of dotsOf(tag, W, H)) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = Math.round(x * k) + i, Y = Math.round(y * k) + j; if (X >= 0 && Y >= 0 && X < g.w && Y < g.h) g.data[Y * g.w + X] = 90 }
  assert.deepEqual(readDots(g, W)[0]?.tag, tag); assert.ok(DOT.size < 1)
  const s1 = new Uint8Array(32).fill(1), s2 = new Uint8Array(32).fill(2), b1 = await tagBits(s1, tag.code, 4), b2 = await tagBits(s2, tag.code, 4), read = readWeave(weave(b1))
  assert.ok(weaveScore(read, b1) > 0.7); assert.ok(weaveScore(read, b2) < 0.6)
  const st = (s) => keyStream(s, 'x', (GRAIN.n * GRAIN.n) / 8), r1 = grains(await st(s1)), r2 = grains(await st(s2)), z = 6, pic = { w: GRAIN.n * z, h: GRAIN.n * z, data: new Uint8Array((GRAIN.n * z) ** 2) }
  for (let y = 0; y < pic.h; y++) for (let x = 0; x < pic.w; x++) pic.data[y * pic.w + x] = r1[Math.floor(y / z) * GRAIN.n + Math.floor(x / z)] ? 0 : 255
  assert.ok(grainScore(pic, r1) > 0.8); assert.ok(Math.abs(grainScore(pic, r2)) < 0.15)
  const rgb = new Uint8Array(EMBLEM * EMBLEM * 3).fill(128), rec = new Uint8Array(RECORD); rec.set(recordOf({ ...tag, pages: 4, hash: 'ab'.repeat(32) })); hide(rgb, rec)
  const back = unhide(rgb, RECORD); assert.deepEqual(back, rec); assert.equal(readRecord(back).copy, 27); assert.equal(unhide(new Uint8Array(rgb.length).fill(128), RECORD) && readRecord(unhide(new Uint8Array(rgb.length).fill(128), RECORD)), null)
  // ZIP: the test value of CRC-32, and an archive whose first entry can be read back
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926)
  const u = zip([{ name: 'سند.txt', data: new TextEncoder().encode('abc') }, { name: 'b', data: new Uint8Array(5) }], new Date('2026-12-23T10:00:00Z')), v = new DataView(u.buffer), nl = v.getUint16(26, true)
  assert.equal(new TextDecoder().decode(u.slice(30, 30 + nl)), 'سند.txt'); assert.equal(new TextDecoder().decode(u.slice(30 + nl, 33 + nl)), 'abc'); assert.equal(v.getUint16(u.length - 12, true), 2)
  // two pictures of a page: the same but moved by two pixels, then with one figure changed
  const page = (dx, more) => { const p = { w: 600, h: 800, data: new Uint8Array(600 * 800).fill(255) }, box = (x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) p.data[j * 600 + i + dx] = 0 }; for (let l = 0; l < 20; l++) for (let c = 0; c < 12; c++) box(40 + c * 42, 40 + l * 34, 25 + ((l * c) % 9), 9); if (more) box(300, 740, 60, 12); return p }
  assert.equal(pageDiff(page(0), page(2)).boxes.length, 0); const d = pageDiff(page(0), page(2, true)); assert.equal(d.boxes.length, 1); assert.ok(Math.abs(d.boxes[0].y - 740 / 800) < 0.02)
}
console.log('esign hidden layers: ok')
