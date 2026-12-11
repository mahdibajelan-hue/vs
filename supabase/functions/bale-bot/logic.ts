// Pure helpers of the «bale-bot» function (no I/O), tested in src/modules/missions/lib/bale.test.mjs.

export interface BaleUpdate { update_id: number; message?: { text?: string; chat?: { id: number; first_name?: string; last_name?: string; username?: string } } }

/** «/start abc123» → the link code (lower case letters and digits, 6–20), else null */
export function startCode(text: string | undefined): string | null {
  const m = (text ?? '').trim().match(/^\/start(?:@\S+)?\s+([a-z0-9]{6,20})$/i)
  return m ? m[1].toLowerCase() : null
}
export const isBareStart = (text: string | undefined) => /^\/start(?:@\S+)?$/i.test((text ?? '').trim())

/** the display name of a Bale chat */
export function chatName(c: { first_name?: string; last_name?: string; username?: string } | undefined): string {
  return [c?.first_name, c?.last_name].filter(Boolean).join(' ').trim() || (c?.username ? `@${c.username}` : '')
}

const FA = (s: string | number) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
export function faDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`)) } catch { return FA(iso) }
}

export interface TicketLine { direction: 'out' | 'back'; origin: string; destination: string; transport: string | null; person: string; carrier: string; ticketNo: string; seat: string; date: string | null; time: string | null; arrive: string | null; vehicle?: { supplier?: string; vehicleType?: string; plate?: string; driver?: string } }
const DIR: Record<string, string> = { out: 'رفت', back: 'برگشت' }
const KIND: Record<string, string> = { air: 'پرواز', rail: 'قطار', bus: 'اتوبوس', company_car: 'سواری شرکتی', contractor_car: 'خودروی پیمانکار' }

/** the message the applicant gets in Bale when support has booked the trip */
export function issueMessage(code: string, project: string, lines: TicketLine[]): string {
  const out = [`✈️ بلیت / خودروی مأموریت ${code} تهیه شد`, project ? `پروژه: ${project}` : '']
  for (const l of lines) {
    const head = `\n${DIR[l.direction] ?? l.direction}: ${l.origin} ← ${l.destination} · ${KIND[l.transport ?? ''] ?? ''}`
    if (l.vehicle) {
      out.push(head, `${faDate(l.date)} ساعت ${FA(l.time ?? '—')}`, [l.vehicle.supplier, l.vehicle.vehicleType, l.vehicle.plate && `پلاک ${l.vehicle.plate}`, l.vehicle.driver && `راننده: ${l.vehicle.driver}`].filter(Boolean).join(' · '))
    } else {
      out.push(`${head} — ${l.person}`, `${faDate(l.date)} ساعت ${FA(l.time ?? '—')}${l.arrive ? ` (رسیدن ${FA(l.arrive)})` : ''}`, [l.carrier, l.ticketNo && `شماره ${l.ticketNo}`, l.seat && `صندلی ${l.seat}`].filter(Boolean).join(' · '))
    }
  }
  out.push('\nکارت سفر در سامانهٔ مأموریت قابل مشاهده است.')
  return out.filter((s) => s !== '').join('\n')
}

/** the greeting each traveller gets in Bale with their ticket */
export const TICKET_GREETING = [
  'همکار گرامی، سلام',
  '🎫 بلیت مأموریت اداری شما صادر و ارسال شد.',
  'امیدواریم در کنار انجام موفقیت‌آمیز وظایف اداری و مأموریتی، لحظات خوبی را تجربه کنید و حضورتان در مسیر اجرای پروژه‌ها، گامی مؤثر در توسعه زیرساخت‌های انرژی و آبادانی ایران عزیز باشد.',
  'از طرف «شرکت مهندسی و توسعه گاز»، برایتان سفری ایمن، سلامت و خاطره‌انگیز آرزو داریم.',
].join('\n')

/** a stored ticket file → how Bale should get it: a picture as a photo, anything else (PDF) as a document */
export function ticketFileKind(path: string): { method: 'sendPhoto' | 'sendDocument'; field: 'photo' | 'document'; type: string; name: string } {
  const ext = (path.split('.').pop() ?? '').toLowerCase()
  const name = `ticket.${ext || 'pdf'}`
  if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) return { method: 'sendPhoto', field: 'photo', type: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`, name }
  return { method: 'sendDocument', field: 'document', type: ext === 'pdf' ? 'application/pdf' : 'application/octet-stream', name }
}

