import assert from 'node:assert/strict'
import { smsTemplates } from './smsTemplates.ts'
import { templateParams } from '../../../supabase/functions/sms/send.ts'
const long = 'بررسی تعیین تکلیف پیمان راکد با حضور پیمانکار و مشاور'
for (const t of smsTemplates('https://example.ir/')) {
  const p = templateParams(t.kind, { email: 'somebody.with.name@example.com', password: 'Ab3#xyzKLm9!', code: '123456', no: 'گ/۱۴۰۵/د/۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶۷۸', token: 'A'.repeat(24), title: long, starts_at: '2026-05-13T10:00:00Z', location: `سالن\n${long}` })
  assert.deepEqual([...t.text.matchAll(/#(\w+)#/g)].map((m) => m[1]).sort(), Object.keys(p).sort(), `${t.kind}: the text and the sender name the same variables`)
  for (const [k, v] of Object.entries(p)) assert.ok(v.length > 0 && v.length <= 25 && !/\n/.test(v), `${t.kind}.${k} fits SMS.ir (25): ${v}`)
}
// an SMS.ir call as it goes out: a template when every value fits, otherwise the plain text
const calls = []; globalThis.fetch = async (u, o) => { calls.push([u, JSON.parse(o.body)]); return new Response(JSON.stringify({ status: 1, data: { messageId: 5, messageIds: [6] } })) }
const { dispatch } = await import('../../../supabase/functions/sms/send.ts'), S = { sms_provider: 'smsir', sms_sender: '3000', sms_templates: { account: 77 } }
await dispatch(S, 'k', '09120000000', 'account', 'TEXT', { email: 'a@b.co', password: 'Ab3#xyzKLm9!' }); await dispatch(S, 'k', '09120000000', 'account', 'TEXT', { email: `${'a'.repeat(30)}@b.co`, password: 'Ab3#xyzKLm9!' })
assert.deepEqual(calls.map(([u, b]) => [u.split('/').pop(), b.templateId ?? b.messageText]), [['verify', 77], ['bulk', 'TEXT']]); assert.deepEqual(calls[0][1].parameters.map((x) => x.value), ['a', 'b.co', 'Ab3#xyzKLm9!'])
assert.equal(templateParams('meeting_reminder', { title: 'x', starts_at: '2026-05-13T10:00:00Z', location: null }).PLACE, 'طبق دعوت‌نامه', 'a place nobody gave is not invented')
