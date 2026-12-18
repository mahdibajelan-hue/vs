// SMS panel (پنل پیامک) of Farin: one-time codes for the second step of sign-in and signing, a test message, and
// (from the office) short notices. Which panel, the sender line, the monthly cap and which uses are on live in
// public.sec_settings (the admin's «امنیت و پیامک» page); the panel's key is a function secret only:
//   bash /opt/farin-src/deploy/server/function-secret.sh SMS_API_KEY
// Panels: Kavenegar, SMS.ir, Melipayamak, Ghasedak (plain send with the sender line).
//
// actions (the caller's own token; the service key is never sent to the browser):
//   status            admin: is a key set, the provider, this month's count against the cap
//   test {phone}      admin: send a test message
//   otp {purpose}     a one-time code to the signed-in person's phone (purpose login | sign)
//   verify {purpose, code}   check it; a match marks this sign-in session as verified for that purpose
import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

/** 09xxxxxxxxx from +98…, 98…, 9…, with Persian or Arabic digits */
export function normPhone(raw: string): string | null {
  const d = String(raw ?? '').replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/\D/g, '')
  const m = d.match(/^(?:0098|98|0)?(9\d{9})$/)
  return m ? `0${m[1]}` : null
}

type Provider = 'kavenegar' | 'smsir' | 'melipayamak' | 'ghasedak'