/** the answer to anything written to the bot: it only sends, nobody reads the chat */
export const NOT_READ_REPLY = 'این ربات کارت سفر، برنامهٔ روزانهٔ بازدید و یادآوری گزارش را می‌فرستد و در سفر، گزارش شما را می‌گیرد. برای استفاده، اول در سامانهٔ مأموریت «اتصال به بله» را بزنید.'

// ------------------------------------------------------------------------------------- the visit plan in Bale

export interface BaleCallback { id: string; from?: { id: number }; message?: { chat?: { id: number } }; data?: string }
export interface Station { id: string; day: string; startTime: string; minutes: number; title: string; status: string; checklist: { text: string }[]; note?: string }
export type Keyboard = { inline_keyboard: { text: string; callback_data: string }[][] }

const IRST_MIN = 210 // Iran: UTC+03:30 all year (no daylight saving since 2022)
/** today in Tehran and the minute of the day */
export function tehranNow(at: Date = new Date()): { day: string; minute: number } {
  const t = new Date(at.getTime() + IRST_MIN * 60_000)
  return { day: t.toISOString().slice(0, 10), minute: t.getUTCHours() * 60 + t.getUTCMinutes() }
}

const toMin = (t: string): number => { const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim()); return m ? +m[1] * 60 + +m[2] : 0 }
const endOf = (s: Station) => { const e = toMin(s.startTime) + s.minutes; return `${String(Math.floor(e / 60)).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}` }
const STATUS_ICON: Record<string, string> = { planned: '⏳', done: '✅', partial: '⚠️', not_done: '❌', skipped: '➖' }
const short8 = (id: string) => id.replace(/-/g, '').slice(0, 8)

/** the 07:30 message: today's stations, their hours and what to check */
export function morningMessage(code: string, project: string, dayNo: number, days: number, day: string, items: Station[]): string {
  const out = [`☀️ صبح بخیر — برنامهٔ امروز، ${faDate(day)} (روز ${FA(dayNo)} از ${FA(days)})`, `مأموریت ${code}${project ? ` · ${project}` : ''}`, '']
  items.forEach((s, i) => {
    out.push(`${FA(i + 1)}) ${FA(s.startTime)}–${FA(endOf(s))} ${s.title}`)
    s.checklist.slice(0, 4).forEach((c) => out.push(`   ▫️ ${c.text}`))
  })
  out.push('', 'در طول روز هر نکته، عکس، صدا یا موقعیتی را همین‌جا بفرستید؛ می‌پرسم مال کدام ایستگاه است.', 'پس از هر ایستگاه، نتیجه را با دکمه‌های زیر بزنید.')
  return out.join('\n')
}

/** the 20:00 message: what happened to each station today */
export function nightMessage(code: string, day: string, items: Station[]): string {
  const done = items.filter((s) => s.status === 'done').length
  const open = items.filter((s) => s.status === 'planned')
  const out = [`🌙 گزارش امروز، ${faDate(day)} — مأموریت ${code}`, `${FA(done)} از ${FA(items.filter((s) => s.status !== 'skipped').length)} ایستگاه انجام شد.`, '']
  items.forEach((s, i) => out.push(`${STATUS_ICON[s.status] ?? '⏳'} ${FA(i + 1)}) ${s.title}`))
  out.push('')
  out.push(open.length ? `نتیجهٔ ${FA(open.length)} ایستگاه هنوز ثبت نشده؛ با دکمه‌های زیر بزنید.` : 'نتیجهٔ همهٔ ایستگاه‌ها ثبت شده است.')
  out.push('اگر نکتهٔ دیگری از امروز مانده، همین حالا بنویسید یا صوتی بفرستید.')
  return out.join('\n')
}

/** under a brief: one row per station that has no result yet — ✅ ⚠️ ❌ with its number */
export function resultKeyboard(items: Station[]): Keyboard {
  return {
    inline_keyboard: items.map((s, i) => [s, i] as const).filter(([s]) => s.status === 'planned').slice(0, 12).map(([s, i]) => [
      { text: `✅ ${FA(i + 1)}`, callback_data: `s:${short8(s.id)}:d` },
      { text: `⚠️ ${FA(i + 1)}`, callback_data: `s:${short8(s.id)}:p` },
      { text: `❌ ${FA(i + 1)}`, callback_data: `s:${short8(s.id)}:n` },
    ]),
  }
}

