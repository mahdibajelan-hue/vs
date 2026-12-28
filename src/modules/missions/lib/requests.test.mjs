import test from 'node:test'
import assert from 'node:assert/strict'
import { isExtra, penaltiesOf, requestOwner, requestStep, requestSteps, requestTitle, requestTurn } from './requests.ts'

const r = (p) => ({ kind: 'book', later: true, directions: ['back'], status: 'awaiting_signatures', service: true, ...p })
const who = (p) => ({ isReq: false, canApprove: false, isAA: false, isSup: false, isAdmin: false, ...p })

test('a return asked for later has a timeline of its own; the main ticket form has not', () => {
  assert.equal(isExtra(r({})), true)
  assert.equal(isExtra(r({ later: false })), false)
  assert.equal(isExtra(r({ later: false, kind: 'cancel' })), true)
})
test('titles name the form and the way', () => {
  assert.equal(requestTitle(r({})), 'بلیت برگشت')
  assert.equal(requestTitle(r({ kind: 'cancel', directions: ['back', 'out'] })), 'لغو بلیت رفت و برگشت')
  assert.equal(requestTitle(r({ kind: 'change', directions: ['out'] })), 'تغییر سفر رفت')
  assert.equal(requestTitle(r({ kind: 'extend' })), 'تمدید مأموریت')
})
test('the path: applicant, executive, Administrative Affairs, support', () => {
  assert.equal(requestOwner(r({}), []), 'متقاضی')
  assert.equal(requestOwner(r({}), ['requester']), 'مجری طرح')
  assert.equal(requestOwner(r({}), ['requester', 'manager']), 'امور اداری')
  assert.equal(requestOwner(r({ status: 'sent' }), ['requester', 'manager', 'admin_affairs']), 'پشتیبانی')
  assert.equal(requestOwner(r({ status: 'issued' }), []), null)
  assert.equal(requestStep(r({ status: 'issued' }), []), 4)
})
test('an extension without a ticket ends with the executive', () => {
  assert.equal(requestSteps(r({ kind: 'extend', service: false })).length, 2)
  assert.equal(requestStep(r({ kind: 'extend', service: false, status: 'issued' }), []), 2)
  assert.equal(requestSteps(r({ kind: 'extend' })).length, 4)
})
test('whose turn: the executive before Administrative Affairs, never the applicant for himself', () => {
  assert.equal(requestTurn(r({}), ['requester'], who({ canApprove: true })), 'approve')
  assert.equal(requestTurn(r({}), ['requester'], who({ isAA: true })), null)
  assert.equal(requestTurn(r({}), ['requester', 'manager'], who({ isAA: true })), 'send')
  assert.equal(requestTurn(r({}), ['requester', 'manager'], who({ isAA: true, isReq: true })), null)
  assert.equal(requestTurn(r({}), [], who({ isReq: true })), 'sign')
  assert.equal(requestTurn(r({ status: 'sent' }), [], who({ isSup: true })), 'issue')
  assert.equal(requestTurn(r({ status: 'cancelled' }), [], who({ isReq: true, canApprove: true })), null)
})
test('penalties: one sum per traveller; nothing for a ticket without a penalty', () => {
  assert.deepEqual(penaltiesOf([{ participant: 'a', name: 'الف', penalty: 100 }, { participant: 'a', name: 'الف', penalty: '50' }, { participant: 'b', name: 'ب', penalty: 0 }, { participant: 'c', name: 'ج' }]),
    [{ participantId: 'a', name: 'الف', penalty: 150 }])
  assert.deepEqual(penaltiesOf(undefined), [])
})
