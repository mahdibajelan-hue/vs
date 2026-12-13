import assert from 'node:assert/strict'
import * as b from '../../../../supabase/functions/office-bot/logic.ts'
import * as g from '../../../../supabase/functions/office-gcal/logic.ts'

// ── the requester's conversation, start to submit
let t = b.converse('idle', {}, { text: 'سلام' }, null)
assert.equal(t.step, 'name')
t = b.converse(t.step, t.draft, { text: 'ع' }, null)
assert.equal(t.step, 'name')
t = b.converse(t.step, t.draft, { text: 'علی رضایی' }, null)
assert.equal(t.step, 'org')
t = b.converse(t.step, t.draft, { text: 'شرکت الف — مدیر پروژه' }, null)
assert.equal(t.draft.org, 'شرکت الف'); assert.equal(t.draft.role, 'مدیر پروژه')
t = b.converse(t.step, t.draft, { text: 'کم' }, null)
assert.equal(t.step, 'subject')
t = b.converse(t.step, t.draft, { text: 'هماهنگی تحویل لوله‌های خط ۹' }, null)
assert.equal(t.step, 'mode')
t = b.converse(t.step, t.draft, { text: 'نمی‌دانم' }, null)
assert.equal(t.step, 'mode')
t = b.converse(t.step, t.draft, { text: 'برخط (آنلاین)' }, null)
assert.equal(t.draft.mode, 'online')
assert.equal(t.markup.keyboard[0][0].request_contact, true)
assert.equal(t.markup.keyboard[1][0].request_contact, undefined)
t = b.converse(t.step, t.draft, { text: '۰۹۱۲ ۱۲۳ ۴۵۶۷' }, null)
assert.equal(t.draft.phone, '09121234567')
assert.equal(t.step, 'time')
t = b.converse(t.step, t.draft, { text: 'فرقی نمی‌کند' }, null)
assert.equal(t.step, 'confirm'); assert.equal(t.draft.time, null)
assert.match(t.reply, /علی رضایی/); assert.match(t.reply, /برخط/)
t = b.converse(t.step, t.draft, { text: 'req:submit' }, null)
assert.equal(t.submit, true)
// a shared contact, a bad number, «بدون شماره», cancel at any step
assert.equal(b.converse('phone', {}, { phone: '+98 912-000-1111' }, null).draft.phone, '+989120001111')
assert.equal(b.converse('phone', {}, { text: '123' }, null).step, 'phone')
assert.equal(b.converse('phone', {}, { text: 'بدون شماره' }, null).draft.phone, null)
assert.equal(b.converse('subject', { name: 'x' }, { text: 'انصراف' }, null).step, 'idle')
// someone with a request under review hears its state; /new starts again
assert.match(b.converse('idle', {}, { text: 'سلام' }, 'R-0012').reply, /R-0012/)
assert.equal(b.converse('idle', {}, { text: '/new' }, 'R-0012').step, 'name')
assert.equal(b.converse('org', { name: 'x' }, { text: 'شخصی' }, null).draft.org, '')

// ── links, codes, digits
assert.equal(b.startCode('/start ab12cd34ef'), 'ab12cd34ef')
assert.equal(b.startCode('/start'), null)
assert.equal(b.toLatinDigits('۰۹۱۲٣'), '09123')

// ── messages to requesters
const when = '2026-12-14T06:00:00Z' // 09:30 Tehran
assert.match(b.faWhen(when), /۰۹:۳۰/)
assert.match(b.faWhen(when), /آذر/)
assert.match(b.outboxText('request_approved', { code: 'R-0001', subject: 'x', starts_at: when, location: 'دفتر' }), /پذیرفته شد[\s\S]*۰۹:۳۰[\s\S]*محل: دفتر/)
assert.match(b.outboxText('request_rejected', { code: 'R-0001', note: 'سفر' }), /توضیح دفتر: سفر/)
assert.match(b.outboxText('meeting_moved', { code: 'R-0001', starts_at: when }), /زمان تازه/)
assert.equal(b.outboxText('nope', {}), '')