/** one plain message through the chosen panel; throws with the panel's own words when it refuses */
export async function sendSms(provider: Provider, key: string, sender: string, phone: string, text: string): Promise<void> {
  let res: Response
  if (provider === 'kavenegar') {
    const q = new URLSearchParams({ receptor: phone, message: text, ...(sender ? { sender } : {}) })
    res = await fetch(`https://api.kavenegar.com/v1/${encodeURIComponent(key)}/sms/send.json`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: q })
    const b = await res.json().catch(() => ({}))
    if (!res.ok || b?.return?.status !== 200) throw new Error(`kavenegar ${b?.return?.status ?? res.status}: ${b?.return?.message ?? ''}`)
    return
  }
  if (provider === 'smsir') {
    res = await fetch('https://api.sms.ir/v1/send/bulk', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'x-api-key': key }, body: JSON.stringify({ lineNumber: Number(sender) || sender, messageText: text, mobiles: [phone] }) })
    const b = await res.json().catch(() => ({}))
    if (!res.ok || b?.status !== 1) throw new Error(`sms.ir ${b?.status ?? res.status}: ${b?.message ?? ''}`)
    return
  }
  if (provider === 'melipayamak') {
    res = await fetch(`https://console.melipayamak.com/api/send/simple/${encodeURIComponent(key)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: sender, to: phone, text }) })
    const b = await res.json().catch(() => ({}))
    if (!res.ok || !b?.recId) throw new Error(`melipayamak ${res.status}: ${b?.status ?? ''}`)
    return
  }
  // ghasedak
  res = await fetch('https://api.ghasedak.me/v2/sms/send/simple', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', apikey: key }, body: new URLSearchParams({ message: text, receptor: phone, ...(sender ? { linenumber: sender } : {}) }) })
  const b = await res.json().catch(() => ({}))
  if (!res.ok || b?.result?.code !== 200) throw new Error(`ghasedak ${b?.result?.code ?? res.status}: ${b?.result?.message ?? ''}`)
}

const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, '0')).join('')
const claims = (jwt: string): Record<string, unknown> => { try { return JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) } catch { return {} } }
const code6 = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const env = Deno.env.toObject()
  const db = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '')
  if (!jwt) return json({ error: 'unauthorized' }, 401)
  const { data: u } = await db.auth.getUser(jwt)
  if (!u?.user) return json({ error: 'unauthorized' }, 401)
  const uid = u.user.id
  const { data: s } = await db.from('sec_settings').select('*').eq('id', 1).single()
  if (!s) return json({ error: 'settings_missing' }, 500)
  const key = env.SMS_API_KEY ?? ''
  const { data: prof } = await db.from('profiles').select('full_name, phone, is_admin').eq('id', uid).maybeSingle()
  const isAdmin = !!prof?.is_admin

  const monthStart = () => { const t = new Date(Date.now() + 3.5 * 3600_000); return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1) - 3.5 * 3600_000).toISOString() }
  const sentThisMonth = async () => (await db.from('sms_log').select('id', { count: 'exact', head: true }).eq('ok', true).gte('at', monthStart())).count ?? 0
  const deliver = async (phone: string, text: string, kind: string, ref: string | null, who: string | null) => {
    if (!s.sms_enabled) throw new Error('sms_disabled')
    if (!key) throw new Error('sms_key_missing')
    if (await sentThisMonth() >= s.sms_monthly_cap) throw new Error('sms_cap_reached')
    try {
      await sendSms(s.sms_provider as Provider, key, s.sms_sender ?? '', phone, text)
      await db.from('sms_log').insert({ user_id: who, phone, kind, ref, body: kind === 'otp' ? text.replace(/\d{6}/, '******') : text, provider: s.sms_provider, ok: true })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      await db.from('sms_log').insert({ user_id: who, phone, kind, ref, body: kind === 'otp' ? '(کد یک‌بارمصرف)' : text, provider: s.sms_provider, ok: false, error: msg.slice(0, 300) })
      throw new Error('sms_send_failed')
    }
  }

  try {
    if (body.action === 'status') {
      if (!isAdmin) return json({ error: 'forbidden' }, 403)
      return json({ keySet: !!key, provider: s.sms_provider, sender: s.sms_sender, enabled: s.sms_enabled, sent: await sentThisMonth(), cap: s.sms_monthly_cap })
    }
    if (body.action === 'test') {
      if (!isAdmin) return json({ error: 'forbidden' }, 403)
      const phone = normPhone(String(body.phone ?? ''))
      if (!phone) return json({ error: 'bad_phone' }, 400)
      await deliver(phone, 'پیام آزمایشی سامانهٔ فرین: اتصال پنل پیامک درست کار می‌کند.', 'test', null, uid)
      return json({ ok: true })
    }
    const purpose = body.purpose === 'sign' ? 'sign' : body.purpose === 'login' ? 'login' : null
    if (!purpose) return json({ error: 'bad_purpose' }, 400)
    const use = purpose === 'login' ? 'login_otp' : 'sign_otp'
    if (!s.sms_enabled || !s.sms_uses?.[use]) return json({ error: 'sms_otp_off' }, 400)

    if (body.action === 'otp') {
      const phone = normPhone(prof?.phone ?? '')
      if (!phone) return json({ error: 'no_phone' }, 400)
      const { data: last } = await db.from('sec_otp').select('created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(5)
      if (last?.[0] && Date.now() - Date.parse(last[0].created_at) < 60_000) return json({ error: 'wait', retryIn: 60 - Math.floor((Date.now() - Date.parse(last[0].created_at)) / 1000) }, 429)
      if ((last ?? []).filter((r) => Date.now() - Date.parse(r.created_at) < 3600_000).length >= 5) return json({ error: 'too_many' }, 429)
      const code = code6()
      await db.from('sec_otp').insert({ user_id: uid, purpose, code_hash: await sha(`${uid}:${purpose}:${code}`), phone, expires_at: new Date(Date.now() + 5 * 60_000).toISOString() })
      await deliver(phone, `کد ${purpose === 'login' ? 'ورود' : 'تأیید امضا'} فرین: ${code}\nاین کد تا ۵ دقیقه معتبر است. آن را به کسی ندهید.`, 'otp', purpose, uid)
      return json({ ok: true, phone: `${phone.slice(0, 4)}***${phone.slice(-3)}` })
    }
    if (body.action === 'verify') {
      const code = String(body.code ?? '').replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/\D/g, '')
      const { data: row } = await db.from('sec_otp').select('*').eq('user_id', uid).eq('purpose', purpose).is('used_at', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle()
      if (!row) return json({ error: 'expired' }, 400)
      if (row.attempts >= 5) return json({ error: 'too_many_tries' }, 400)
      await db.from('sec_otp').update({ attempts: row.attempts + 1 }).eq('id', row.id)
      if (row.code_hash !== await sha(`${uid}:${purpose}:${code}`)) return json({ error: 'wrong_code', left: 4 - row.attempts }, 400)
      await db.from('sec_otp').update({ used_at: new Date().toISOString() }).eq('id', row.id)
      const sid = String(claims(jwt).session_id ?? '')
      await db.from('sec_verified').upsert({ user_id: uid, session_id: sid, purpose, method: 'sms', verified_at: new Date().toISOString() }, { onConflict: 'user_id,session_id,purpose' })
      return json({ ok: true })
    }
    return json({ error: 'unknown_action' }, 400)
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 502)
  }
})
