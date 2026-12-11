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
// Bale only reminds: the day's plan at 07:30 and, at 20:00, the stations still without a report — each with a link that
// opens the mission's visit plan in the app, where every station is reported. Nothing is read back from Bale.

export interface Station { id: string; day: string; startTime: string; minutes: number; title: string; status: string; checklist: { text: string }[] }

const IRST_MIN = 210 // Iran: UTC+03:30 all year (no daylight saving since 2022)
/** today in Tehran and the minute of the day */
export function tehranNow(at: Date = new Date()): { day: string; minute: number } {
  const t = new Date(at.getTime() + IRST_MIN * 60_000)
  return { day: t.toISOString().slice(0, 10), minute: t.getUTCHours() * 60 + t.getUTCMinutes() }
}

const toMin = (t: string): number => { const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim()); return m ? +m[1] * 60 + +m[2] : 0 }
const endOf = (s: Station) => { const e = toMin(s.startTime) + s.minutes; return `${String(Math.floor(e / 60)).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}` }

/** the link that opens a mission's visit plan: `base` is what the app reported (…/missions/mission/plan?r=) */
export function planLink(base: string, missionId: string): string {
  return /^https?:\/\/[^\s]+[?&]r=$/.test(base) ? `${base}${missionId}` : ''
}
const openLine = (link: string) => (link ? `ثبت گزارش ایستگاه‌ها در سامانه:\n${link}` : 'گزارش هر ایستگاه را در سامانهٔ مأموریت، بخش «برنامهٔ بازدید»، ثبت کنید.')

/** 07:30: today's stations with their hours and the first things to check, and where to report them */
export function morningMessage(code: string, project: string, dayNo: number, days: number, day: string, items: Station[], link: string): string {
  const out = [`☀️ صبح بخیر — برنامهٔ بازدید امروز، ${faDate(day)} (روز ${FA(dayNo)} از ${FA(days)})`, `مأموریت ${code}${project ? ` · ${project}` : ''}`, '']
  items.filter((s) => s.status !== 'skipped').forEach((s, i) => {
    out.push(`${FA(i + 1)}) ${FA(s.startTime)}–${FA(endOf(s))}  ${s.title}`)
    s.checklist.slice(0, 3).forEach((c) => out.push(`     ▫️ ${c.text}`))
  })
  out.push('', 'بعد از هر ایستگاه، نتیجه، نکته‌ها و عکس‌ها را همان موقع ثبت کنید (حدود ۲ دقیقه).', openLine(link))
  return out.join('\n')
}

/** 20:00: only when stations of the day still have no report — which ones, and the link; null when all are reported */
export function nightMessage(code: string, day: string, items: Station[], link: string): string | null {
  const open = items.filter((s) => s.status === 'planned')
  if (!open.length) return null
  const out = [`🌙 یادآوری گزارش امروز، ${faDate(day)} — مأموریت ${code}`, `${FA(open.length)} ایستگاه هنوز گزارش ندارد:`]
  open.forEach((s) => out.push(`• ${FA(s.startTime)}  ${s.title}`))
  out.push('', openLine(link))
  return out.join('\n')
}

/** the answer to anything a linked traveller writes to the bot */
export function remindOnlyReply(link: string): string {
  return `این ربات فقط برنامهٔ روز و یادآوری گزارش را می‌فرستد و پیام‌ها را نمی‌خواند.\n${openLine(link)}`
}
