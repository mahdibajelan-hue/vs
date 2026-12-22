import assert from 'node:assert/strict'
import * as b from '../../../../supabase/functions/office-bot/logic.ts'
import * as g from '../../../../supabase/functions/office-gcal/logic.ts'

// ── first visit: introduce once, then the menu
let t = b.converse('idle', {}, {}, { text: '/start' })
assert.equal(t.step, 'p_name')
t = b.converse(t.step, t.draft, {}, { text: 'ع' })
assert.equal(t.step, 'p_name')
t = b.converse(t.step, t.draft, {}, { text: 'علی رضایی' })
let prof = t.profile
assert.equal(t.step, 'p_org'); assert.equal(prof.name, 'علی رضایی')
t = b.converse(t.step, t.draft, prof, { text: 'شرکت الف — مدیر پروژه' }); prof = t.profile
assert.deepEqual([prof.org, prof.role], ['شرکت الف', 'مدیر پروژه'])
assert.equal(t.markup.keyboard[0][0].request_contact, true)
t = b.converse(t.step, t.draft, prof, { text: '۰۹۱۲ ۱۲۳ ۴۵۶۷' }); prof = t.profile
assert.equal(prof.phone, '09121234567')
assert.equal(t.step, 'menu'); assert.match(t.reply, /ذخیره شد/); assert.match(t.reply, /علی عزیز/)
assert.equal(t.markup.keyboard[0][0].text, b.MENU.meeting)
assert.equal(t.markup.is_persistent, true)

// ── coming back: no introduction, straight to the menu
t = b.converse('idle', {}, prof, { text: 'سلام' })
assert.equal(t.step, 'menu'); assert.match(t.reply, /علی عزیز، چه کاری/)
assert.equal(b.converse('menu', {}, prof, { text: '/start' }).step, 'menu')
assert.equal(b.converse('menu', {}, prof, { text: 'چیزی' }).step, 'menu')

// ── meeting: subject, mode, time, confirm (3 questions)
t = b.converse('menu', {}, prof, { text: b.MENU.meeting })
assert.equal(t.step, 'm_subject')
t = b.converse(t.step, t.draft, prof, { text: 'کم' }); assert.equal(t.step, 'm_subject')
t = b.converse(t.step, t.draft, prof, { text: 'هماهنگی تحویل لوله‌های خط ۹' }); assert.equal(t.step, 'm_mode')
t = b.converse(t.step, t.draft, prof, { text: 'برخط (آنلاین)' }); assert.equal(t.draft.mode, 'online')
t = b.converse(t.step, t.draft, prof, { text: 'فرقی نمی‌کند' })
assert.equal(t.step, 'm_confirm'); assert.match(t.reply, /علی رضایی، شرکت الف/); assert.match(t.reply, /برخط/)
t = b.converse(t.step, t.draft, prof, { text: 'req:submit' })
assert.equal(t.submit, 'meeting'); assert.equal(t.step, 'menu')

// ── phone call: asks for the number only when it is missing
t = b.converse('menu', {}, prof, { text: b.MENU.call })
assert.equal(t.step, 'c_subject'); assert.match(t.reply, /۰۹۱۲۱۲۳۴۵۶۷/)
const noPhone = { ...prof, phone: null }
t = b.converse('menu', {}, noPhone, { text: b.MENU.call }); assert.equal(t.step, 'c_phone')
t = b.converse(t.step, t.draft, noPhone, { text: 'بدون شماره' }); assert.equal(t.step, 'c_phone')
t = b.converse(t.step, t.draft, noPhone, { phone: '+98 912 000 1111' }); assert.equal(t.profile.phone, '+989120001111'); assert.equal(t.step, 'c_subject')
t = b.converse(t.step, t.draft, t.profile, { text: 'قرارداد' }); assert.equal(t.step, 'c_time')
t = b.converse(t.step, t.draft, prof, { text: 'عصر' }); assert.equal(t.step, 'c_confirm'); assert.match(t.reply, /تماس تلفنی/)
assert.equal(b.converse(t.step, t.draft, prof, { text: 'ثبت' }).submit, 'call_back')

// ── message to the office
t = b.converse('menu', {}, prof, { text: b.MENU.message })
t = b.converse(t.step, t.draft, prof, { text: 'نامهٔ شمارهٔ ۱۲ ارسال شد' }); assert.equal(t.step, 'g_confirm')
assert.equal(b.converse(t.step, t.draft, prof, { text: 'req:submit' }).submit, 'message')

