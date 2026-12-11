import assert from 'node:assert/strict'
import { chatName, faDate, isBareStart, issueMessage, startCode, TICKET_GREETING, ticketFileKind } from '../../../../supabase/functions/bale-bot/logic.ts'

// the link code after /start (case-folded); anything else is not a link
assert.equal(startCode('/start ab12cd34ef'), 'ab12cd34ef')
assert.equal(startCode('/start@igedc_mission_bot AB12CD34EF'), 'ab12cd34ef')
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

// ---- the visit plan in Bale
{
  const { tehranNow, morningMessage, nightMessage, resultKeyboard, pickKeyboard, parseCallback, likelyStation, byShort, incomingOf } = await import('../../../../supabase/functions/bale-bot/logic.ts')
  // 04:00 UTC is 07:30 in Tehran; 21:00 UTC is 00:30 of the next day
  assert.deepEqual(tehranNow(new Date('2026-12-11T04:00:00Z')), { day: '2026-12-11', minute: 450 })
  assert.equal(tehranNow(new Date('2026-12-11T21:00:00Z')).day, '2026-12-12')
  const items = [
    { id: '11111111-aaaa-bbbb-cccc-000000000001', day: '2026-12-11', startTime: '08:30', minutes: 30, title: 'جلسهٔ شروع', status: 'done', checklist: [{ text: 'برنامه هماهنگ شد' }] },
    { id: '22222222-aaaa-bbbb-cccc-000000000002', day: '2026-12-11', startTime: '09:00', minutes: 120, title: 'جبهه‌های کاری', status: 'planned', checklist: [] },
    { id: '33333333-aaaa-bbbb-cccc-000000000003', day: '2026-12-11', startTime: '14:00', minutes: 45, title: 'جمع‌بندی', status: 'skipped', checklist: [] },
  ]
  const mm = morningMessage('MIS-01041', 'خط لوله', 1, 2, '2026-12-11', items)
  assert.ok(mm.includes('۱) ۰۸:۳۰–۰۹:۰۰ جلسهٔ شروع')); assert.ok(mm.includes('▫️ برنامه هماهنگ شد')); assert.ok(mm.includes('روز ۱ از ۲'))
  const nm = nightMessage('MIS-01041', '2026-12-11', items)
  assert.ok(nm.includes('۱ از ۲ ایستگاه انجام شد')); assert.ok(nm.includes('✅ ۱) جلسهٔ شروع')); assert.ok(nm.includes('نتیجهٔ ۱ ایستگاه'))
  const kb = resultKeyboard(items)
  assert.equal(kb.inline_keyboard.length, 1); assert.equal(kb.inline_keyboard[0][0].callback_data, 's:22222222:d')
  assert.equal(likelyStation(items, 600), items[1].id, 'on now')
  assert.equal(likelyStation(items, 13 * 60), items[1].id, 'just ended')
  const pk = pickKeyboard(42, items, items[1].id)
  assert.equal(pk.inline_keyboard[0][0].callback_data, 'a:42:22222222'); assert.ok(pk.inline_keyboard[0][0].text.startsWith('📍'))
  assert.equal(pk.inline_keyboard.length, 3, 'skipped left out, plus «later»')
  assert.equal(pk.inline_keyboard[2][0].callback_data, 'a:42:-')
  for (const row of [...kb.inline_keyboard, ...pk.inline_keyboard]) for (const b of row) assert.ok(new TextEncoder().encode(b.callback_data).length <= 64)
  assert.deepEqual(parseCallback('s:22222222:p'), { t: 's', item: '22222222', result: 'partial' })
  assert.deepEqual(parseCallback('a:42:-'), { t: 'a', inbox: 42, item: null })
  assert.equal(parseCallback('x'), null)
  assert.equal(byShort(items, '33333333').title, 'جمع‌بندی')
  assert.equal(incomingOf({ text: 'سلام' }).kind, 'text')
  assert.equal(incomingOf({ text: '/start' }), null)
  assert.equal(incomingOf({ photo: [{ file_id: 'a', file_size: 1 }, { file_id: 'b', file_size: 9 }], caption: 'ترانشه' }).fileId, 'b')
  assert.equal(incomingOf({ voice: { file_id: 'v' } }).ext, 'ogg')
  assert.deepEqual(incomingOf({ location: { latitude: 31.3, longitude: 48.6 } }), { kind: 'location', body: '', lat: 31.3, lng: 48.6 })
  console.log('bale visit plan ok')
}