// ── staff messages and their buttons
const id = '11111111-2222-3333-4444-555555555555'
let s = b.staffMessage({ id: `ofp-${id}-p`, title: 'M-0001', body: 'جلسه منتظر تأیید', severity: 'action', recordId: id }, 'https://x/office')
assert.equal(s.markup.inline_keyboard[0][0].callback_data, `c:${id}`)
assert.equal(s.markup.inline_keyboard[1][0].url, 'https://x/office')
s = b.staffMessage({ id: `ofp-${id}-2026-12-13T10:00:00`, title: 'M-0001', body: 'جابه‌جایی', severity: 'action', recordId: id }, '')
assert.deepEqual(s.markup.inline_keyboard[0].map((x) => x.callback_data), [`a:${id}`, `r:${id}`])
s = b.staffMessage({ id: `ofi-${id}-late`, title: 'T-1', body: 'مهلت', severity: 'warn', recordId: id }, '')
assert.equal(s.markup, undefined)
assert.match(s.text, /⚠️/)
assert.deepEqual(b.staffAction(`a:${id}`), { action: 'approve', id })
assert.equal(b.staffAction('a:xyz'), null)
assert.equal(b.quietNow(new Date('2026-12-13T19:00:00Z')), true)   // 22:30 Tehran
assert.equal(b.quietNow(new Date('2026-12-13T06:00:00Z')), false)  // 09:30 Tehran
assert.match(b.agendaText([{ title: 'جلسه', starts_at: when, ends_at: '2026-12-14T07:00:00Z', status: 'pending', location: null, all_day: false }]), /۰۹:۳۰–۱۰:۳۰ جلسه \(منتظر تأیید\)/)

// ── Google: event body and the way back
const m = { id, code: 'M-0001', title: 'جلسه', kind: 'external', location: null, online_link: 'https://meet.example/x', starts_at: when, ends_at: '2026-12-14T07:00:00Z',
  all_day: false, status: 'pending', confidential: true, participants: 'الف', agenda: null }
const ev = g.eventBody(m)
assert.equal(ev.status, 'tentative'); assert.equal(ev.visibility, 'private'); assert.equal(ev.location, 'https://meet.example/x')
assert.equal(ev.extendedProperties.private.farinId, id)
assert.equal(ev.start.dateTime, '2026-12-14T06:00:00.000Z')
const allDay = g.eventBody({ ...m, all_day: true, starts_at: '2026-12-13T20:30:00Z', ends_at: '2026-12-14T20:29:00Z' }) // 14 Dec Tehran, 00:00–23:59
assert.deepEqual([allDay.start.date, allDay.end.date], ['2026-12-14', '2026-12-15'])
let p = g.applyPayload({ id: 'g1', etag: '"e"', status: 'confirmed', summary: 'x', start: { dateTime: '2026-12-14T09:30:00+03:30' }, end: { dateTime: '2026-12-14T10:30:00+03:30' }, extendedProperties: { private: { farinId: id } } })
assert.equal(p.start, '2026-12-14T06:00:00.000Z'); assert.equal(p.farin_id, id); assert.equal(p.all_day, false)
p = g.applyPayload({ id: 'g2', start: { date: '2026-12-14' }, end: { date: '2026-12-15' } })
assert.equal(p.all_day, true); assert.equal(p.start, '2026-12-13T20:30:00.000Z'); assert.equal(p.end, '2026-12-14T20:29:00.000Z')
p = g.applyPayload({ id: 'g3', status: 'cancelled' })
assert.equal(p.status, 'cancelled'); assert.equal(p.start, null)
assert.match(g.authUrl('cid', 'https://farin.example/', 'st'), /redirect_uri=https%3A%2F%2Ffarin\.example%2Ffunctions%2Fv1%2Foffice-gcal%2Fcallback/)
assert.match(g.authUrl('cid', 'https://farin.example', 'st'), /access_type=offline.*prompt=consent/)
assert.equal(g.safeReturn('javascript:alert(1)'), null)
assert.equal(g.safeReturn('http://evil.example/x'), null)
assert.equal(g.safeReturn('http://localhost:4301/office'), 'http://localhost:4301/office')
assert.equal(g.withParam('https://a.example/office?x=1', 'gcal', 'ok'), 'https://a.example/office?x=1&gcal=ok')
assert.equal(g.expired(null), true)
assert.equal(g.expired(new Date(Date.now() + 3600_000).toISOString()), false)

console.log('office bot and calendar logic: all assertions passed')