// ── back to the menu, or straight to another item, at any step
assert.equal(b.converse('m_mode', { kind: 'meeting', subject: 'x' }, prof, { text: b.BACK }).step, 'menu')
assert.equal(b.converse('m_mode', { kind: 'meeting', subject: 'x' }, prof, { text: b.MENU.message }).step, 'g_text')
assert.equal(b.converse('m_confirm', { kind: 'meeting' }, prof, { text: 'req:cancel' }).step, 'menu')
assert.equal(b.converse('menu', {}, prof, { text: b.MENU.track }).track, true)
// «مشخصات من»: the details with a button per field; one field is fixed without asking the rest again
t = b.converse('menu', {}, prof, { text: b.MENU.profile })
assert.equal(t.step, 'menu'); assert.match(t.reply, /شرکت الف/)
assert.deepEqual(t.markup.inline_keyboard.flat().map((x) => x.callback_data), ['pf:name', 'pf:org', 'pf:phone', 'pf:all'])
t = b.converse('menu', {}, prof, { text: 'pf:name' }); assert.equal(t.step, 'p_name')
t = b.converse(t.step, t.draft, prof, { text: 'علی رضایی‌نژاد' })
assert.equal(t.step, 'menu'); assert.equal(t.profile.name, 'علی رضایی‌نژاد'); assert.equal(t.profile.org, 'شرکت الف'); assert.match(t.reply, /به‌روز شد/)
t = b.converse('menu', {}, prof, { text: 'pf:org' }); assert.equal(t.step, 'p_org')
t = b.converse(t.step, t.draft, prof, { text: 'شرکت ب، کارشناس' }); assert.equal(t.step, 'menu'); assert.deepEqual([t.profile.org, t.profile.role, t.profile.phone], ['شرکت ب', 'کارشناس', '09121234567'])
t = b.converse('menu', {}, prof, { text: 'pf:phone' }); assert.equal(t.step, 'p_phone')
t = b.converse(t.step, t.draft, prof, { text: '09350001122' }); assert.equal(t.step, 'menu'); assert.equal(t.profile.phone, '09350001122')
t = b.converse('menu', {}, prof, { text: 'pf:all' }); assert.equal(t.step, 'p_name')
t = b.converse(t.step, t.draft, prof, { text: 'علی رضایی' }); assert.equal(t.step, 'p_org')
assert.equal(b.profileField('pf:org'), 'org'); assert.equal(b.profileField('pf:x'), undefined)
// someone who never introduced themselves cannot skip it
assert.equal(b.converse('menu', {}, {}, { text: b.MENU.meeting }).step, 'p_name')

// ── tracking one's requests
const tr = b.trackMessage([
  { code: 'R-0012', kind: 'meeting', subject: 'تحویل', status: 'approved', received_at: '2026-12-10T08:00:00Z', starts_at: '2026-12-14T06:00:00Z', decision_note: null, referred_to: null },
  { code: 'R-0013', kind: 'call_back', subject: 'قرارداد', status: 'new', received_at: '2026-12-12T08:00:00Z', starts_at: null, decision_note: null, referred_to: null },
])
assert.match(tr.text, /R-0012[\s\S]*پذیرفته[\s\S]*۰۹:۳۰/)
assert.match(tr.text, /درخواست تماس تلفنی/)
assert.deepEqual(tr.markup.inline_keyboard, [[{ text: 'لغو R-0013', callback_data: 'cx:R-0013' }]])
assert.equal(b.trackMessage([]).markup, undefined)
assert.equal(b.cancelCode('cx:R-0013'), 'R-0013')
assert.equal(b.cancelCode('cx:DROP TABLE'), null)
assert.match(b.submitted('R-0013', 'call_back'), /درخواست تماس تلفنی شما با کد R-0013/)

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
assert.match(b.outboxText('request_approved', { code: 'R-0002', subject: 'x', kind: 'call_back' }), /درخواست تماس شما/)
// what to bring: in the approval and in the day-before reminder, by kind of meeting; a phone call needs no papers
const ok = b.outboxText('request_approved', { code: 'R-0003', subject: 'x', starts_at: when, ends_at: new Date(Date.parse(when) + 45 * 60000).toISOString(), mkind: 'external', mode: 'in_person' })
assert.match(ok, /مستندات مرتبط/); assert.match(ok, /مشکلات و موانع/); assert.match(ok, /راه‌حل‌های پیشنهادی/); assert.match(ok, /۴۵ دقیقه/)
assert.match(b.outboxText('meeting_prep', { code: 'R-0003', subject: 'x', starts_at: when, mkind: 'site_visit', mode: 'in_person' }), /یادآوری ملاقات[\s\S]*بازدید[\s\S]*لوازم ایمنی/)
assert.match(b.outboxText('meeting_prep', { code: 'R-0003', subject: 'x', starts_at: when, mkind: 'online', mode: 'online' }), /برخط[\s\S]*پیوند جلسه/)
const ph = b.outboxText('meeting_prep', { code: 'R-0004', subject: 'x', starts_at: when, mkind: 'external', mode: 'phone' })
assert.match(ph, /یادآوری تماس/); assert.doesNotMatch(ph, /مستندات/)
assert.doesNotMatch(b.outboxText('request_approved', { code: 'R-0005', subject: 'x', kind: 'meeting', mode: 'phone', starts_at: when }), /مستندات|زودتر حاضر/)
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

