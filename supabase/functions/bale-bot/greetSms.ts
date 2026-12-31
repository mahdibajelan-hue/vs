// «ندا» greetings by SMS, from the executive's own line: the same texts as in Bale, without the pictures and with a shorter signature.
import { fillText, isBirthday, pickText, tehranIso, type GreetText } from './greet.ts'
import { loadGreet, dueNow, type GreetSettings } from './greetRun.ts'
import { hideKey, normPhone, sendSms, smsirDelivery } from '../sms/send.ts'

/** SMS parts of a Persian text: 70 characters, or 67 in each of several */
export const smsParts = (t: string): number => (t.length <= 70 ? 1 : Math.ceil(t.length / 67))
export const smsGreeting = (body: string, p: { full: string; call?: string | null }, day: Date, s: { signature: string; sms_signature?: string }): string =>
  fillText(body, p, day, s.sms_signature?.trim() || s.signature).replace(/\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/gu, '').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim()

// deno-lint-ignore no-explicit-any
type Db = any
interface Panel { s: { sms_provider: Parameters<typeof sendSms>[0]; sms_monthly_cap: number; sms_sender: string | null }; left: number }

/** the SMS panel, or why nothing can be sent now */
async function panel(db: Db, key: string, g: GreetSettings): Promise<Panel | string> {
  if (!g.sms_sender?.trim()) return 'sms_line_missing'
  const { data: s } = await db.from('sec_settings').select('sms_enabled, sms_provider, sms_monthly_cap, sms_sender').eq('id', 1).maybeSingle()
  if (!s?.sms_enabled) return 'sms_disabled'
  if (!key) return 'sms_key_missing'
  const t = new Date(Date.now() + 3.5 * 3600_000), from = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1) - 3.5 * 3600_000).toISOString()
  const { count } = await db.from('sms_log').select('id', { count: 'exact', head: true }).eq('ok', true).gte('at', from)
  return { s, left: s.sms_monthly_cap - (count ?? 0) }
}
async function deliver(db: Db, key: string, x: Panel, line: string, phone: string, text: string, who: string, ref: string): Promise<string | null> {
  const row = { user_id: who, phone, kind: 'greeting', ref, body: text, provider: x.s.sms_provider, line }
  try {
    const r = await sendSms(x.s.sms_provider, key, line, phone, text)
    await db.from('sms_log').insert({ ...row, ok: true, provider_ref: r.ref, via: r.via })
    return null
  } catch (e) {
    const m = hideKey(e instanceof Error ? e.message : String(e), key).slice(0, 300)
    await db.from('sms_log').insert({ ...row, ok: false, error: m })
    return m
  }
}

const BLACKLIST = 7, UNDERWAY = [3, 5]
/** What became of the greetings of the last hours (SMS.ir tells). One that the own line could not bring to a number that refuses advertising SMS
 * goes once more, from the system's main line; the row is taken first, so it is never sent twice. */
export async function followSmsGreetings(db: Db, key: string, now = new Date()): Promise<{ checked: number; resent: number }> {
  const out = { checked: 0, resent: 0 }, ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString()
  const { data: rows } = await db.from('sms_log').select('id, user_id, phone, ref, body, line, provider_ref, delivery, delivery_checked_at, resent_at').eq('kind', 'greeting').eq('ok', true).eq('provider', 'smsir').not('provider_ref', 'is', null).not('line', 'is', null).gte('at', ago(12 * 60)).order('delivery_checked_at', { ascending: true, nullsFirst: true }).limit(200)
  const all = (rows ?? []) as { id: number; user_id: string; phone: string; ref: string; body: string; line: string; provider_ref: string; delivery: number | null; delivery_checked_at: string | null; resent_at: string | null }[]
  if (!key || !all.length) return out
  const ask = all.filter((r) => (r.delivery == null || UNDERWAY.includes(r.delivery)) && (!r.delivery_checked_at || r.delivery_checked_at < ago(3))).slice(0, 8)
  await Promise.all(ask.map(async (r) => {
    const st = await smsirDelivery(key, r.provider_ref).catch(() => null); if (st != null) r.delivery = st
    await db.from('sms_log').update({ ...(st != null ? { delivery: st } : {}), delivery_checked_at: now.toISOString() }).eq('id', r.id); out.checked++
  }))
  const back = all.filter((r) => r.delivery === BLACKLIST && !r.resent_at); if (!back.length) return out
  const { data: g } = await db.from('neda_greet_settings').select('*').eq('id', 1).maybeSingle(); if (!g?.sms_fallback || !g.channels.includes('sms')) return out
  const x = await panel(db, key, g), main = typeof x === 'string' ? '' : (x.s.sms_sender ?? '').trim(); if (typeof x === 'string' || !main) return out
  for (const r of back.filter((r) => r.line !== main).slice(0, 10)) {
    if (out.resent >= x.left) break
    const { data: mine } = await db.from('sms_log').update({ resent_at: now.toISOString() }).eq('id', r.id).is('resent_at', null).select('id'); if (!mine?.length) continue
    if (!await deliver(db, key, x, main, r.phone, r.body, r.user_id, r.ref)) out.resent++
  }
  return out
}

