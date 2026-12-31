import assert from 'node:assert/strict'
import { runSmsGreetings, smsGreeting, smsParts } from '../../../supabase/functions/bale-bot/greetSms.ts'
import { runGreetings } from '../../../supabase/functions/bale-bot/greetRun.ts'
const now = new Date('2026-12-31T08:00:00Z'), on = (over = {}) => ({ enabled: true, signature: 'امضا\nسمت', sender_id: 'boss', hijri_shift: 1, channels: ['bale', 'sms'], sms_sender: '10001', sms_signature: 'م. ب', ...over })
assert.equal(smsGreeting('{خطاب} عزیز، زادروزتان خجسته باد! 🎂\nسلامت باشید 🌷.', { full: 'سارا نمونه' }, now, on()), 'سارا نمونه عزیز، زادروزتان خجسته باد!\nسلامت باشید .\n\nم. ب'.replace(' .', ' .'))
assert.ok(smsGreeting('می‌گویم ❤️', { full: 'x' }, now, on()).startsWith('می‌گویم\n'), 'half-spaces stay'); assert.deepEqual([70, 71, 134, 135].map((n) => smsParts('ا'.repeat(n))), [1, 2, 2, 3])
/** a small stand-in for the database: what is asked for, and what was written */
function fake(set, sec = {}, count = 0) {
  const people = ['boss', 'a', 'b', 'c', 'd'].map((id) => ({ user_id: id, full_name: `نام ${id}`, call_name: null, birth_date: id === 'd' ? '1990-06-01' : '1990-12-31', chat_id: 7, excluded: id === 'c' }))
  const T = { neda_greet_settings: set, neda_occasions: [{ key: 'birthday', kind: 'birthday', send_hour: 9, enabled: true, by_sms: true }], neda_occasion_dates: [], neda_greet_texts: [{ id: 't', occasion_key: 'birthday', body: '{خطاب}، مبارک', active: true, sort: 1 }], profiles: people.map((p) => ({ id: p.user_id, phone: p.user_id === 'b' ? '12' : '09120000000' })), sec_settings: { sms_enabled: true, sms_provider: 'smsir', sms_monthly_cap: 100, ...sec } }
  const log = [], sms = []
  const from = (t) => {
    const f = {}, q = { select: (_, o) => (q.head = o?.head, q), eq: (k, v) => (f[k] = v, q), in: () => q, order: () => q, gte: () => q, not: () => q, maybeSingle: async () => (q.row ? { data: q.row } : { data: t === 'neda_greet_log' ? null : T[t] }),
      insert: (r) => { if (t === 'sms_log') sms.push(r); else if (!log.some((x) => x.user_id === r.user_id && x.channel === r.channel)) { log.push(q.row = { ...r, id: log.length + 1 }) } return q }, update: (r) => ({ eq: async (_, id) => { Object.assign(log.find((x) => x.id === id), r) } }),
      then: (ok) => ok(q.head ? { count } : { data: t === 'neda_greet_log' ? log.filter((x) => x.channel === f.channel) : T[t] }) }
    return q
  }
  return { db: { from, rpc: async () => ({ data: people }) }, log, sms }
}
const calls = []; let refuse = false; globalThis.fetch = async (u, o) => { calls.push(JSON.parse(o.body)); return new Response(JSON.stringify(refuse ? { status: 0, message: 'no' } : { status: 1, data: { messageIds: [6] } })) }
let x = fake(on()); assert.deepEqual(await runSmsGreetings(x.db, 'k', { now }), { sent: 1, failed: 0 }, 'not the sender, the left out, a bad number, or another birthday')
assert.deepEqual([calls[0].lineNumber, calls[0].mobiles, x.log[0].ok, x.sms[0].kind], [10001, ['09120000000'], true, 'greeting'], 'from his own line'); assert.equal((await runSmsGreetings(x.db, 'k', { now })).sent, 0, 'once')
const bale = []; assert.equal((await runGreetings(x.db, async (_, t) => bale.push(t), {}, { now })).sent, 2, 'Bale goes on beside it')
for (const [s, sec, n, e] of [[on({ sms_sender: '' }), {}, 0, 'sms_line_missing'], [on(), { sms_enabled: false }, 0, 'sms_disabled'], [on(), {}, 100, 'sms_cap_reached'], [on({ channels: ['bale'] }), {}, 0, undefined], [on({ enabled: false }), {}, 0, undefined]]) { x = fake(s, sec, n); const r = await runSmsGreetings(x.db, 'k', { now }); assert.deepEqual([r.sent, r.error, x.log.length], [0, e, 0]) }
refuse = true; x = fake(on()); assert.deepEqual([await runSmsGreetings(x.db, 'k', { now }), x.log[0].ok, x.sms[0].ok], [{ sent: 0, failed: 1 }, false, false])
console.log('greetings by sms: ok')
