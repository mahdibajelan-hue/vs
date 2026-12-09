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
