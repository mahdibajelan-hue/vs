// Pure helpers of the «office-bot» function (no I/O), tested in src/modules/office/lib/officeBot.test.mjs.
// The office's own Bale bot: outside people request a meeting with the project executive in a short conversation;
// the executive and the office managers get the office's reminders with buttons to confirm or decide.

export interface Chat { id: number; first_name?: string; last_name?: string; username?: string }
export interface BaleMessage { text?: string; chat?: Chat; contact?: { phone_number?: string } }
export interface BaleUpdate { update_id: number; message?: BaleMessage; callback_query?: { id: string; data?: string; message?: { chat?: Chat } } }

export type Step = 'idle' | 'name' | 'org' | 'subject' | 'mode' | 'phone' | 'time' | 'confirm'
export interface Draft { name?: string; org?: string; role?: string; subject?: string; mode?: 'in_person' | 'online' | 'phone'; phone?: string | null; time?: string | null }
export type Markup = { keyboard: { text: string; request_contact?: boolean }[][]; resize_keyboard: true; one_time_keyboard: true } | { remove_keyboard: true } | { inline_keyboard: { text: string; callback_data?: string; url?: string }[][] }
export interface Turn { step: Step; draft: Draft; reply: string; markup?: Markup; submit?: boolean }

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹', AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'
export const toLatinDigits = (s: string) => s.replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d))).replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
export const faNum = (s: string | number) => String(s).replace(/\d/g, (d) => FA_DIGITS[+d])

/** «/start abc123» → the link code of a staff member, else null */
export function startCode(text: string | undefined): string | null {
  const m = (text ?? '').trim().match(/^\/start(?:@\S+)?\s+([a-z0-9]{6,20})$/i)
  return m ? m[1].toLowerCase() : null
}
export function chatName(c: Chat | undefined): string {
  return [c?.first_name, c?.last_name].filter(Boolean).join(' ').trim() || (c?.username ? `@${c.username}` : '')
}

