// Account verification and password recovery of Farin («فراموشی رمز عبور»).
// A one-time code goes by Bale (the Farin bot, chat linked once in ms_bale_links), by SMS (the panel of «امنیت و پیامک»)
// or by email (SMTP); the channel it went by is what it proves: Bale → bale_verified_at, SMS → phone_verified_at,
// email → email_verified_at. A forgotten password is reset only through a channel already proven (email: the sign-in
// address itself). Which channels are on lives in public.sec_settings; the secrets are function secrets only:
//   bash /opt/farin-src/deploy/server/function-secret.sh BALE_BOT_TOKEN        (already set for the missions bot)
//   bash /opt/farin-src/deploy/server/function-secret.sh SMS_API_KEY
//   bash /opt/farin-src/deploy/server/function-secret.sh SMTP_HOST   (and SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM)
//
// actions
//   signed in (the person's own token):
//     status                     which channels can deliver now
//     send   {channel}           a code to prove one's own Bale / phone / email
//     check  {channel, code}     a match marks that channel proven
//   without signing in (the forgotten-password page; answers never say whether an account exists):
//     reset_send   {id, channel, nationalId, birthDate}   id = the sign-in email or the mobile number; the national id
//                                                         and birth date (yyyy-mm-dd) must be the account's own
//     reset_verify {id, code, password, nationalId, birthDate}   sets the new password
import { createClient } from 'npm:@supabase/supabase-js@2'
import nodemailer from 'npm:nodemailer@6.9.16'
import { dispatch, normPhone } from '../sms/send.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, '0')).join('')
const code6 = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')
const digits = (s: unknown) => String(s ?? '').replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
type Channel = 'bale' | 'sms' | 'email'
const CHANNELS: Channel[] = ['bale', 'sms', 'email']
const FIELD: Record<Channel, string> = { bale: 'bale_verified_at', sms: 'phone_verified_at', email: 'email_verified_at' }
const mask = (ch: Channel, t: string) => (ch === 'email' ? t.replace(/^(.{2}).*(@.*)$/, '$1***$2') : ch === 'sms' ? `${t.slice(0, 4)}***${t.slice(-3)}` : 'بله')

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const env = Deno.env.toObject()
  const db = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const { data: s } = await db.from('sec_settings').select('*').eq('id', 1).single()
  if (!s) return json({ error: 'settings_missing' }, 500)
  const bot = env.BALE_BOT_TOKEN ?? '', smsKey = env.SMS_API_KEY ?? ''
  const smtp = env.SMTP_HOST && env.SMTP_FROM ? { host: env.SMTP_HOST, port: Number(env.SMTP_PORT || 465), user: env.SMTP_USER ?? '', pass: env.SMTP_PASS ?? '', from: env.SMTP_FROM } : null
  const on: Record<Channel, boolean> = {
    bale: !!s.otp_bale && !!bot,
    sms: !!s.sms_enabled && !!s.sms_uses?.account_otp && !!smsKey,
    email: !!s.otp_email && !!smtp,
  }

  // ── delivery
  const viaBale = async (chatId: number, text: string) => {
    const r = await fetch(`https://tapi.bale.ai/bot${bot}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chatId, text }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.ok === false) throw new Error('bale_send_failed')
  }
  const viaSms = async (phone: string, text: string, code: string, who: string) => {
    const t = new Date(Date.now() + 3.5 * 3600_000), monthStart = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1) - 3.5 * 3600_000).toISOString()
    const used = (await db.from('sms_log').select('id', { count: 'exact', head: true }).eq('ok', true).gte('at', monthStart)).count ?? 0
    if (used >= s.sms_monthly_cap) throw new Error('sms_cap_reached')
    try {
      const sent = await dispatch(s, smsKey, phone, 'otp', text, { code })
      await db.from('sms_log').insert({ user_id: who, phone, kind: 'otp', ref: 'account', body: text.replace(/\d{6}/, '******'), provider: s.sms_provider, ok: true, provider_ref: sent.ref, via: sent.via })
    } catch (e) {
      await db.from('sms_log').insert({ user_id: who, phone, kind: 'otp', ref: 'account', body: '(کد یک‌بارمصرف)', provider: s.sms_provider, ok: false, error: String(e instanceof Error ? e.message : e).slice(0, 300) })
      throw new Error('sms_send_failed')
    }
  }
  const viaEmail = async (to: string, subject: string, text: string) => {
    const t = nodemailer.createTransport({ host: smtp!.host, port: smtp!.port, secure: smtp!.port === 465, auth: smtp!.user ? { user: smtp!.user, pass: smtp!.pass } : undefined })
    await t.sendMail({ from: smtp!.from, to, subject, text, html: `<div dir="rtl" style="font-family:Tahoma,sans-serif;font-size:15px;line-height:2">${text.replace(/\n/g, '<br>')}</div>` })
  }

  /** where a channel reaches a user (null: not reachable that way) */
  const targetOf = async (uid: string, ch: Channel, forReset: boolean): Promise<{ to: string; chat?: number } | null> => {
    const { data: p } = await db.from('profiles').select('email, phone, phone_verified_at, bale_verified_at').eq('id', uid).maybeSingle()
    if (!p) return null
    if (ch === 'email') return p.email ? { to: String(p.email) } : null
    if (ch === 'sms') { const ph = normPhone(p.phone ?? ''); return ph && (!forReset || p.phone_verified_at) ? { to: ph } : null }
    const { data: l } = await db.from('ms_bale_links').select('chat_id').eq('user_id', uid).maybeSingle()
    return l && (!forReset || p.bale_verified_at) ? { to: String(l.chat_id), chat: Number(l.chat_id) } : null
  }
  /** one code: at most one a minute and five an hour per person */
  const issue = async (uid: string, purpose: 'verify' | 'reset', ch: Channel, t: { to: string; chat?: number }) => {
    const code = code6()
    const { data: n, error: ne } = await db.rpc('sec_otp_new', { p_user: uid, p_purpose: purpose, p_channel: ch, p_hash: await sha(`${uid}:${purpose}:${ch}:${code}`), p_to: t.to, p_minutes: 10 })
    if (ne) throw new Error('send_failed')
    if (n?.error) return n as { error: string }
    const what = purpose === 'reset' ? 'بازیابی رمز عبور' : 'تأیید'
    const text = `کد ${what} سامانهٔ فرین: ${code}\nاین کد تا ۱۰ دقیقه معتبر است. آن را به هیچ‌کس ندهید.${purpose === 'reset' ? '\nاگر شما درخواست نداده‌اید، این پیام را نادیده بگیرید.' : ''}`
    if (ch === 'bale') await viaBale(t.chat!, text)
    else if (ch === 'sms') await viaSms(t.to, text, code, uid)
    else await viaEmail(t.to, `کد ${what} فرین`, text)
    return { ok: true, to: mask(ch, t.to) }
  }
  const check = async (uid: string, purpose: 'verify' | 'reset', ch: Channel, raw: unknown) => {
    const code = digits(raw).replace(/\D/g, '')
    const { data: row } = await db.from('sec_otp').select('*').eq('user_id', uid).eq('purpose', purpose).eq('channel', ch).is('used_at', null)
      .gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle()
    // the code proves the address it was sent to, not one written in the meantime
    if (!row || row.phone !== (await targetOf(uid, ch, purpose === 'reset'))?.to) return 'expired'
    if (row.attempts >= 5) return 'too_many_tries'
    // the try is counted before the code is compared, and only once per count: guesses sent all together do not get past the five
    const { data: mine } = await db.from('sec_otp').update({ attempts: row.attempts + 1 }).eq('id', row.id).eq('attempts', row.attempts).is('used_at', null).select('id')
    if (!mine?.length) return 'too_many_tries'
    if (row.code_hash !== await sha(`${uid}:${purpose}:${ch}:${code}`)) return 'wrong_code'
    await db.from('sec_otp').update({ used_at: new Date().toISOString() }).eq('id', row.id)
    return null
  }
  const channel = (CHANNELS as string[]).includes(String(body.channel)) ? body.channel as Channel : null

  try {
    // ── forgotten password (no session)
    if (body.action === 'reset_send' || body.action === 'reset_verify') {
      const ip = (req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? 'unknown').split(',')[0].trim()
      const { data: room } = await db.rpc('sec_hit', { p_key: `ip:${ip}`, p_max: 30 })
      if (room !== true) return json({ error: 'too_many' }, 429)
      const id = digits(body.id).trim().toLowerCase()
      if (!channel || !on[channel]) return json({ error: 'channel_off' }, 400)
      // the accounts this email or mobile number belongs to. A number can sit on more than one account (an old or test
      // one): those whose chosen channel is proven are kept (at most three), each gets its own code.
      let uids: string[] = []
      if (/^[^\s@,()"]+@[^\s@,()"]+$/.test(id)) {
        const { data: p } = await db.from('profiles').select('id, account_status, deleted_at').ilike('email', id.replace(/[\\%_]/g, '\\$&')).limit(1).maybeSingle()
        if (p && (p.account_status ?? 'active') === 'active' && !p.deleted_at) uids = [p.id as string]
      } else if (normPhone(id)) {
        const { data: rows, error: le } = await db.rpc('sec_users_by_phone', { p_phone: id })
        if (le) console.error('account reset lookup', le.message)
        const all = (rows ?? []) as { user_id: string; bale: boolean; sms: boolean }[]
        uids = all.filter((r) => channel === 'email' || (channel === 'bale' ? r.bale : r.sms)).map((r) => r.user_id).slice(0, 3)
        console.log(`account reset by phone: ${all.length} account(s), ${uids.length} with ${channel} proven`)
      }
      // the national id and birth date given must be this account's own (sec_identity), unless the admin turned it off
      if (s?.reset_identity !== false) {
        const nid = digits(body.nationalId).replace(/\D/g, '')
        const birth = /^\d{4}-\d{2}-\d{2}$/.test(String(body.birthDate ?? '')) ? String(body.birthDate) : ''
        if (nid.length !== 10 || !birth) return json({ error: 'identity_required' }, 400)
        const kept: string[] = []
        for (const u of uids) {
          const { data: ok } = await db.rpc('sec_identity_matches', { p_user: u, p_national: nid, p_birth: birth })
          if (ok) kept.push(u)
        }
        if (kept.length !== uids.length) console.log(`account reset: ${uids.length - kept.length} of ${uids.length} account(s) refused, national id or birth date not theirs`)
        uids = kept
      }
      if (body.action === 'reset_send') {
        // the same answer whether or not there is such an account, the identity is right, or the channel is proven for it
        for (const uid of uids) {
          const t = await targetOf(uid, channel, true)
          if (!t) continue
          const r = await issue(uid, 'reset', channel, t).catch((e) => ({ error: String(e instanceof Error ? e.message : e) }))
          if ('error' in r) console.log('account reset', r.error)
        }
        return json({ ok: true })
      }
      const pw = String(body.password ?? '')
      if (pw.length < 8) return json({ error: 'weak_password' }, 400)
      let uid: string | null = null
      for (const u of uids) if (!await check(u, 'reset', channel, body.code)) { uid = u; break }
      if (!uid) return json({ error: 'wrong_code' }, 400) // one answer for every reason: it must not tell whether the account or the identity is right
      const { error } = await db.auth.admin.updateUserById(uid, { password: pw, user_metadata: { must_change_password: false } })
      if (error) return json({ error: 'reset_failed' }, 500)
      // whoever was in with the old password is out
      const { error: se } = await db.rpc('sec_end_sessions', { p_user: uid }); if (se) console.error('account reset sessions', se.message)
      // the code reached him by this channel: it is proven too
      await db.from('profiles').update({ [FIELD[channel]]: new Date().toISOString() }).eq('id', uid)
      return json({ ok: true })
    }

    // ── the signed-in person
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '')
    const { data: u } = jwt ? await db.auth.getUser(jwt) : { data: null }
    if (!u?.user) return json({ error: 'unauthorized' }, 401)
    const uid = u.user.id
    if (body.action === 'status') return json({ channels: on, botName: bot ? await botName() : '' })
    // the same rule as every request to the database: an open session of an active account that passed its second step
    const { data: open } = await createClient(env.SUPABASE_URL!, env.SUPABASE_ANON_KEY!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } }).rpc('sec_session_ok')
    if (open !== true) return json({ error: 'unauthorized' }, 403)
    if (!channel) return json({ error: 'bad_channel' }, 400)
    if (!on[channel]) return json({ error: 'channel_off' }, 400)
    if (body.action === 'send') {
      const t = await targetOf(uid, channel, false)
      if (!t) return json({ error: channel === 'bale' ? 'not_linked' : channel === 'sms' ? 'no_phone' : 'no_email' }, 400)
      const r = await issue(uid, 'verify', channel, t)
      return json(r, 'error' in r ? 429 : 200)
    }
    if (body.action === 'check') {
      const bad = await check(uid, 'verify', channel, body.code)
      if (bad) return json({ error: bad }, 400)
      await db.from('profiles').update({ [FIELD[channel]]: new Date().toISOString() }).eq('id', uid)
      return json({ ok: true })
    }
    return json({ error: 'unknown_action' }, 400)
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e)
    console.error('account', m)
    return json({ error: /^(sms_|bale_)/.test(m) ? m : 'send_failed' }, 502)
  }

  async function botName(): Promise<string> {
    const r = await fetch(`https://tapi.bale.ai/bot${bot}/getMe`).catch(() => null)
    const j = await r?.json().catch(() => null)
    return String(j?.result?.username ?? '')
  }
})