// ── meeting invitations
{
  assert.equal(b.inviteToken('/start i_0123456789abcdef'), '0123456789abcdef')
  assert.equal(b.inviteToken('/start abcdef123456'), null)
  assert.equal(b.startCode('/start i_0123456789abcdef'), null)
  const id = '11111111-2222-3333-4444-555555555555'
  assert.deepEqual(b.inviteReply(`iv:y:${id}`), { yes: true, id }); assert.deepEqual(b.inviteReply(`iv:n:${id}`), { yes: false, id }); assert.equal(b.inviteReply('iv:y:x'), null)
  const when = '2026-12-15T06:00:00Z', end = '2026-12-15T07:00:00Z'
  const p = { id, name: 'علی کریمی', title: 'هماهنگی تحویل', starts_at: when, ends_at: end, location: 'دفتر مجری', host: 'مهدی باجلان', agenda: 'برنامهٔ تحویل', mkind: 'internal', mode: 'in_person' }
  const t = b.outboxText('invite', p)
  assert.match(t, /دعوت‌نامهٔ جلسه[\s\S]*علی کریمی گرامی[\s\S]*هماهنگی تحویل[\s\S]*محل: دفتر مجری[\s\S]*مهدی باجلان[\s\S]*دستور جلسه[\s\S]*مشکلات و موانع[\s\S]*راه‌حل‌های پیشنهادی[\s\S]*۶۰ دقیقه[\s\S]*اعلام کنید/)
  assert.deepEqual(b.outboxMarkup('invite', p).inline_keyboard[0].map((x) => x.callback_data), [`iv:y:${id}`, `iv:n:${id}`])
  assert.match(b.outboxText('invite_moved', { ...p, starts_at: end }), /زمان جلسهٔ «هماهنگی تحویل» تغییر کرد/)
  assert.ok(b.outboxMarkup('invite_moved', p))
  assert.match(b.outboxText('invite_cancelled', p), /لغو شد/)
  assert.match(b.outboxText('invite_cancelled', { ...p, removed: true }), /دیگر لازم نیست/)
  assert.equal(b.outboxMarkup('invite_cancelled', p), undefined)
  assert.match(b.outboxText('invite_prep', { ...p, replied: false }), /یادآوری جلسهٔ فردا[\s\S]*اعلام نکرده‌اید/)
  assert.equal(b.outboxMarkup('invite_prep', { ...p, replied: true }), undefined)
  assert.equal(b.outboxMarkup('request_approved', { code: 'R-1' }), undefined)
}
console.log('office bot invitations: all assertions passed')

