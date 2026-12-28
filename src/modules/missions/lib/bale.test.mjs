import assert from 'node:assert/strict'
import test from 'node:test'
import { chatName, faDate, isBareStart, issueMessage, stageMessage, startCode, TICKET_GREETING, ticketFileKind } from '../../../../supabase/functions/bale-bot/logic.ts'

// the link code after /start (case-folded); anything else is not a link
assert.equal(startCode('/start ab12cd34ef'), 'ab12cd34ef')
assert.equal(startCode('/start@igdc_mission_bot AB12CD34EF'), 'ab12cd34ef')
assert.equal(startCode('/start'), null)
assert.equal(startCode('/start ab'), null, 'too short')
assert.equal(startCode('hello /start ab12cd34ef'), null)
assert.equal(startCode(undefined), null)
assert.ok(isBareStart('/start')); assert.ok(!isBareStart('/start x12345'))
assert.equal(chatName({ first_name: 'مهدی', last_name: 'باجلان' }), 'مهدی باجلان')
assert.equal(chatName({ username: 'mb' }), '@mb')
assert.ok(faDate('2026-12-10').includes('آذر'))

const msg = issueMessage('MIS-01032', 'خط لوله', [
  { direction: 'out', origin: 'تهران', destination: 'اهواز', transport: 'air', person: 'حامد میرزاوند', carrier: 'ماهان', ticketNo: 'W5 1072', seat: '14C', date: '2026-12-10', time: '07:40', arrive: '08:55' },
  { direction: 'back', origin: 'اهواز', destination: 'تهران', transport: 'company_car', person: '', carrier: '', ticketNo: '', seat: '', date: '2026-12-12', time: '16:00', arrive: null, vehicle: { supplier: 'نقلیه', plate: '۱۲ب۳۴۵', driver: 'کریمی' } },
])
assert.ok(msg.startsWith('✈️ بلیت / خودروی مأموریت MIS-01032 تهیه شد'))
assert.ok(msg.includes('رفت: تهران ← اهواز · پرواز — حامد میرزاوند'))
assert.ok(msg.includes('ساعت ۰۷:۴۰ (رسیدن ۰۸:۵۵)'))
assert.ok(msg.includes('ماهان · شماره W5 1072 · صندلی 14C'))
assert.ok(msg.includes('برگشت: اهواز ← تهران · سواری شرکتی'))
assert.ok(msg.includes('پلاک ۱۲ب۳۴۵ · راننده: کریمی'))
// the greeting, and how a scanned ticket file is sent
assert.ok(TICKET_GREETING.startsWith('همکار گرامی، سلام\n🎫 بلیت مأموریت اداری شما صادر و ارسال شد.'))
assert.ok(TICKET_GREETING.endsWith('سفری ایمن، سلامت و خاطره‌انگیز آرزو داریم.'))
assert.deepEqual(ticketFileKind('m1/abc.PDF'), { method: 'sendDocument', field: 'document', type: 'application/pdf', name: 'ticket.pdf' })
assert.deepEqual(ticketFileKind('m1/abc.jpg'), { method: 'sendPhoto', field: 'photo', type: 'image/jpeg', name: 'ticket.jpg' })
assert.equal(ticketFileKind('m1/abc.png').type, 'image/png')

console.log('missions bale bot: all assertions passed')