/** today's greetings by SMS; the options are those of runGreetings */
export async function runSmsGreetings(db: Db, key: string, opts: { now?: Date; only?: string; limit?: number } = {}): Promise<{ sent: number; failed: number; more?: boolean; error?: string }> {
  const now = opts.now ?? new Date(), out: { sent: number; failed: number; more?: boolean; error?: string } = { sent: 0, failed: 0 }
  const g = await loadGreet(db, now), s = g.s
  if (!s?.channels.includes('sms') || (!opts.only && !s.enabled)) return out
  const due = dueNow(g, now, opts.only).filter((o) => o.by_sms)
  if (!due.length) return out
  const x = await panel(db, key, s)
  if (typeof x === 'string') return { ...out, error: x }
  const iso = tehranIso(now), keys = due.map((o) => o.key)
  const [{ data: people, error }, { data: phones }, { data: texts }, { data: done }] = await Promise.all([
    db.rpc('neda_greet_people_list'), db.from('profiles').select('id, phone').not('phone', 'is', null),
    db.from('neda_greet_texts').select('id, occasion_key, body, active, sort').in('occasion_key', keys),
    db.from('neda_greet_log').select('user_id, occasion_key').eq('on_date', iso).eq('channel', 'sms').in('occasion_key', keys),
  ])
  if (error) throw new Error(`greet people: ${error.message}`)
  const phoneOf = new Map(((phones ?? []) as { id: string; phone: string }[]).map((p) => [p.id, normPhone(p.phone)]))
  const had = new Set(((done ?? []) as { user_id: string; occasion_key: string }[]).map((r) => `${r.user_id}|${r.occasion_key}`))
  for (const o of due) {
    const mine = ((texts ?? []) as GreetText[]).filter((t) => t.occasion_key === o.key)
    for (const p of (people ?? []) as { user_id: string; full_name: string | null; call_name: string | null; birth_date: string | null; excluded: boolean }[]) {
      const phone = phoneOf.get(p.user_id)
      if (!phone || p.excluded || p.user_id === s.sender_id || had.has(`${p.user_id}|${o.key}`)) continue
      if (o.kind === 'birthday' && !(p.birth_date && isBirthday(p.birth_date, now))) continue
      if (out.sent + out.failed >= (opts.limit ?? 40)) return { ...out, more: true }
      if (out.sent >= x.left) return { ...out, error: 'sms_cap_reached' }
      const t = pickText(mine, `${p.user_id}:${o.key}:${g.jy}`)
      if (!t) break
      const text = smsGreeting(t.body, { full: p.full_name ?? '', call: p.call_name }, now, s)
      // the row is taken before the message goes: two runs at once do not greet (and pay for) one person twice
      const { data: row } = await db.from('neda_greet_log').insert({ user_id: p.user_id, occasion_key: o.key, on_date: iso, channel: 'sms', text_id: t.id, ok: false, error: 'sending', preview: text.slice(0, 400) }).select('id').maybeSingle()
      if (!row) continue
      const err = await deliver(db, key, x, s.sms_sender, phone, text, p.user_id, o.key)
      await db.from('neda_greet_log').update({ ok: !err, error: err }).eq('id', row.id)
      if (err) out.failed++; else out.sent++
    }
  }
  return out
}

/** one greeting by SMS to the admin's own number */
export async function trialSmsGreeting(db: Db, key: string, p: { userId: string; key: string; textId?: string }): Promise<{ sent: boolean; error?: string }> {
  const now = new Date(), { s } = await loadGreet(db, now)
  if (!s) return { sent: false, error: 'no_text' }
  const x = await panel(db, key, s)
  if (typeof x === 'string') return { sent: false, error: x }
  if (x.left <= 0) return { sent: false, error: 'sms_cap_reached' }
  const [{ data: me }, { data: g }, { data: texts }] = await Promise.all([db.from('profiles').select('full_name, phone').eq('id', p.userId).maybeSingle(), db.from('neda_greet_people').select('call_name').eq('user_id', p.userId).maybeSingle(), db.from('neda_greet_texts').select('id, occasion_key, body, active, sort').eq('occasion_key', p.key)])
  const phone = normPhone(me?.phone ?? ''); if (!phone) return { sent: false, error: 'no_phone' }
  const all = (texts ?? []) as GreetText[], t = p.textId ? all.find((q) => q.id === p.textId) : pickText(all, `${p.userId}:${Date.now()}`)
  if (!t) return { sent: false, error: 'no_text' }
  const err = await deliver(db, key, x, s.sms_sender, phone, smsGreeting(t.body, { full: me?.full_name ?? '', call: g?.call_name }, now, s), p.userId, p.key)
  return err ? { sent: false, error: err } : { sent: true }
}