// ── «درخواست جلسه»: the same three questions as a visit, saved as a session; the invitation names the chair and the secretary
{
  const pr = { name: 'علی رضایی', org: 'شرکت الف', phone: '09121234567' }
  let s = b.converse('menu', {}, pr, { text: b.MENU.session })
  assert.equal(s.step, 'm_subject'); assert.equal(s.draft.kind, 'session'); assert.match(s.reply, /موضوع جلسه/)
  s = b.converse(s.step, s.draft, pr, { text: 'هماهنگی پیمانکاران قطعهٔ ۳' }); assert.match(s.reply, /جلسه به چه صورت/)
  s = b.converse(s.step, s.draft, pr, { text: 'حضوری' })
  s = b.converse(s.step, s.draft, pr, { text: 'یکشنبه صبح' })
  assert.equal(s.step, 'm_confirm'); assert.match(s.reply, /^👥 درخواست جلسه\n/); assert.match(s.reply, /نحوهٔ برگزاری: حضوری/)
  assert.equal(b.converse(s.step, s.draft, pr, { text: 'req:submit' }).submit, 'session')
  assert.equal(b.converse('menu', {}, pr, { text: 'درخواست جلسه' }).draft.kind, 'session')
  assert.match(b.submitted('R-0009', 'session'), /درخواست جلسه شما با کد R-0009/)
  assert.ok(b.menuMarkup().keyboard.flat().some((k) => k.text === b.MENU.session))
  const inv = b.outboxText('invite', { id: '00000000-0000-0000-0000-000000000001', name: 'رضا', title: 'هماهنگی', starts_at: '2026-12-15T06:00:00Z', ends_at: '2026-12-15T07:00:00Z', chair: 'مهدی باجلان', secretary: 'حسین رادمهر', mkind: 'internal', mode: 'in_person' })
  assert.match(inv, /رئیس جلسه: مهدی باجلان · دبیر جلسه: حسین رادمهر/)
  assert.doesNotMatch(b.outboxText('invite', { id: '00000000-0000-0000-0000-000000000001', name: 'رضا', title: 'x', starts_at: '2026-12-15T06:00:00Z' }), /رئیس جلسه/)
  assert.match(b.outboxText('request_approved', { code: 'R-9', subject: 'x', kind: 'session', starts_at: '2026-12-15T06:00:00Z' }), /درخواست جلسهٔ شما/)
}
console.log('office bot session requests: all assertions passed')

