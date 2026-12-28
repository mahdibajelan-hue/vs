// Pure helpers of the «bale-bot» function (no I/O), tested in src/modules/missions/lib/bale.test.mjs.

export interface BaleUpdate { update_id: number; message?: { text?: string; chat?: { id: number; first_name?: string; last_name?: string; username?: string } } }

/** «/start abc123» → the link code (lower case letters and digits, 6–20), else null */
export function startCode(text: string | undefined): string | null {
  const m = (text ?? '').trim().match(/^\/start(?:@\S+)?\s+([a-z0-9]{6,20})$/i)
  return m ? m[1].toLowerCase() : null
}
export const isBareStart = (text: string | undefined) => /^\/start(?:@\S+)?$/i.test((text ?? '').trim())
/** a link code sent on its own (copied from the app, without «/start»): exactly the app's 10 letters and digits */
export function bareCode(text: string | undefined): string | null {
  const t = (text ?? '').trim().replace(/[\u200c\u200f\u200e\s]/g, '')
  return /^[a-z0-9]{10}$/i.test(t) && /\d/.test(t) && /[a-z]/i.test(t) ? t.toLowerCase() : null
}
/** the button that links a Bale account by the person's own phone number (Bale shares the number it has verified) */
export const LINK_BY_PHONE = '📱 اتصال با شمارهٔ همراه من'
export const linkKeyboard = () => ({ keyboard: [[{ text: LINK_BY_PHONE, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true })
/** a shared contact is the sender's own (not a forwarded card of someone else) */
export function ownContact(msg: { from?: { id?: number }; contact?: { user_id?: number; phone_number?: string } } | undefined): string | null {
  const c = msg?.contact
  if (!c?.phone_number || !msg?.from?.id || Number(c.user_id) !== Number(msg.from.id)) return null
  return c.phone_number
}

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

// ------------------------------------------------------------------------------------- stage notices
/** the events of a mission that move it to another stage, as the line a notice opens with */
export const STAGE_EVENT: Record<string, string> = {
  submit_request: '📨 درخواست مأموریت برای تأیید فرستاده شد',
  approve_request: '✅ درخواست مأموریت تأیید شد',
  reject_request: '⛔️ درخواست مأموریت رد شد',
  return_request: '↩️ درخواست مأموریت برای اصلاح برگشت',
  send_ticket_request: '🎫 فرم بلیت برای پشتیبانی فرستاده شد',
  issue_ticket: '🎫 بلیت‌ها صادر شد',
  return_ticket: '↩️ درخواست بلیت برای اصلاح برگشت',
  request_return: '🎫 درخواست بلیت برگشت ثبت شد',
  request_cancel: '✖️ درخواست لغو بلیت ثبت شد',
  request_change: '🔁 درخواست تغییر پرواز یا وسیلهٔ سفر ثبت شد',
  request_extend: '🗓 درخواست تمدید مأموریت ثبت شد',
  approve_book: '✅ بلیت برگشت را مجری طرح تأیید کرد',
  approve_cancel: '✅ لغو بلیت را مجری طرح تأیید کرد',
  approve_change: '✅ تغییر سفر را مجری طرح تأیید کرد',
  approve_extend: '✅ تمدید مأموریت را مجری طرح تأیید کرد',
  cancel_ticket: '🎫 بلیت باطل شد و جریمه و مبلغ برگشتی ثبت شد',
  refuse_request: '⛔️ درخواست تغییر سفر پذیرفته نشد',
  withdraw_request: '↩️ متقاضی درخواست تغییر سفر را پس گرفت',
  start_debrief: '🧳 سفر تمام شد و تهیهٔ گزارش بازدید آغاز شد',
  submit_report: '📝 گزارش بازدید برای بررسی فرستاده شد',
  approve_report: '✅ گزارش بازدید تأیید شد و مأموریت به مرحلهٔ ادعای هزینه رفت',
  return_report: '↩️ گزارش بازدید برای اصلاح برگشت',
  waive_report: '✅ ادعای هزینه بدون ثبت گزارش بازدید مجاز شد',
  approve_allowances: '🧮 محاسبهٔ حق مأموریت تأیید شد',
  claim_requester: '✍️ متقاضی کلیم هزینه‌ها را امضا کرد',
  claim_manager: '✍️ مجری طرح کلیم هزینه‌ها را تأیید کرد',
  claim_return: '↩️ کلیم هزینه‌ها برای اصلاح برگشت',
  approve_claim: '🏁 امور اداری کلیم را ثبت و امضا کرد؛ هزینه‌های مأموریت نهایی شد',
  cancel: '✖️ مأموریت لغو شد',
  step_back: '↩️ مأموریت یک مرحله به عقب برگشت',
}

/** who has to act now, from the mission's state after the event (null when nothing is left to do) */
export function nextStep(status: string, claimStage: string | null): string | null {
  switch (status) {
    case 'pending_approval': return 'تأیید درخواست توسط مجری طرح'
    case 'returned': return 'اصلاح درخواست توسط متقاضی'
    case 'ticket_request': return 'امضاها و ارسال درخواست بلیت به امور اداری'
    case 'ticketing': return 'صدور بلیت توسط امور اداری و پشتیبانی'
    case 'approved': return 'انجام سفر و ثبت گزارش ایستگاه‌ها توسط متقاضی'
    case 'debrief': return 'تکمیل گزارش بازدید توسط متقاضی'
    case 'report_review': return 'بررسی و تأیید گزارش توسط مجری طرح'
    case 'revision_requested': return 'اصلاح گزارش بازدید توسط متقاضی'
    case 'ready_for_claim':
      return claimStage === 'manager' ? 'تأیید کلیم هزینه‌ها توسط مجری طرح'
        : claimStage === 'admin_affairs' ? 'ثبت در سامانهٔ نیروی انسانی و امضای کلیم توسط امور اداری'
          : 'ثبت اقلام شخصی و امضای کلیم هزینه‌ها توسط متقاضی'
    default: return null
  }
}

/** a form beside the mission's own path (a later return ticket, a cancellation, a change, an extension) and who signed it */
export interface TripRequest { kind: string; status: string; later: boolean; service: boolean; signed: string[] }
/** who has to act on such a form now; undefined when the event is not about one (the mission's own next step is told) */
export function requestNext(r: TripRequest | null): string | null | undefined {
  if (!r || (r.kind === 'book' && !r.later)) return undefined
  const name = ({ cancel: 'لغو بلیت', change: 'تغییر سفر', extend: 'تمدید مأموریت' } as Record<string, string>)[r.kind] ?? 'بلیت برگشت'
  if (r.status === 'sent') return r.kind === 'cancel' ? 'ابطال بلیت و ثبت جریمه توسط پشتیبانی' : 'تهیهٔ بلیت توسط پشتیبانی'
  if (r.status !== 'awaiting_signatures') return undefined
  if (!r.signed.includes('requester')) return `امضای فرم ${name} توسط متقاضی`
  if (!r.signed.includes('manager')) return `تأیید ${name} توسط مجری طرح`
  return `امضا و ارسال فرم ${name} به پشتیبانی توسط امور اداری`
}

/** the address of a mission's page, from the plan link the app reported (…/mission/plan?r= → …/mission?r=) */
export const missionLink = (planBase: string, missionId: string) => {
  const p = planLink(planBase, missionId)
  return p ? p.replace('/mission/plan?r=', '/mission?r=') : ''
}

export interface StageNotice { code: string; project: string; event: string; actor: string; comment: string; status: string; claimStage: string | null; requester: string; link: string; request?: TripRequest | null }
/** one notice of a stage change: what happened, by whom, the note, what comes next and a link to the mission */
export function stageMessage(n: StageNotice): string | null {
  const head = STAGE_EVENT[n.event]
  if (!head) return null
  const own = requestNext(n.request ?? null)
  const next = own === undefined ? nextStep(n.status, n.claimStage) : own
  return [
    `مأموریت ${n.code}${n.project ? ` · ${n.project}` : ''}`,
    n.requester ? `متقاضی: ${n.requester}` : '',
    '',
    head,
    n.actor ? `اقدام‌کننده: ${n.actor}` : '',
    n.comment ? `توضیح: ${n.comment.slice(0, 500)}` : '',
    next ? `\nمرحلهٔ بعد: ${next}` : '',
    n.link ? `\nمشاهده در سامانه:\n${n.link}` : '',
  ].filter((x, i) => x !== '' || i === 2).join('\n')
}
