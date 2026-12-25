// A letter sent to somebody who has no account here (supabase/correspondence/016_outside.sql).
//   the sender, signed in:   status · send {id, by: ['email','sms'], site}: hands the link to the channels
//   the recipient, no login: door {token} · code {token} · enter {token, code} · read · file {n} · ack {name} (with {token, session})
// The recipient learns nothing of the letter but its number until he has proven himself with a code sent to his own mobile or mailbox, or with the passcode
// the sender told him. His session lasts half an hour and is kept only as a hash. Mail: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM (as in functions/account);
// SMS: the panel of «امنیت و پیامک» with SMS_API_KEY.
import { createClient } from 'npm:@supabase/supabase-js@2'
import nodemailer from 'npm:nodemailer@6.9.16'
import { dispatch } from '../sms/send.ts'
import { codeText, linkOf, mail, siteOf, smsText, type Send } from './words.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, '0')).join('')
const digits = (x: unknown) => String(x ?? '').replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/\D/g, '')
const MAX_ATTACH = 10 * 1024 * 1024
type J = Record<string, unknown>

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const env = Deno.env.toObject(), db = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const body = await req.json().catch(() => ({})) as J, action = String(body.action ?? ''), auth = req.headers.get('Authorization') ?? ''
  const ip = (req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? '').split(',')[0].trim(), ua = req.headers.get('user-agent') ?? ''
  const rpc = async <T>(fn: string, args: J): Promise<T> => { const { data, error } = await db.rpc(fn, args); if (error) throw new Error(`${fn}: ${error.message}`); return data as T }
  const { data: s } = await db.from('sec_settings').select('*').eq('id', 1).maybeSingle()
  const smtp = env.SMTP_HOST && env.SMTP_FROM ? nodemailer.createTransport({ host: env.SMTP_HOST, port: Number(env.SMTP_PORT || 465), secure: Number(env.SMTP_PORT || 465) === 465, requireTLS: Number(env.SMTP_PORT || 465) !== 465, connectionTimeout: 15_000, socketTimeout: 40_000, auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS ?? '' } : undefined }) : null
  const smsKey = env.SMS_API_KEY ?? '', on = { email: !!smtp, sms: !!s?.sms_enabled && s?.sms_uses?.letters !== false && !!smsKey }
  const sms = async (phone: string, kind: 'otp' | 'letter', text: string, who: string | null, ref: string, code?: string, about?: { no: string; token: string }) => {
    const t = new Date(Date.now() + 3.5 * 3600_000), month = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1) - 3.5 * 3600_000).toISOString()
    if (((await db.from('sms_log').select('id', { count: 'exact', head: true }).eq('ok', true).gte('at', month)).count ?? 0) >= s!.sms_monthly_cap) throw new Error('sms_cap_reached')
    const row = { user_id: who, phone, kind, ref, body: kind === 'otp' ? '(کد یک‌بارمصرف)' : text.replace(/letter=\S+/, 'letter=…'), provider: s!.sms_provider }
    try { const r = await dispatch(s, smsKey, phone, kind, text, { code, no: about?.no, token: about?.token }); await db.from('sms_log').insert({ ...row, ok: true, provider_ref: r.ref, via: r.via }) }
    catch (e) { await db.from('sms_log').insert({ ...row, ok: false, error: String(e instanceof Error ? e.message : e).slice(0, 300) }); throw new Error('sms_send_failed') }
  }
  /** the words of a mail server without the address or the name it speaks of */
  const mailError = (e: unknown) => { const x = e as { responseCode?: number; code?: string }; return `mail ${x.responseCode ?? x.code ?? 'failed'}` }
  const bytes = async (bucket: string, path: string) => { const { data, error } = await db.storage.from(bucket).download(path); if (error || !data) throw new Error('file_missing'); return data }

  try {
    if (action === 'status' || action === 'send') {
      const me = createClient(env.SUPABASE_URL!, env.SUPABASE_ANON_KEY!, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } })
      const { data: u } = await me.auth.getUser(); if (!u?.user || (await me.rpc('sec_session_ok')).data !== true) return json({ error: 'unauthorized' }, 401)
      if (action === 'status') return json(on)
      const id = String(body.id ?? ''), site = siteOf(env.SITE_URL, body.site), x = /^[0-9a-f-]{36}$/.test(id) ? await rpc<(Send & { letter: string; token: string; email: string; phone: string; live: boolean; bucket: string; file: string; recent: number }) | null>('cor_out_send_data', { p_id: id }) : null
      if (!x || !site || (await me.rpc('cor_out_may', { p_letter: x.letter })).data !== true) return json({ error: 'not_allowed' }, 403)
      if (!x.live) return json({ error: 'closed' }, 400)
      if (x.recent >= 6) return json({ error: 'too_many' }, 429)
      const link = linkOf(site, x.token), done: Record<string, string> = {}, by = (Array.isArray(body.by) ? body.by : []).map(String)
      for (const ch of ['email', 'sms'] as const) {
        const to = ch === 'email' ? x.email : x.phone; if (!by.includes(ch) || !to) continue
        let bad: string | null = null
        if (!on[ch]) bad = 'channel_off'
        else try {
          if (ch === 'sms') await sms(to, 'letter', smsText(x, link), u.user.id, id, undefined, x)
          else {
            const pdf = x.attach && !x.secret ? await bytes(x.bucket, x.file) : null, small = pdf && pdf.size <= MAX_ATTACH ? pdf : null, m = mail({ ...x, attach: !!small }, link)
            try { await smtp!.sendMail({ from: env.SMTP_FROM, to, ...m, attachments: small ? [{ filename: `letter-${x.no.replace(/[^0-9A-Za-z-]+/g, '-')}.pdf`, content: new Uint8Array(await small.arrayBuffer()) as never, contentType: 'application/pdf' }] : [] }) } catch (e) { throw new Error(mailError(e)) }
          }
        } catch (e) { bad = e instanceof Error ? e.message : 'failed' }
        await rpc('cor_out_sent', { p_id: id, p_user: u.user.id, p_channel: ch, p_target: to, p_error: bad })
        done[ch] = bad ?? 'ok'
      }
      return json({ done })
    }

    // ── the recipient
    const token = String(body.token ?? ''); if (!/^[A-Za-z0-9]{20,24}$/.test(token)) return json({ error: 'unknown' }, 404)
    const session = String(body.session ?? ''), hash = session ? await sha(session) : ''
    if (action === 'door' || action === 'code' || action === 'enter') {
      const d = await rpc<{ id: string; state: string; way: 'sms' | 'email' | 'pin'; to?: string } & J | null>('cor_out_door', { p_token: token })
      if (!d) return json({ error: 'unknown' }, 404)
      const { id, to, ...seen } = d
      if (action === 'door') return json(seen)
      if (d.state !== 'ok') return json({ error: d.state }, 400)
      if (action === 'code') {
        if (d.way === 'pin' || !to) return json({ error: 'pin' }, 400)
        if (!on[d.way]) return json({ error: 'channel_off' }, 400)
        const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0'), no = await rpc<string | null>('cor_out_code', { p_id: id, p_hash: await sha(`${id}:${code}`) })
        if (no) return json({ error: no }, 429)
        if (d.way === 'sms') await sms(to, 'otp', codeText(code), null, id, code)
        else try { await smtp!.sendMail({ from: env.SMTP_FROM, to, subject: 'کد دیدن نامه', text: codeText(code), html: `<div dir="rtl" style="font-family:Tahoma,sans-serif;font-size:15px;line-height:2">${codeText(code).replace(/\n/g, '<br>')}</div>` }) } catch (e) { throw new Error(mailError(e)) }
        return json({ ok: true, to: d.mask })
      }
      const fresh = Array.from(crypto.getRandomValues(new Uint8Array(24))).map((b) => b.toString(16).padStart(2, '0')).join('')
      const no = await rpc<string | null>('cor_out_enter', { p_id: id, p_hash: await sha(`${id}:${digits(body.code)}`), p_session: await sha(fresh), p_ip: ip, p_ua: ua })
      return no ? json({ error: no }, 400) : json({ session: fresh })
    }
    if (!['read', 'file', 'ack'].includes(action)) return json({ error: 'unknown_action' }, 400)
    if (action === 'ack') { const no = await rpc<string | null>('cor_out_ack', { p_token: token, p_session: hash, p_name: String(body.name ?? ''), p_ip: ip, p_ua: ua }); if (no) return json({ error: no }, 400) }
    const l = await rpc<J & { bucket: string; file: string; attachments: { path: string; name: string }[] } | null>('cor_out_read', { p_token: token, p_session: hash })
    if (!l) return json({ error: 'closed' }, 401)
    if (action === 'file') {
      const n = Number(body.n ?? 0), f = n === 0 ? { path: l.file, name: 'letter.pdf' } : l.attachments?.[n - 1]; if (!f) return json({ error: 'file_missing' }, 404)
      const b = await bytes(l.bucket, f.path)
      return new Response(b, { headers: { ...CORS, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' } })
    }
    const { id: _, bucket: __, file: ___, attachments, ...shown } = l
    return json({ ...shown, attachments: (attachments ?? []).map((a) => a.name) })
  } catch (e) { const m = e instanceof Error ? e.message : 'error'; console.error('cor-send', action, m); return json({ error: /^(sms_|mail |file_missing)/.test(m) ? m.split(' ')[0] === 'mail' ? 'mail_failed' : m : 'failed' }, 502) }
})
