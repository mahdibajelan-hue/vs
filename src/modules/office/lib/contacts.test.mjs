import assert from 'node:assert/strict'
import { buildContacts, groupOf } from './contacts.ts'

const parties = [{ role: 'مشاور', name: 'مهندسین مشاور چگالش' }, { role: 'کارفرما', name: 'شرکت مهندسی و توسعه گاز ایران' }, { role: 'پیمانکار', name: 'شرکت پتروسازه' }]
assert.equal(groupOf({ user_id: 'u', org: 'پتروسازه' }, parties), 'contractor', 'the project names its contractor')
assert.equal(groupOf({ user_id: 'u', org: 'پتروسازه' }), 'staff')
assert.equal(groupOf({ user_id: 'u', org: 'مهندسین مشاور چگالش' }), 'consultant')
assert.equal(groupOf({ user_id: 'u', org: 'شرکت مهندسي و توسعه گاز' }, parties), 'staff', 'Arabic letters')
assert.equal(groupOf({ user_id: null, type: 'vendor' }), 'contractor')
assert.equal(groupOf({ user_id: null }), 'other')

const norm = (p) => (p ? p.replace(/^\+98/, '0') : null)
const req = (o) => ({ requester_name: 'رضا', requester_phone: '09120000001', requester_role: 'مدیر پروژه', requester_org: 'پتروسازه', requester_type: 'contractor', ...o })
const list = buildContacts([{ user_id: 'u1', name: 'سارا', phone: '09120000002', job: 'کارشناس' }, { user_id: null, name: 'رضا ر.', phone: '+989120000001' }, { user_id: 'u2', name: 'بی‌شماره', phone: null }],
  [req(), req({ requester_name: 'سارا (تلفنی)', requester_phone: '09120000002' }), req({ requester_name: 'بایگانی', requester_phone: null })],
  [{ name: 'مینا', phone: '09120000003', user_id: null, position: null, org: 'مشاور ناظر' }, { name: 'سارا', phone: null, user_id: 'u1', position: null, org: null }], parties, norm)
assert.deepEqual(list.map((c) => [c.name, c.group]).sort(), [['بی‌شماره', 'staff'], ['رضا', 'contractor'], ['سارا', 'staff'], ['مینا', 'consultant']].sort(), 'each person once, nobody unreachable')
console.log('office/contacts: all assertions passed')
