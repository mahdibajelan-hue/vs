import assert from 'node:assert/strict'
import * as n from '../../../../supabase/functions/im-notify/logic.ts'

assert.deepEqual([1, 2, 3, 4].map(n.backoffMinutes), [5, 10, 20, 40])
const env = { IM_EMAIL_WEBHOOK_URL: 'https://gw.example/send', IM_EMAIL_WEBHOOK_TOKEN: 't', IM_SMS_WEBHOOK_URL: 'http://insecure', IM_PUSH_WEBHOOK_URL: '  ' }
assert.deepEqual(n.providerFor(env, 'email'), { url: 'https://gw.example/send', token: 't' })
assert.equal(n.providerFor(env, 'sms'), null) // http:// is refused
assert.equal(n.providerFor(env, 'push'), null)
assert.equal(n.providerFor(env, 'messenger'), null)
// honest states
assert.deepEqual(n.outcomeOf({ configured: false, hasContact: true, ok: false, attempts: 0, channel: 'sms' }), { status: 'skipped', error: 'provider_not_configured:sms' })
assert.deepEqual(n.outcomeOf({ configured: true, hasContact: false, ok: false, attempts: 0, channel: 'sms' }), { status: 'skipped', error: 'no_contact:sms' })
assert.deepEqual(n.outcomeOf({ configured: true, hasContact: true, ok: true, attempts: 2, channel: 'email' }), { status: 'sent' })
assert.deepEqual(n.outcomeOf({ configured: true, hasContact: true, ok: false, error: 'http_500', attempts: 0, channel: 'email' }), { status: 'retry', error: 'http_500', delayMin: 5 })
assert.deepEqual(n.outcomeOf({ configured: true, hasContact: true, ok: false, error: 'http_500', attempts: 2, channel: 'email' }), { status: 'retry', error: 'http_500', delayMin: 20 })
assert.equal(n.outcomeOf({ configured: true, hasContact: true, ok: false, error: 'x', attempts: 4, channel: 'email' }).status, 'failed') // gives up after 5 tries
const d = n.digest(Array.from({ length: 15 }, (_, i) => ({ title: 'T' + i, body: i % 2 ? 'b' : '' })), 3)
assert.ok(d.title.startsWith('15')); assert.ok(d.body.includes('… و 12 مورد دیگر')); assert.equal(d.body.split('\n').length, 4)
console.log('notify logic ok')
// Bale «Issue Tracker»
assert.equal(n.startCode('/start it3fa9b0c1d2e3f4a5'), 'it3fa9b0c1d2e3f4a5')
assert.equal(n.startCode('/start'), null); assert.ok(n.isBareStart('/start'))
assert.equal(n.messengerByBale({ BALE_BOT_TOKEN: ' ' }), false); assert.equal(n.messengerByBale({ BALE_BOT_TOKEN: '1:a' }), true); assert.equal(n.messengerByBale({ IM_BALE_BOT_TOKEN: '1:a' }), false)
const al = (o) => ({ rule: 'overdue', title: 'تأخیر 8 روزه: ISS-7', body: 'تداخل حریم', level: 2, severity: 'high', code: 'ISS-7', ...o })
const [m1] = n.baleMessages([al({ project: 'خط ۴۸ اینچ', responsible: 'علی رضایی', due: '2026-12-02', registered: '2026-11-01', stage: 'in_progress', followUp: 'سارا', extensions: 1 })], { today: '2026-12-10', appUrl: 'https://farin.example/' })
for (const part of ['🏗 پروژه: خط ۴۸ اینچ', '🟠 گذشتن از سررسید — تشدید سطح ۲ · شدت بالا', '📌 ISS-7 · تداخل حریم', '👤 مسئول اقدام ⬅️ علی رضایی', '⬅️ ⏳ ۸ روز گذشته', '(۳۹ روز پیش)', 'مسئله در مرحلهٔ در حال رفع', '۱ بار تمدید', '👥 پیگیری: سارا', '✅ اقدام لازم: پیشرفت', 'https://farin.example/', 'یک هشدار']) assert.ok(m1.includes(part), part)
// two projects → two project headers; a task alert names the task, its executor and its own due date
const two = n.baleMessages([al({ project: 'A' }), al({ project: 'B', task: { title: 'نصب شیر', status: 'blocked', progress: 40, due: '2026-12-12' }, responsible: 'رضا' }), al({ project: 'A', code: 'ISS-8' })], { today: '2026-12-10' })
assert.equal(two.length, 1); assert.ok(two[0].includes('🏗 پروژه: A (۲ مورد)') && two[0].includes('🏗 پروژه: B') && two[0].includes('🔧 اقدام: نصب شیر') && two[0].includes('۲ روز مانده') && two[0].includes('اقدام مسدود · ') && two[0].includes('پیشرفت ۴۰٪'))
// a long round is split under Bale's limit
const big = n.baleMessages(Array.from({ length: 30 }, (_, i) => al({ project: 'P' + (i % 3), body: 'x'.repeat(200) })), { today: '2026-12-10' })
assert.ok(big.length > 1 && big.every((x) => x.length <= 4096) && big.at(-1).includes('🧭 راهنما'))
assert.equal(n.tehranToday(Date.parse('2026-12-09T21:00:00Z')), '2026-12-10')
const [rem] = n.baleMessages([{ rule: 'manual_reminder', title: 'یادآوری از مهدی باجلان: ISS-9', body: '', level: 1, severity: 'medium', code: 'ISS-9', project: 'P', note: 'تا فردا' }], { today: '2026-12-10' })
assert.ok(rem.includes('یادآوری از مهدی باجلان') && rem.includes('💬 یادداشت: تا فردا') && rem.includes('فرستندهٔ یادآوری'))
console.log('bale notify ok')
