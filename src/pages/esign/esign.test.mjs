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
  is({ r: rec({ held_version: 1, current_version: 2, versions: [ver({ version: 2 }), ver()] }) }, 'outdated'); is({ r: rec({ status: 'revoked', held_version: 1 }) }, 'revoked'); is({ r: rec({ status: 'signing' }) }, 'unsigned')
  is({ r: rec(), file: { found: true, match: true, version: 1, ours: true } }, 'genuine'); is({ r: rec(), file: { found: true, match: false, ours: true } }, 'altered'); is({ r: rec(), file: { found: true, match: false, ours: false } }, 'copy')
  is({ r: rec({ status: 'revoked' }), file: { found: true, match: true, version: 1, ours: true } }, 'revoked')
  is({ r: rec({ held_version: 1 }), qr: { ok: false, version: 1, hash: '' } }, 'forged'); is({ r: rec({ held_version: 1 }), qr: { ok: true, version: 1, hash: 'cd'.repeat(16) } }, 'forged'); is({ r: rec({ versions: [ver({ intact: false })] }) }, 'damaged')
}