// ---- the visit plan in Bale (reminders with a link)
{
  const { tehranNow, morningMessage, nightMessage, planLink, remindOnlyReply } = await import('../../../../supabase/functions/bale-bot/logic.ts')
  // 04:00 UTC is 07:30 in Tehran; 21:00 UTC is 00:30 of the next day
  assert.deepEqual(tehranNow(new Date('2026-12-11T04:00:00Z')), { day: '2026-12-11', minute: 450 })
  assert.equal(tehranNow(new Date('2026-12-11T21:00:00Z')).day, '2026-12-12')
  const link = planLink('https://farin.example.ir/missions/mission/plan?r=', 'abc')
  assert.equal(link, 'https://farin.example.ir/missions/mission/plan?r=abc')
  assert.equal(planLink('javascript:alert(1)?r=', 'x'), '', 'only an http(s) app address')
  assert.equal(planLink('', 'x'), '')
  const items = [
    { id: '1', day: '2026-12-11', startTime: '08:30', minutes: 30, title: 'جلسهٔ شروع', status: 'done', checklist: [{ text: 'برنامه هماهنگ شد' }] },
    { id: '2', day: '2026-12-11', startTime: '09:00', minutes: 120, title: 'جبهه‌های کاری', status: 'planned', checklist: [] },
    { id: '3', day: '2026-12-11', startTime: '14:00', minutes: 45, title: 'جمع‌بندی', status: 'skipped', checklist: [] },
  ]
  const mm = morningMessage('MIS-01041', 'خط لوله', 1, 2, '2026-12-11', items, link)
  assert.ok(mm.includes('۱) ۰۸:۳۰–۰۹:۰۰  جلسهٔ شروع')); assert.ok(mm.includes('▫️ برنامه هماهنگ شد')); assert.ok(mm.includes('روز ۱ از ۲'))
  assert.ok(!mm.includes('جمع‌بندی'), 'a dropped station is not in the brief')
  assert.ok(mm.endsWith(link))
  const nm = nightMessage('MIS-01041', '2026-12-11', items, link)
  assert.ok(nm.includes('۱ ایستگاه هنوز گزارش ندارد')); assert.ok(nm.includes('• ۰۹:۰۰  جبهه‌های کاری')); assert.ok(!nm.includes('جلسهٔ شروع'))
  assert.equal(nightMessage('MIS-01041', '2026-12-11', items.map((x) => ({ ...x, status: 'done' })), link), null, 'nothing left: no night message')
  assert.ok(remindOnlyReply('').includes('برنامهٔ بازدید'))
  console.log('bale visit plan ok')
}

// linking without «/start»: the app's code on its own, and the person's own shared number
{
  const { bareCode, ownContact, linkKeyboard } = await import('../../../../supabase/functions/bale-bot/logic.ts')
  assert.equal(bareCode('94b3bb135a'), '94b3bb135a')
  assert.equal(bareCode(' 94B3BB135A '), '94b3bb135a')
  assert.equal(bareCode('09122189488'), null, 'a phone number is not a code')
  assert.equal(bareCode('سلام'), null)
  assert.equal(bareCode('abcdefghij'), null, 'letters only: an ordinary word')
  assert.equal(ownContact({ from: { id: 7 }, contact: { user_id: 7, phone_number: '+989122189488' } }), '+989122189488')
  assert.equal(ownContact({ from: { id: 7 }, contact: { user_id: 8, phone_number: '+989122189488' } }), null, 'a forwarded card of someone else')
  assert.equal(ownContact({ from: { id: 7 }, contact: { phone_number: '+989122189488' } }), null, 'no owner: not trusted')
  assert.equal(linkKeyboard().keyboard[0][0].request_contact, true)
}

test('a later form tells its own next step, not the mission’s', () => {
  const base = { code: 'MS-1', project: '', actor: '', comment: '', status: 'debrief', claimStage: null, requester: 'الف', link: '' }
  const q = (p) => ({ kind: 'book', status: 'awaiting_signatures', later: true, service: true, signed: ['requester'], ...p })
  assert.match(stageMessage({ ...base, event: 'request_return', request: q({}) }), /مرحلهٔ بعد: تأیید بلیت برگشت توسط مجری طرح/)
  assert.match(stageMessage({ ...base, event: 'approve_cancel', request: q({ kind: 'cancel', signed: ['requester', 'manager'] }) }), /امضا و ارسال فرم لغو بلیت به پشتیبانی توسط امور اداری/)
  assert.match(stageMessage({ ...base, event: 'send_ticket_request', request: q({ kind: 'cancel', status: 'sent' }) }), /ابطال بلیت/)
  // the mission's own ticket form, and a finished one: the mission's next step
  assert.match(stageMessage({ ...base, event: 'issue_ticket', request: q({ status: 'issued' }) }), /تکمیل گزارش بازدید/)
  assert.match(stageMessage({ ...base, status: 'ticketing', event: 'send_ticket_request', request: q({ later: false, status: 'sent' }) }), /صدور بلیت/)
})
