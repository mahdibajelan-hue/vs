// Sending through the SMS panel, shared by the sms function and the office bot's minute tick.
// deno-lint-ignore-file no-explicit-any
/** 09xxxxxxxxx from +98…, 98…, 9…, with Persian or Arabic digits */
export function normPhone(raw: string): string | null {
  const d = String(raw ?? '').replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/\D/g, '')
  const m = d.match(/^(?:0098|98|0)?(9\d{9})$/)
  return m ? `0${m[1]}` : null
}

export type Provider = 'kavenegar' | 'smsir' | 'melipayamak' | 'ghasedak'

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


const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', ...o }).format(new Date(iso))
const short = (t: string, n = 32) => (t.length > n ? `${t.slice(0, n - 1)}…` : t)

/** the text of an office notice: short on purpose (a Persian SMS part is 70 characters); details are in Bale */
export function meetingText(kind: string, p: { title?: string; starts_at: string; location?: string | null }): string {
  const what = p.title ? `جلسهٔ «${short(p.title)}»` : 'جلسه'
  const when = fmt(p.starts_at, { weekday: 'long', day: 'numeric', month: 'long' }) + ' ساعت ' + fmt(p.starts_at, { hour: '2-digit', minute: '2-digit', hour12: false })
  if (kind === 'meeting_reminder') return `یادآوری: ${what} ساعت ${fmt(p.starts_at, { hour: '2-digit', minute: '2-digit', hour12: false })}${p.location ? `، ${short(p.location, 24)}` : ''}.\nدفتر مجری طرح`
  return `دفتر مجری طرح: ${what} ${when} هماهنگ شد. دعوت‌نامه و جزئیات در پیام‌رسان بله.`
}

/** send the office SMS that are due (queued by ofc_sms_queue); a meeting moved or cancelled since is skipped */
export async function flushSmsOutbox(db: any, key: string): Promise<{ sent: number; skipped: number }> {
  const out = { sent: 0, skipped: 0 }
  const { data: s } = await db.from('sec_settings').select('*').eq('id', 1).single()
  if (!s?.sms_enabled || !key) return out
  const { data: rows } = await db.from('sms_outbox').select('*').is('sent_at', null).is('skipped', null).lte('due_at', new Date().toISOString()).order('due_at').limit(30)
  if (!rows?.length) return out
  const t = new Date(Date.now() + 3.5 * 3600_000)
  const monthStart = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1) - 3.5 * 3600_000).toISOString()
  let used = (await db.from('sms_log').select('id', { count: 'exact', head: true }).eq('ok', true).gte('at', monthStart)).count ?? 0
  const skip = async (id: number, why: string) => { await db.from('sms_outbox').update({ skipped: why }).eq('id', id); out.skipped++ }
  for (const r of rows) {
    const { data: m } = await db.from('ofc_meetings').select('status, starts_at').eq('id', r.meeting_id).maybeSingle()
    if (!m || m.status !== 'confirmed' || Date.parse(m.starts_at) !== Date.parse(r.payload.starts_at)) { await skip(r.id, 'changed'); continue }
    if (r.kind === 'meeting_reminder' && Date.now() - Date.parse(r.due_at) > 30 * 60_000) { await skip(r.id, 'late'); continue }
    const phone = normPhone(r.phone)
    if (!phone) { await skip(r.id, 'bad_phone'); continue }
    if (used >= s.sms_monthly_cap) { await skip(r.id, 'cap'); continue }
    const text = meetingText(r.kind, r.payload)
    try {
      await sendSms(s.sms_provider, key, s.sms_sender ?? '', phone, text)
      await db.from('sms_log').insert({ phone, kind: r.kind, ref: r.meeting_id, body: text, provider: s.sms_provider, ok: true })
      await db.from('sms_outbox').update({ sent_at: new Date().toISOString() }).eq('id', r.id)
      out.sent++; used++
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      await db.from('sms_log').insert({ phone, kind: r.kind, ref: r.meeting_id, body: text, provider: s.sms_provider, ok: false, error: msg.slice(0, 300) })
      await skip(r.id, `failed: ${msg.slice(0, 120)}`)
    }
  }
  return out
}
