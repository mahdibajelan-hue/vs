import { test } from 'node:test'
import assert from 'node:assert/strict'
import { flowProblems, fullySigned } from './signCore.ts'
import { keyKind, onPhone, signedByPhone } from '../../../supabase/functions/esign/phone.ts'

const step = { seq: 1, title: 't', position_key: 'p', named: null, user_id: 'u', name: 'n', people: 1, level: 3, authority: true }
test('a turn is ready only with one person, level 3 and authority', () => {
  assert.deepEqual(flowProblems(step), [])
  assert.equal(flowProblems({ ...step, level: 2, authority: false }).length, 2)
  assert.match(flowProblems({ ...step, user_id: null, people: 2 })[0], /چند نفر/)
  assert.match(flowProblems({ ...step, user_id: null, people: 0 })[0], /کسی/)
})
test('the paper counts as signed only when every turn has signed', () => {
  const g = (status, ...st) => ({ status, signers: st.map((state) => ({ state })) })
  assert.equal(fullySigned(g('signed', 'signed', 'signed')), true)
  assert.equal(fullySigned(g('signing', 'signed', 'pending')), false)
  assert.equal(fullySigned(null), false)
})
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130', AND = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130 Mobile', MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605'
test('only a phone or tablet key is accepted', () => {
  assert.equal(keyKind({ ua: WIN, tablet: false, attachment: 'platform', transports: ['internal'] }), 'computer') // Windows Hello
  assert.equal(keyKind({ ua: WIN, tablet: false, attachment: 'cross-platform', transports: ['usb'] }), 'computer') // a security key
  assert.equal(keyKind({ ua: WIN, tablet: false, attachment: 'cross-platform', transports: ['hybrid', 'internal'] }), 'phone') // by QR
  assert.equal(keyKind({ ua: AND, tablet: false, attachment: 'platform', transports: ['internal'] }), 'phone')
  assert.equal(keyKind({ ua: AND, tablet: false, attachment: 'cross-platform', transports: ['nfc'] }), 'computer')
  assert.equal(keyKind({ ua: AND, tablet: false, aaguid: '08987058-cadc-4b81-b6e1-30de50dcbe96' }), 'computer')
  assert.equal(onPhone(MAC, true), true); assert.equal(onPhone(MAC, false), false); assert.equal(onPhone(WIN, true), false)
})
test('a key opened with the computer PIN does not sign', () => {
  assert.equal(signedByPhone({ ua: WIN, tablet: false, attachment: 'platform' }), false)
  assert.equal(signedByPhone({ ua: WIN, tablet: false, attachment: '' }), false)
  assert.equal(signedByPhone({ ua: WIN, tablet: false, attachment: 'cross-platform' }), true)
  assert.equal(signedByPhone({ ua: AND, tablet: false, attachment: 'platform' }), true)
})
