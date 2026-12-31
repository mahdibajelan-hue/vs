// SMS panel (پنل پیامک) of Farin: one-time codes for the second step of sign-in and signing, a test message, and
// (from the office) short notices. Which panel, the sender line, the monthly cap and which uses are on live in
// public.sec_settings (the admin's «امنیت و پیامک» page); the panel's key is a function secret only:
//   bash /opt/farin-src/deploy/server/function-secret.sh SMS_API_KEY
// Panels: Kavenegar, SMS.ir, Melipayamak, Ghasedak (plain send with the sender line). For SMS.ir, kinds with a
// template id in sec_settings.sms_templates go through «ارسال سریع» (verify) instead.
//
// actions (the caller's own token; the service key is never sent to the browser):
//   status            admin: is a key set, the provider, this month's count against the cap
//   test {phone}      admin: send a test message (by the OTP template with code 123456 when one is set)
//   delivery          admin: fetch SMS.ir delivery reports for recent messages into sms_log.delivery
//   otp {purpose}     a one-time code to the signed-in person's phone (purpose login | sign)
//   verify {purpose, code}   check it; a match marks this sign-in session as verified for that purpose
import { createClient } from 'npm:@supabase/supabase-js@2'
import { dispatch, normPhone, smsirDelivery } from './send.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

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
  const { data: prof } = await db.from('profiles').select('full_name, phone, phone_verified_at, is_admin, account_status').eq('id', uid).maybeSingle()
  if (!prof || (prof.account_status ?? 'active') !== 'active') return json({ error: 'forbidden' }, 403)
  // the same rule as every request to the database: an open session of an active account that passed its second step
  const sessionOk = async () => (await createClient(env.SUPABASE_URL!, env.SUPABASE_ANON_KEY!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } }).rpc('sec_session_ok')).data === true
  const isAdmin = !!prof.is_admin && ['status', 'test', 'delivery'].includes(String(body.action)) && await sessionOk()

  const monthStart = () => { const t = new Date(Date.now() + 3.5 * 3600_000); return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1) - 3.5 * 3600_000).toISOString() }
  const sentThisMonth = async () => (await db.from('sms_log').select('id', { count: 'exact', head: true }).eq('ok', true).gte('at', monthStart())).count ?? 0
  const deliver = async (phone: string, text: string, kind: string, ref: string | null, who: string | null, code?: string) => {
    if (!s.sms_enabled) throw new Error('sms_disabled')
    if (!key) throw new Error('sms_key_missing')
    if (await sentThisMonth() >= s.sms_monthly_cap) throw new Error('sms_cap_reached')
    try {
      const sent = await dispatch(s, key, phone, kind, text, { code })
      await db.from('sms_log').insert({ user_id: who, phone, kind, ref, body: kind === 'otp' ? text.replace(/\d{6}/, '******') : text, provider: s.sms_provider, ok: true, provider_ref: sent.ref, via: sent.via, line: sent.via === 'plain' ? s.sms_sender || null : null })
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
    if (body.action === 'delivery') {
      // ask the panel what happened to recent messages it accepted (SMS.ir only); the answer is kept on the log row
      if (!isAdmin) return json({ error: 'forbidden' }, 403)
      if (!key) return json({ error: 'sms_key_missing' }, 400)
      const { data: rows } = await db.from('sms_log').select('id, provider_ref, delivery').eq('ok', true).eq('provider', 'smsir').not('provider_ref', 'is', null).order('at', { ascending: false }).limit(40)
      let checked = 0
      for (const r of rows ?? []) {
        if (r.delivery === 1) continue
        const st = await smsirDelivery(key, r.provider_ref).catch(() => null)
        if (st == null) continue
        await db.from('sms_log').update({ delivery: st, delivery_checked_at: new Date().toISOString() }).eq('id', r.id)
        checked++
      }
      return json({ ok: true, checked, unsupported: s.sms_provider !== 'smsir' })
    }
    const purpose = body.purpose === 'sign' ? 'sign' : body.purpose === 'login' ? 'login' : null
    if (!purpose) return json({ error: 'bad_purpose' }, 400)
    const use = purpose === 'login' ? 'login_otp' : 'sign_otp'
    if (!s.sms_enabled || !s.sms_uses?.[use] || !(purpose === 'login' ? s.login_methods : s.sign_methods)?.includes('sms')) return json({ error: 'sms_otp_off' }, 400)
    if (purpose === 'sign' && !await sessionOk()) return json({ error: 'forbidden' }, 403)
    // only a number its owner has proven: whoever knows a password could otherwise write his own there and get the code
    const phone = prof.phone_verified_at ? normPhone(prof.phone ?? '') : null
    if (!phone) return json({ error: 'no_phone' }, 400)

    if (body.action === 'otp') {
      const code = code6()
      const { data: n, error: ne } = await db.rpc('sec_otp_new', { p_user: uid, p_purpose: purpose, p_channel: null, p_hash: await sha(`${uid}:${purpose}:${code}`), p_to: phone, p_minutes: 5 })
      if (ne) throw new Error('sms_send_failed')
      if (n?.error) return json(n, 429)
      await deliver(phone, `کد ${purpose === 'login' ? 'ورود' : 'تأیید امضا'} فرین: ${code}\nاین کد تا ۵ دقیقه معتبر است. آن را به کسی ندهید.`, 'otp', purpose, uid, code)
      return json({ ok: true, phone: `${phone.slice(0, 4)}***${phone.slice(-3)}` })
    }
    if (body.action === 'verify') {
      const code = String(body.code ?? '').replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/\D/g, '')
      const { data: row } = await db.from('sec_otp').select('*').eq('user_id', uid).eq('purpose', purpose).is('used_at', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle()
      if (!row || row.phone !== phone) return json({ error: 'expired' }, 400)
      if (row.attempts >= 5) return json({ error: 'too_many_tries' }, 400)
      // the try is counted before the code is compared, and only once per count: guesses sent all together do not get past the five
      const { data: mine } = await db.from('sec_otp').update({ attempts: row.attempts + 1 }).eq('id', row.id).eq('attempts', row.attempts).is('used_at', null).select('id')
      if (!mine?.length) return json({ error: 'too_many_tries' }, 400)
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
