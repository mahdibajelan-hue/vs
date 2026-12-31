// «ندا» greetings, sent: once per person, occasion and day, after the occasion's hour (Tehran), in the executive's name.
// Called by the bot's tick (switch on in «تبریک‌ها»), and by the admin page («همین حالا بفرست» / a trial to oneself).
import { fillText, isBirthday, jalaliOf, occasionOn, pickText, tehranHour, tehranIso, type GreetText, type Occasion } from './greet.ts'

// deno-lint-ignore no-explicit-any
type Db = any
type Send = (chatId: number, text: string) => Promise<unknown>
interface Ctx { kind: string; ref: string | null }
interface Person { user_id: string; full_name: string | null; call_name: string | null; birth_date: string | null; chat_id: number | null; excluded: boolean }
export interface GreetSettings { enabled: boolean; signature: string; sender_id: string | null; hijri_shift: number; channels: string[]; /** bale/005 */ sms_sender: string; sms_signature: string }

export async function loadGreet(db: Db, now: Date) {
  const { data: s } = await db.from('neda_greet_settings').select('*').eq('id', 1).maybeSingle()
  const { data: occ } = await db.from('neda_occasions').select('*').order('sort')
  const jy = jalaliOf(now).y
  const { data: pinRows } = await db.from('neda_occasion_dates').select('occasion_key, jyear, on_date').eq('jyear', jy)
  const pins: Record<string, Record<number, string>> = {}
  for (const r of (pinRows ?? []) as { occasion_key: string; jyear: number; on_date: string }[]) (pins[r.occasion_key] ??= {})[r.jyear] = r.on_date
  return { s: s as GreetSettings | null, occ: (occ ?? []) as (Occasion & { by_sms?: boolean })[], pins, jy }
}
/** the occasions whose hour has come today */
export const dueNow = ({ s, occ, pins }: Awaited<ReturnType<typeof loadGreet>>, now: Date, only?: string) => occ.filter((o) => only ? o.key === only : o.enabled && tehranHour(now) >= o.send_hour)
  .filter((o) => o.kind === 'birthday' || occasionOn(o, now, s!.hijri_shift, pins[o.key]))

/**
 * Send today's greetings. only: one occasion (the admin's «همین حالا»; its hour and switch are not waited for);
 * limit: at most this many messages in one run (the rest go on the next tick).
 */
export async function runGreetings(db: Db, send: Send, ctx: Ctx, opts: { now?: Date; only?: string; limit?: number } = {}) {
  const now = opts.now ?? new Date()
  const g = await loadGreet(db, now), { s, jy } = g
  if (!s || !s.channels.includes('bale')) return { sent: 0, failed: 0, due: [] as string[] }
  if (!opts.only && !s.enabled) return { sent: 0, failed: 0, due: [] as string[] }
  const iso = tehranIso(now), due = dueNow(g, now, opts.only)
  if (!due.length) return { sent: 0, failed: 0, due: [] as string[] }

  const { data: people, error } = await db.rpc('neda_greet_people_list')
  if (error) throw new Error(`greet people: ${error.message}`)
  const keys = due.map((o) => o.key)
  const { data: texts } = await db.from('neda_greet_texts').select('id, occasion_key, body, active, sort').in('occasion_key', keys)
  const { data: done } = await db.from('neda_greet_log').select('user_id, occasion_key').eq('on_date', iso).eq('channel', 'bale').in('occasion_key', keys)
  const sentSet = new Set(((done ?? []) as { user_id: string; occasion_key: string }[]).map((r) => `${r.user_id}|${r.occasion_key}`))

  let sent = 0, failed = 0
  const limit = opts.limit ?? 60
  for (const o of due) {
    const mine = ((texts ?? []) as GreetText[]).filter((t) => t.occasion_key === o.key)
    for (const p of (people ?? []) as Person[]) {
      if (sent + failed >= limit) return { sent, failed, due: keys, more: true }
      if (!p.chat_id || p.excluded || p.user_id === s.sender_id || sentSet.has(`${p.user_id}|${o.key}`)) continue
      if (o.kind === 'birthday' && !(p.birth_date && isBirthday(p.birth_date, now))) continue
      const t = pickText(mine, `${p.user_id}:${o.key}:${jy}`)
      if (!t) break
      const text = fillText(t.body, { full: p.full_name ?? '', call: p.call_name }, now, s.signature)
      ctx.kind = 'greeting'; ctx.ref = o.key
      let ok = true, err: string | null = null
      try { await send(Number(p.chat_id), text) } catch (e) { ok = false; err = e instanceof Error ? e.message : String(e) }
      await db.from('neda_greet_log').insert({ user_id: p.user_id, occasion_key: o.key, on_date: iso, channel: 'bale', text_id: t.id, ok, error: err, preview: text.slice(0, 400) })
      sentSet.add(`${p.user_id}|${o.key}`)
      if (ok) sent++; else failed++
    }
  }
  return { sent, failed, due: keys }
}

/** one greeting of an occasion to one chat (the admin's trial to themself), with their own name; nothing is logged */
export async function trialGreeting(db: Db, send: Send, ctx: Ctx, p: { userId: string; chatId: number; key: string; textId?: string }) {
  const now = new Date()
  const { s } = await loadGreet(db, now)
  const { data: texts } = await db.from('neda_greet_texts').select('id, occasion_key, body, active, sort').eq('occasion_key', p.key)
  const all = (texts ?? []) as GreetText[]
  const t = p.textId ? all.find((x) => x.id === p.textId) ?? null : pickText(all, `${p.userId}:${p.key}:${Date.now()}`)
  if (!t) return { sent: false, error: 'no_text' }
  const { data: me } = await db.from('profiles').select('full_name').eq('id', p.userId).maybeSingle()
  const { data: g } = await db.from('neda_greet_people').select('call_name').eq('user_id', p.userId).maybeSingle()
  const text = fillText(t.body, { full: me?.full_name ?? '', call: g?.call_name }, now, s?.signature ?? '')
  ctx.kind = 'greeting_test'; ctx.ref = p.key
  await send(p.chatId, text)
  return { sent: true, text }
}