/** a Persian date and time in Tehran, e.g. «شنبه ۲۲ آذر ۱۴۰۵، ساعت ۰۹:۳۰» */
export function faWhen(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  try {
    const day = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Tehran' }).format(d)
    const t = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tehran' }).format(d)
    return `${day}، ساعت ${t}`
  } catch { return iso }
}
export function faTime(iso: string): string {
  try { return new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tehran' }).format(new Date(iso)) } catch { return iso }
}

const MODE_FA: Record<string, string> = { in_person: 'حضوری', online: 'برخط (آنلاین)', phone: 'تلفنی' }
const CANCEL = /^(\/cancel|انصراف|لغو)$/
const NEW = /^(\/new|درخواست (تازه|جدید)|\/start)$/
const SKIP = /^(بدون شماره|فرقی نمی‌کند|فرقی نمیکند|رد کردن|-)$/

const keyboard = (rows: string[][], contact = false): Markup => ({
  keyboard: rows.map((r) => r.map((text, i) => (contact && i === 0 && rows.indexOf(r) === 0 ? { text, request_contact: true } : { text }))),
  resize_keyboard: true, one_time_keyboard: true,
})
const REMOVE: Markup = { remove_keyboard: true }

export const WELCOME = 'سلام 🌿\nاینجا دفتر مجری طرح است. برای درخواست ملاقات چند پرسش کوتاه می‌پرسم؛ هر زمان خواستید «انصراف» را بفرستید.\n\nنام و نام خانوادگی شما؟'

export function summary(d: Draft): string {
  return [
    'خلاصهٔ درخواست شما:',
    `• نام: ${d.name}`,
    d.org || d.role ? `• سازمان / سمت: ${[d.org, d.role].filter(Boolean).join(' — ')}` : '',
    `• موضوع: ${d.subject}`,
    `• نحوهٔ ملاقات: ${MODE_FA[d.mode ?? 'in_person']}`,
    `• تلفن: ${d.phone ? faNum(d.phone) : '—'}`,
    `• زمان پیشنهادی شما: ${d.time || 'فرقی نمی‌کند'}`,
  ].filter(Boolean).join('\n')
}

/**
 * One step of an outside person's conversation. `input` is the text (or the shared phone number); `open` says the
 * person already has a request under review (its code), so a plain message answers with its state.
 */
export function converse(step: Step, draft: Draft, input: { text?: string; phone?: string }, open: string | null): Turn {
  const text = (input.text ?? '').trim()
  if (CANCEL.test(text)) return { step: 'idle', draft: {}, reply: 'درخواست ثبت نشد. هر وقت خواستید «/new» را بفرستید.', markup: REMOVE }
  if (step === 'idle') {
    if (open && !NEW.test(text)) return { step: 'idle', draft: {}, reply: `درخواست ${open} شما در دفتر مجری طرح در حال بررسی است و نتیجه همین‌جا به شما خبر داده می‌شود.\nبرای درخواست تازه «/new» را بفرستید.` }
    return { step: 'name', draft: {}, reply: WELCOME, markup: REMOVE }
  }
  if (step === 'name') {
    if (text.length < 3 || text.length > 120 || /^\//.test(text)) return { step, draft, reply: 'لطفاً نام و نام خانوادگی خود را بنویسید.' }
    return { step: 'org', draft: { ...draft, name: text }, reply: 'نام سازمان و سمت شما؟\n(مثلاً: شرکت الف — مدیر پروژه)', markup: keyboard([['شخصی']]) }
  }
  if (step === 'org') {
    if (!text || text.length > 250) return { step, draft, reply: 'نام سازمان و سمت را کوتاه بنویسید.' }
    const [org, ...rest] = text === 'شخصی' ? ['', ''] : text.split(/\s*[—–\-،,]\s*/)
    return { step: 'subject', draft: { ...draft, org: org || '', role: rest.join(' ').trim() }, reply: 'موضوع ملاقات را در یک یا دو جمله بنویسید.', markup: REMOVE }
  }
  if (step === 'subject') {
    if (text.length < 5) return { step, draft, reply: 'موضوع را کمی کامل‌تر بنویسید تا دفتر بتواند وقت مناسب بدهد.' }
    return { step: 'mode', draft: { ...draft, subject: text.slice(0, 600) }, reply: 'ملاقات به چه صورت باشد؟', markup: keyboard([['حضوری', 'برخط (آنلاین)', 'تلفنی']]) }
  }
  if (step === 'mode') {
    const mode = /برخط|آنلاین|online/i.test(text) ? 'online' : /تلفن/.test(text) ? 'phone' : /حضور/.test(text) ? 'in_person' : null
    if (!mode) return { step, draft, reply: 'یکی از گزینه‌ها را انتخاب کنید: حضوری، برخط یا تلفنی.', markup: keyboard([['حضوری', 'برخط (آنلاین)', 'تلفنی']]) }
    return { step: 'phone', draft: { ...draft, mode }, reply: 'شمارهٔ تماس شما؟ با دکمهٔ زیر بفرستید یا بنویسید.\n(شماره فقط برای هماهنگی همین ملاقات نگه داشته می‌شود.)', markup: keyboard([['📱 ارسال شمارهٔ من'], ['بدون شماره']], true) }
  }
  if (step === 'phone') {
    let phone: string | null = null
    if (input.phone) phone = toLatinDigits(input.phone).replace(/[^\d+]/g, '')
    else if (SKIP.test(text)) phone = null
    else {
      const p = toLatinDigits(text).replace(/[\s\-()]/g, '')
      if (!/^\+?\d{8,15}$/.test(p)) return { step, draft, reply: 'شماره درست نیست؛ مثلاً ۰۹۱۲۱۲۳۴۵۶۷ بنویسید یا «بدون شماره» را بزنید.', markup: keyboard([['📱 ارسال شمارهٔ من'], ['بدون شماره']], true) }
      phone = p
    }
    return { step: 'time', draft: { ...draft, phone }, reply: 'چه روز و ساعتی برایتان مناسب‌تر است؟\n(مثلاً: یکشنبه صبح، یا هفتهٔ آینده بعدازظهر)', markup: keyboard([['فرقی نمی‌کند']]) }
  }
  if (step === 'time') {
    const d = { ...draft, time: SKIP.test(text) ? null : text.slice(0, 200) }
    return { step: 'confirm', draft: d, reply: summary(d), markup: { inline_keyboard: [[{ text: '✅ ثبت درخواست', callback_data: 'req:submit' }, { text: '✖️ انصراف', callback_data: 'req:cancel' }]] } }
  }
  // confirm: buttons decide; a typed «ثبت» works too
  if (/^(ثبت|req:submit|بله)$/.test(text)) return { step: 'idle', draft, reply: '', submit: true }
  if (text === 'req:cancel') return { step: 'idle', draft: {}, reply: 'درخواست ثبت نشد. هر وقت خواستید «/new» را بفرستید.', markup: REMOVE }
  return { step, draft, reply: `${summary(draft)}\n\nبرای ثبت، دکمهٔ «ثبت درخواست» را بزنید.`, markup: { inline_keyboard: [[{ text: '✅ ثبت درخواست', callback_data: 'req:submit' }, { text: '✖️ انصراف', callback_data: 'req:cancel' }]] } }
}

export const submitted = (code: string) => `درخواست شما با کد ${code} در دفتر مجری طرح ثبت شد ✅\nپس از بررسی، زمان ملاقات یا نتیجه همین‌جا به شما اعلام می‌شود.`

/** the message to a requester about their request or meeting (rows of ofc_outbox) */
export function outboxText(kind: string, p: Record<string, unknown>): string {
  const code = String(p.code ?? ''), subject = String(p.subject ?? '')
  const where = [p.location ? `محل: ${p.location}` : '', p.link ? `پیوند جلسه: ${p.link}` : ''].filter(Boolean).join('\n')
  switch (kind) {
    case 'request_approved':
      return [`✅ درخواست ملاقات شما (${code}) پذیرفته شد.`, `موضوع: ${subject}`, p.starts_at ? `زمان: ${faWhen(String(p.starts_at))}` : '', where, 'لطفاً چند دقیقه زودتر حاضر باشید.'].filter(Boolean).join('\n')
    case 'request_rejected':
      return [`درخواست ملاقات شما (${code}) در این زمان امکان‌پذیر نیست.`, p.note ? `توضیح دفتر: ${p.note}` : '', 'برای درخواست تازه «/new» را بفرستید.'].filter(Boolean).join('\n')
    case 'request_referred':
      return [`درخواست شما (${code}) برای پیگیری به ${p.referred_to ?? 'واحد مربوط'} ارجاع شد.`, p.note ? `توضیح: ${p.note}` : ''].filter(Boolean).join('\n')
    case 'request_closed':
      return [`درخواست شما (${code}) بسته شد.`, p.note ? `نتیجه: ${p.note}` : ''].filter(Boolean).join('\n')
    case 'meeting_moved':
      return [`🔁 زمان ملاقات شما (${code}) تغییر کرد.`, `زمان تازه: ${faWhen(String(p.starts_at))}`, where].filter(Boolean).join('\n')
    case 'meeting_cancelled':
      return `ملاقات شما (${code}) که برای ${faWhen(String(p.starts_at))} تعیین شده بود لغو شد. دفتر مجری طرح برای هماهنگی دوباره با شما تماس می‌گیرد.`
    default:
      return ''
  }
}

export interface Note { id: string; title: string; body: string; severity: string; recordId?: string }

/** an office reminder for the executive or an office manager, with the buttons it needs */
export function staffMessage(n: Note, link: string): { text: string; markup?: Markup } {
  const icon = n.severity === 'warn' ? '⚠️' : n.severity === 'action' ? '🔔' : 'ℹ️'
  const text = `${icon} دفتر مجری طرح — ${n.title}\n${n.body}`
  const rows: { text: string; callback_data?: string; url?: string }[][] = []
  if (n.recordId && /^ofp-.*-p$/.test(n.id)) rows.push([{ text: '✅ تأیید جلسه', callback_data: `c:${n.recordId}` }])
  else if (n.recordId && n.id.startsWith('ofp-')) rows.push([{ text: '✅ موافقت', callback_data: `a:${n.recordId}` }, { text: '✖️ رد', callback_data: `r:${n.recordId}` }])
  if (link) rows.push([{ text: 'باز کردن در فرین', url: link }])
  return { text, markup: rows.length ? { inline_keyboard: rows } : undefined }
}

/** a staff button press → the database action */
export function staffAction(data: string | undefined): { action: 'confirm' | 'approve' | 'reject'; id: string } | null {
  const m = (data ?? '').match(/^([car]):([0-9a-f-]{36})$/)
  if (!m) return null
  return { action: m[1] === 'c' ? 'confirm' : m[1] === 'a' ? 'approve' : 'reject', id: m[2] }
}

/** the hours staff messages wait for (22:00–07:00 Tehran) */
export function quietNow(now = new Date()): boolean {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Tehran' }).format(now))
  return h >= 22 || h < 7
}

/** today's agenda in Bale (/today), from the executive's meetings */
export function agendaText(rows: { title: string; starts_at: string; ends_at: string; status: string; location: string | null; all_day: boolean }[]): string {
  if (!rows.length) return 'امروز جلسه‌ای ثبت نشده است.'
  const st: Record<string, string> = { pending: ' (منتظر تأیید)', confirmed: '', done: ' ✔︎' }
  return ['📅 برنامهٔ امروز:', ...rows.map((r) => `• ${r.all_day ? 'تمام روز' : `${faTime(r.starts_at)}–${faTime(r.ends_at)}`} ${r.title}${st[r.status] ?? ''}${r.location ? ` — ${r.location}` : ''}`)].join('\n')
}