// ── messages of the minutes and resolutions centre
{
  assert.match(b.outboxText('mn_chair', { code: 'ص‌ج-1405-001', title: 'هماهنگی' }), /برای تأیید شما \(رئیس جلسه\)[\s\S]*صورت‌جلسات و مصوبات/)
  assert.match(b.outboxText('mn_sign', { code: 'X', title: 't', due: '2026-12-20' }), /تأیید الکترونیکی[\s\S]*مهلت تأیید: .*۱۴۰۵/)
  assert.match(b.outboxText('mn_sign', { code: 'X', title: 't', again: true }), /یادآوری/)
  const pub = b.outboxText('mn_published', { code: 'X', title: 't', mine: [{ code: 'X/1', title: 'اقدام', due: '2026-12-20' }] })
  assert.match(pub, /ابلاغ شد[\s\S]*اقدام‌های به عهدهٔ شما[\s\S]*X\/1 — اقدام \(مهلت:/)
  assert.doesNotMatch(b.outboxText('mn_published', { code: 'X', title: 't', mine: [] }), /به عهدهٔ شما/)
  assert.match(b.outboxText('mn_due', { code: 'X/1', title: 't', due: '2026-12-20', left: -2 }), /اقدام معوق[\s\S]*۲ روز از مهلت گذشته/)
  assert.match(b.outboxText('mn_due', { code: 'X/1', title: 't', due: '2026-12-20', left: 0 }), /مهلت آن امروز است/)
  assert.match(b.outboxText('mn_returned', { code: 'X', title: 't', note: 'بند ۲' }), /برگشت خورد[\s\S]*توضیح: بند ۲/)
  assert.equal(b.outboxText('mn_unknown', {}), '')
}
console.log('office bot minutes messages: all assertions passed')

// ── the office's morning brief and end-of-day summary
{
  const brief = b.outboxText('day_brief', { role: 'executive', mission: null, awaiting: 2, late_items: 0, due_today: 1, no_brief: 3,
    rows: [{ title: 'جلسهٔ مدیرعامل', starts_at: '2026-12-16T06:30:00Z', ends_at: '2026-12-16T08:00:00Z', status: 'confirmed', location: 'تهران', all_day: false, class: 'ceo_ministry' }] })
  assert.match(brief, /برنامهٔ امروز مجری طرح[\s\S]*۱۰:۰۰–۱۱:۳۰ جلسهٔ مدیرعامل \[مدیرعامل\/وزارتخانه\] — تهران/)
  assert.match(brief, /درخواست‌های منتظر تصمیم شما: ۲[\s\S]*مهلت امروز: ۱/)
  assert.doesNotMatch(brief, /عقب‌افتاده|بدون خلاصه/)       // zero counts and the office-only line stay out
  const mgr = b.outboxText('day_brief', { role: 'manager', rows: [], mission: 'اهواز', awaiting: 0, late_items: 4, due_today: 0, no_brief: 1 })
  assert.match(mgr, /مأموریت: اهواز[\s\S]*امروز جلسه‌ای ثبت نشده[\s\S]*عقب‌افتاده: ۴[\s\S]*بدون خلاصه و مستندات: ۱/)
  const close = b.outboxText('day_close', { open_requests: 3, not_closed: 1, late_items: 0, tomorrow: 2, tomorrow_pending: 1 })
  assert.match(close, /پایان روز[\s\S]*نتیجه‌شان ثبت نشده: ۱[\s\S]*تعیین‌تکلیف‌نشده: ۳[\s\S]*جلسات فردا: ۲ \(۱ مورد هنوز تأیید نشده\)/)
}
console.log('office bot day brief: all assertions passed')

// ── invitation with an honorific
{
  const t = b.outboxText('invite', { name: 'کاوه صالحی', honorific: 'جناب آقای مهندس', title: 'جلسه', starts_at: '2026-12-20T06:30:00Z', ends_at: '2026-12-20T08:00:00Z', location: 'دفتر' })
  assert.match(t, /جناب آقای مهندس کاوه صالحی گرامی/)
  assert.ok(t.length < 1000, 'the invitation fits in a photo caption')
}
console.log('office bot honorific invite: all assertions passed')

// ── «ندا»: the office's buttons are recognised for the router; a linked Farin user gets the «ندا» row under the menu
assert.equal(b.isOfficeCallback('iv:y:123e4567-e89b-12d3-a456-426614174000'), true)
assert.equal(b.isOfficeCallback('req:submit'), true)
assert.equal(b.isOfficeCallback('pf:name'), true)
assert.equal(b.isOfficeCallback('c:123e4567-e89b-12d3-a456-426614174000'), true)
assert.equal(b.isOfficeCallback('cx:R-12'), true)
assert.equal(b.isOfficeCallback('ms:old-button'), false)
assert.equal(b.isOfficeCallback(undefined), false)
b.setNedaUser(false)
// services, own requests and details, the guide
assert.equal(b.menuMarkup().keyboard.length, 4)
assert.equal(b.menuMarkup().keyboard.at(-1)[0].text, b.HELP)
b.setNedaUser(true)
// a Farin user's own work comes first
assert.deepEqual(b.menuMarkup().keyboard[0].map((k) => k.text), [b.NEDA.trip, b.NEDA.work])
assert.equal(b.staffMarkup().keyboard.length, 6)
assert.equal(b.staffMarkup().keyboard[1][0].text, b.TODAY)
assert.equal(b.isHomeMarkup(b.staffMarkup()), true)
b.setNedaUser(false)
assert.equal(b.staffMarkup().keyboard.length, 5)
assert.equal(b.staffMarkup().keyboard[0][0].text, b.TODAY)
assert.equal(b.isHomeMarkup({ inline_keyboard: [] }), false)
// the guide: from the button, its bare word or /help; it explains every button of that person's menu
assert.equal(b.isHelp(b.HELP), true); assert.equal(b.isHelp('راهنما'), true); assert.equal(b.isHelp('/help'), true); assert.equal(b.isHelp('کمک'), false)
t = b.converse('menu', {}, prof, { text: b.HELP })
assert.equal(t.step, 'menu'); assert.match(t.reply, /درخواست ملاقات/); assert.doesNotMatch(t.reply, /مأموریت امروز/)
assert.match(b.helpText(true, true), /مأموریت امروز/); assert.match(b.helpText(true, true), /برنامهٔ امروز/)
// someone still introducing themselves is not interrupted by the guide
assert.equal(b.converse('p_name', {}, {}, { text: b.HELP }).step, 'p_name')
// the details card: an icon per line
assert.match(b.profileText(prof), /👤 نام: .*\n🏢 سازمان: شرکت الف/)
// a Farin user's card comes from Farin (level, posts in projects) and is fixed there, not with the office's questions
const fp = { ...prof, farin: { level: 2, posts: ['رئیس نظارت کارگاهی — خط ۹'], site: 'https://farin.example' } }
t = b.converse('menu', {}, fp, { text: b.MENU.profile })
assert.match(t.reply, /حساب فرین: وصل/); assert.match(t.reply, /سطح ۲/); assert.match(t.reply, /رئیس نظارت کارگاهی — خط ۹/)
assert.equal(t.markup.inline_keyboard[0][0].url, 'https://farin.example')
assert.equal(b.converse('menu', {}, fp, { text: 'pf:name' }).step, 'menu')
// what is asked for, with an icon per part
assert.match(b.summary('meeting', { subject: 'بررسی تأخیر', mode: 'online', time: 'شنبه' }, prof), /📅 درخواست ملاقات\n👤 از طرف: .*\n📌 موضوع: بررسی تأخیر\n💻 نحوهٔ ملاقات: برخط/)