/** the station a message most likely belongs to: the one on now, else the one that just ended, else the next */
export function likelyStation(items: Station[], minute: number): string | null {
  const live = items.filter((s) => s.status !== 'skipped')
  const on = live.find((s) => toMin(s.startTime) <= minute && minute < toMin(s.startTime) + s.minutes)
  if (on) return on.id
  const past = live.filter((s) => toMin(s.startTime) + s.minutes <= minute).sort((a, b) => toMin(b.startTime) - toMin(a.startTime))[0]
  return past?.id ?? live[0]?.id ?? null
}

/** after a message: «which station?» — the likely one first, then the others, then «later, in the app» */
export function pickKeyboard(inboxId: number, items: Station[], likely: string | null): Keyboard {
  const live = items.filter((s) => s.status !== 'skipped')
  const ordered = likely ? [...live.filter((s) => s.id === likely), ...live.filter((s) => s.id !== likely)] : live
  return {
    inline_keyboard: [
      ...ordered.slice(0, 10).map((s) => [{ text: `${s.id === likely ? '📍 ' : ''}${FA(s.startTime)} ${s.title}`.slice(0, 60), callback_data: `a:${inboxId}:${short8(s.id)}` }]),
      [{ text: '📥 بعداً در سامانه', callback_data: `a:${inboxId}:-` }],
    ],
  }
}

export type ParsedCallback = { t: 's'; item: string; result: 'done' | 'partial' | 'not_done' } | { t: 'a'; inbox: number; item: string | null } | null
export function parseCallback(data: string | undefined): ParsedCallback {
  const s = /^s:([0-9a-f]{8}):([dpn])$/.exec(data ?? '')
  if (s) return { t: 's', item: s[1], result: s[2] === 'd' ? 'done' : s[2] === 'p' ? 'partial' : 'not_done' }
  const a = /^a:(\d{1,15}):([0-9a-f]{8}|-)$/.exec(data ?? '')
  if (a) return { t: 'a', inbox: Number(a[1]), item: a[2] === '-' ? null : a[2] }
  return null
}
/** a station by the 8 characters a button carries */
export const byShort = <T extends { id: string }>(items: T[], s8: string): T | null => items.find((x) => short8(x.id) === s8) ?? null

/** what kind of message, and what to keep of it */
export interface Incoming { kind: 'text' | 'voice' | 'photo' | 'location' | 'document'; body: string; fileId?: string; mime?: string; ext?: string; lat?: number; lng?: number }
export function incomingOf(msg: Record<string, unknown> | undefined): Incoming | null {
  if (!msg) return null
  const m = msg as { text?: string; caption?: string; voice?: { file_id: string; mime_type?: string }; audio?: { file_id: string; mime_type?: string }; photo?: { file_id: string; file_size?: number }[]; location?: { latitude: number; longitude: number }; document?: { file_id: string; mime_type?: string; file_name?: string } }
  const cap = (m.caption ?? '').trim()
  if (m.voice || m.audio) { const v = (m.voice ?? m.audio)!; return { kind: 'voice', body: cap, fileId: v.file_id, mime: v.mime_type || 'audio/ogg', ext: (v.mime_type ?? '').includes('mpeg') ? 'mp3' : 'ogg' } }
  if (m.photo?.length) { const p = [...m.photo].sort((a, b) => (b.file_size ?? 0) - (a.file_size ?? 0))[0]; return { kind: 'photo', body: cap, fileId: p.file_id, mime: 'image/jpeg', ext: 'jpg' } }
  if (m.location) return { kind: 'location', body: '', lat: m.location.latitude, lng: m.location.longitude }
  if (m.document) { const ext = ((m.document.file_name ?? '').split('.').pop() ?? 'bin').toLowerCase().slice(0, 5); return { kind: 'document', body: cap || m.document.file_name || '', fileId: m.document.file_id, mime: m.document.mime_type || 'application/octet-stream', ext } }
  const t = (m.text ?? '').trim()
  if (t && !t.startsWith('/')) return { kind: 'text', body: t.slice(0, 3000) }
  return null
}
