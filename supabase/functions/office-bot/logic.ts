// Pure helpers of the «office-bot» function (no I/O), tested in src/modules/office/lib/officeBot.test.mjs.
// The office's own Bale bot. An outside person introduces themselves once (name, organisation and role, phone); the bot
// remembers it and from then on opens a menu: a new meeting request, a phone call back, a message to the office, or the
// state of their requests. The executive and the office managers get the office's reminders with buttons to decide.

export interface Chat { id: number; first_name?: string; last_name?: string; username?: string }
export interface BaleMessage { text?: string; chat?: Chat; contact?: { phone_number?: string } }
export interface BaleUpdate { update_id: number; message?: BaleMessage; callback_query?: { id: string; data?: string; message?: { chat?: Chat } } }

export type Step =
  | 'idle' | 'menu'
  | 'p_name' | 'p_org' | 'p_phone'                 // introduction (once)
  | 'm_subject' | 'm_mode' | 'm_time' | 'm_confirm' // meeting request
  | 'c_phone' | 'c_subject' | 'c_time' | 'c_confirm' // phone call back
  | 'g_text' | 'g_confirm'                          // message to the office
export type Kind = 'meeting' | 'session' | 'call_back' | 'message'
export interface Profile { name?: string; org?: string; role?: string; phone?: string | null; farin?: FarinCard }
/** what Farin knows of a linked user, for their details card (never stored in the office's chat row) */
export interface FarinCard { level?: number | null; posts?: string[]; site?: string }
export interface Draft { kind?: Kind; subject?: string; mode?: 'in_person' | 'online' | 'phone'; time?: string | null; editing?: boolean; one?: boolean }
export type Markup = { keyboard: { text: string; request_contact?: boolean }[][]; resize_keyboard: true; one_time_keyboard?: boolean; is_persistent?: boolean } | { remove_keyboard: true } | { inline_keyboard: { text: string; callback_data?: string; url?: string }[][] }
/** one step: where the conversation goes, the profile when it changed, what to say, and whether to save a request or show the person's requests */
export interface Turn { step: Step; draft: Draft; profile?: Profile; reply: string; markup?: Markup; submit?: Kind; track?: boolean }

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹', AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'
export const toLatinDigits = (s: string) => s.replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d))).replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
export const faNum = (s: string | number) => String(s).replace(/\d/g, (d) => FA_DIGITS[+d])

/** «/start abc123» → the link code of a staff member, else null */
export function startCode(text: string | undefined): string | null {
  const m = (text ?? '').trim().match(/^\/start(?:@\S+)?\s+([a-z0-9]{6,20})$/i)
  return m ? m[1].toLowerCase() : null
}
/** «/start i_<token>»: someone opening the bot from their personal meeting invitation link */
export function inviteToken(text: string | undefined): string | null {
  const m = (text ?? '').trim().match(/^\/start(?:@\S+)?\s+i_([a-f0-9]{16})$/i)
  return m ? m[1].toLowerCase() : null
}
/** an invitee's answer button: «iv:y:<invite id>» / «iv:n:<invite id>» */
export function inviteReply(data: string | undefined): { yes: boolean; id: string } | null {
  const m = (data ?? '').match(/^iv:(y|n):([0-9a-f-]{36})$/)
  return m ? { yes: m[1] === 'y', id: m[2] } : null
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
const KIND_FA: Record<Kind, string> = { meeting: 'درخواست ملاقات', session: 'درخواست جلسه', call_back: 'درخواست تماس تلفنی', message: 'پیام به دفتر' }
const CANCEL = /^(\/cancel|انصراف|لغو|بازگشت|↩️ بازگشت به منو|بازگشت به منو)$/
const SKIP = /^(بدون شماره|فرقی نمی‌کند|فرقی نمیکند|رد کردن|-)$/

/** the menu buttons (a keyboard that stays under the message box) */
export const MENU = {
  meeting: '📅 درخواست ملاقات',
  session: '👥 درخواست جلسه',
  call: '📞 درخواست تماس تلفنی',
  track: '🔎 پیگیری درخواست‌های من',
  message: '✉️ پیام به دفتر',
  profile: '👤 مشخصات من',
} as const
export const BACK = '↩️ بازگشت به منو'
/** staff (linked to the office in فرین) get the day's agenda as a button above the same menu */
export const TODAY = '📋 برنامهٔ امروز'
/** «ندا», the one Farin bot: a person linked to Farin also gets these buttons under the office's menu */
export const NEDA = { trip: '🧳 مأموریت امروز', work: '✅ کارهای من در فرین' } as const
/** the guide: what each button does */
export const HELP = '❓ راهنما'
export const isHelp = (text: string | undefined) => { const t = (text ?? '').trim(); return t === HELP || t === 'راهنما' || /^\/help(@\S+)?$/i.test(t) }
/** the main menu keyboard (to swap in the staff's own when a conversation answers with it) */
export const isHomeMarkup = (m: Markup | undefined) => !!m && 'keyboard' in m && !!m.is_persistent
let nedaRow: { text: string }[] | null = null
/** set for each update the bot handles: whether the chat belongs to a linked Farin user */
export function setNedaUser(linked: boolean) { nedaRow = linked ? [{ text: NEDA.trip }, { text: NEDA.work }] : null }
/**
 * The main menu, in groups: a Farin user's own work first (today's mission, their work), then the agenda for the office's
 * staff, then the office's services, then their requests and details, and the guide last.
 */
const SERVICES = [[{ text: MENU.meeting }, { text: MENU.session }], [{ text: MENU.call }, { text: MENU.message }]]
const OWN = [{ text: MENU.track }, { text: MENU.profile }]
const home = (staff: boolean): Markup => ({
  keyboard: [...(nedaRow ? [nedaRow] : []), ...(staff ? [[{ text: TODAY }]] : []), ...SERVICES, OWN, [{ text: HELP }]],
  resize_keyboard: true, is_persistent: true,
})
export const staffMarkup = (): Markup => home(true)
export const menuMarkup = (): Markup => home(false)
/** a button press of the office's own (staff decisions, invitation answers, withdrawing a request, the request and profile flows) */
export const isOfficeCallback = (data: string | undefined) => /^(iv:|cx:|req:|pf:|st:|ofc:)/.test(data ?? '') || staffAction(data) !== null || cancelCode(data) !== null
const keyboard = (rows: string[][], contact = false): Markup => ({
  keyboard: rows.map((r, ri) => r.map((text, i) => (contact && ri === 0 && i === 0 ? { text, request_contact: true } : { text }))),
  resize_keyboard: true, one_time_keyboard: true,
})
const withBack = (rows: string[][] = []): Markup => keyboard([...rows, [BACK]])
const CONFIRM: Markup = { inline_keyboard: [[{ text: '✅ ثبت', callback_data: 'req:submit' }, { text: '✖️ انصراف', callback_data: 'req:cancel' }]] }

export const profileComplete = (p: Profile | undefined) => !!p?.name && p.name.length >= 3
const firstName = (p: Profile) => (p.name ?? '').split(/\s+/)[0]

/** what each button does, in the order of the menu */
export function helpText(linked: boolean, staff = false): string {
  return [
    '❓ راهنمای «ندا»',
    '',
    ...(linked ? [`${NEDA.trip} — برنامهٔ بازدید سفری که امروز در آن هستید`, `${NEDA.work} — کارتابل و کارهای شما در سامانهٔ فرین`] : []),
    ...(staff ? [`${TODAY} — جلسات امروز دفتر مجری طرح`] : []),
    `${MENU.meeting} — وقت دیدار با مجری طرح`,
    `${MENU.session} — جلسه با چند نفر (مدعوین را دفتر تعیین می‌کند)`,
    `${MENU.call} — دفتر با شما تماس می‌گیرد`,
    `${MENU.message} — پیام کوتاه برای دفتر مجری طرح`,
    `${MENU.track} — وضعیت درخواست‌ها و لغو درخواستی که هنوز بررسی نشده`,
    `${MENU.profile} — کارت مشخصات شما${linked ? ' (از پروفایل فرین)' : ' و اصلاح آن'}`,
    '',
    'در هر مرحله «↩️ بازگشت به منو» یا /menu شما را به منوی اصلی برمی‌گرداند.',
  ].join('\n')
}

export const WELCOME = 'سلام 🌿\nاینجا دفتر مجری طرح است. برای اینکه هر بار لازم نباشد خودتان را معرفی کنید، یک بار مشخصات شما را می‌پرسم.\n\nنام و نام خانوادگی شما؟'
const menuTurn = (_profile: Profile, reply: string): Turn => ({ step: 'menu', draft: {}, reply, markup: menuMarkup() })
const greeting = (p: Profile) => `${firstName(p)} عزیز، چه کاری برایتان انجام دهم؟`

const LEVEL_FA: Record<number, string> = { 0: 'احراز نشده', 1: 'سطح ۱ · شماره و بله', 2: 'سطح ۲ · هویت ملی', 3: 'سطح ۳ · تأیید حضوری' }
export function profileText(p: Profile): string {
  const f = p.farin
  return [
    '🪪 کارت مشخصات شما',
    `👤 نام: ${p.name || '—'}`,
    `🏢 سازمان: ${p.org || '—'}`,
    `💼 سمت: ${p.role || '—'}`,
    `📱 تلفن: ${p.phone ? faNum(p.phone) : '—'}`,
    ...(f ? [
      '🔗 حساب فرین: وصل ✅',
      f.level != null ? `🛡 احراز هویت: ${LEVEL_FA[f.level] ?? faNum(f.level)}` : '',
      ...(f.posts?.length ? ['🏗 سمت در پروژه‌ها:', ...f.posts.slice(0, 6).map((x) => `   ▫️ ${x}`), f.posts.length > 6 ? `   … و ${faNum(f.posts.length - 6)} پروژهٔ دیگر` : ''] : []),
    ] : []),
  ].filter(Boolean).join('\n')
}

const KIND_ICON: Record<Kind, string> = { meeting: '📅', session: '👥', call_back: '📞', message: '✉️' }
const MODE_ICON: Record<string, string> = { in_person: '🤝', online: '💻', phone: '📞' }
export function summary(kind: Kind, d: Draft, p: Profile): string {
  return [
    `${KIND_ICON[kind]} ${KIND_FA[kind]}`,
    `👤 از طرف: ${p.name}${p.org ? `، ${p.org}` : ''}`,
    `📌 ${kind === 'message' ? 'متن' : 'موضوع'}: ${d.subject}`,
    kind === 'meeting' || kind === 'session' ? `${MODE_ICON[d.mode ?? 'in_person']} نحوهٔ ${kind === 'session' ? 'برگزاری' : 'ملاقات'}: ${MODE_FA[d.mode ?? 'in_person']}` : '',
    kind === 'call_back' ? `📱 شمارهٔ تماس: ${p.phone ? faNum(p.phone) : '-'}` : '',
    kind !== 'message' ? `🕒 زمان مناسب شما: ${d.time || 'فرقی نمی‌کند'}` : '',
  ].filter(Boolean).join('\n')
}

function parsePhone(input: { text?: string; phone?: string }): { ok: boolean; phone: string | null } {
  if (input.phone) return { ok: true, phone: toLatinDigits(input.phone).replace(/[^\d+]/g, '') }
  const text = (input.text ?? '').trim()
  if (SKIP.test(text)) return { ok: true, phone: null }
  const p = toLatinDigits(text).replace(/[\s\-()]/g, '')
  return /^\+?\d{8,15}$/.test(p) ? { ok: true, phone: p } : { ok: false, phone: null }
}
const PHONE_KB = (skip = true) => keyboard(skip ? [['📱 ارسال شمارهٔ من'], ['بدون شماره']] : [['📱 ارسال شمارهٔ من'], [BACK]], true)

/** the start of a flow chosen from the menu */
function startFlow(choice: keyof typeof MENU, p: Profile): Turn {
  if (choice === 'meeting') return { step: 'm_subject', draft: { kind: 'meeting' }, reply: 'موضوع ملاقات را در یک یا دو جمله بنویسید.', markup: withBack() }
  if (choice === 'session') return { step: 'm_subject', draft: { kind: 'session' }, reply: 'موضوع جلسه را در یک یا دو جمله بنویسید.\n(مدعوین، رئیس و دبیر جلسه را دفتر مجری طرح مشخص می‌کند.)', markup: withBack() }
  if (choice === 'call') {
    if (!p.phone) return { step: 'c_phone', draft: { kind: 'call_back' }, reply: 'برای تماس، شمارهٔ شما لازم است. با دکمهٔ زیر بفرستید یا بنویسید.', markup: PHONE_KB(false) }
    return { step: 'c_subject', draft: { kind: 'call_back' }, reply: `دفتر با شمارهٔ ${faNum(p.phone)} تماس می‌گیرد. موضوع تماس چیست؟`, markup: withBack() }
  }
  if (choice === 'message') return { step: 'g_text', draft: { kind: 'message' }, reply: 'پیام خود را برای دفتر مجری طرح بنویسید.', markup: withBack() }
  if (choice === 'track') return { step: 'menu', draft: {}, reply: '', track: true, markup: menuMarkup() }
  if (p.farin) {
    return { step: 'menu', draft: {}, reply: `${profileText(p)}\n\nاین مشخصات از پروفایل شما در فرین می‌آید؛ برای اصلاح، در فرین روی تصویر خود و «پروفایل من» بزنید.`,
      markup: p.farin.site ? { inline_keyboard: [[{ text: '✏️ اصلاح در فرین', url: p.farin.site }]] } : menuMarkup() }
  }
  return { step: 'menu', draft: {}, reply: `${profileText(p)}\n\nکدام را اصلاح کنم؟`, markup: PROFILE_EDIT }
}
const PROFILE_EDIT: Markup = { inline_keyboard: [[{ text: '✏️ نام', callback_data: 'pf:name' }, { text: '✏️ سازمان و سمت', callback_data: 'pf:org' }, { text: '✏️ تلفن', callback_data: 'pf:phone' }], [{ text: '🔁 همه را از نو', callback_data: 'pf:all' }]] }
/** a profile button: which field to ask again (or all of them) */
export const profileField = (data: string | undefined) => (data ?? '').match(/^pf:(name|org|phone|all)$/)?.[1] as 'name' | 'org' | 'phone' | 'all' | undefined
const ORG_PROMPT = 'نام سازمان و سمت شما؟\n(مثلاً: شرکت الف، مدیر پروژه)'
const PHONE_PROMPT = 'شمارهٔ تماس شما؟ با دکمهٔ زیر بفرستید یا بنویسید.\n(فقط برای هماهنگی با دفتر نگه داشته می‌شود.)'
const saved = (p: Profile, editing?: boolean): Turn => ({ ...menuTurn(p, `${editing ? 'مشخصات شما به‌روز شد' : 'ممنون، مشخصات شما ذخیره شد'} ✅\n${profileText(p)}\n\n${greeting(p)}`), profile: p })
export const menuChoice = (text: string) => (Object.keys(MENU) as (keyof typeof MENU)[]).find((k) => MENU[k] === text || MENU[k].slice(3) === text) ?? null

/**
 * One step of an outside person's conversation. `input` is the text (or the shared phone number, or a button's data);
 * `profile` is what they told the bot before. The person can return to the menu, or pick another menu item, at any step.
 */
export function converse(step: Step, draft: Draft, profile: Profile, input: { text?: string; phone?: string }): Turn {
  const text = (input.text ?? '').trim()
  const known = profileComplete(profile)

  // introduction first
  if (!known && !step.startsWith('p_')) return { step: 'p_name', draft: {}, reply: WELCOME, markup: { remove_keyboard: true } }
  // a menu button always starts its flow, whatever step the chat was in (also the very first one)
  const picked = known ? menuChoice(text) : null
  if (picked) return startFlow(picked, profile)
  if (known && isHelp(text)) return menuTurn(profile, helpText(!!profile.farin))
  if (known && (/^\/(start|new|menu)/.test(text) || step === 'idle')) return menuTurn(profile, greeting(profile))
  if (CANCEL.test(text) || text === 'req:cancel') return known ? menuTurn(profile, 'به منو برگشتید. چه کاری برایتان انجام دهم؟') : { step: 'p_name', draft: {}, reply: WELCOME, markup: { remove_keyboard: true } }
  const field = known && !profile.farin ? profileField(text) : undefined
  if (field === 'name' || field === 'all') return { step: 'p_name', draft: { editing: true, one: field === 'name' }, reply: 'نام و نام خانوادگی درست را بنویسید.', markup: withBack() }
  if (field === 'org') return { step: 'p_org', draft: { editing: true, one: true }, reply: ORG_PROMPT, markup: keyboard([['شخصی'], [BACK]]) }
  if (field === 'phone') return { step: 'p_phone', draft: { editing: true, one: true }, reply: PHONE_PROMPT, markup: PHONE_KB() }

  switch (step) {
    case 'p_name':
      if (text.length < 3 || text.length > 120 || /^\//.test(text) || isHelp(text)) return { step, draft, reply: 'لطفاً نام و نام خانوادگی خود را بنویسید.\n(یک بار مشخصات شما را می‌پرسم؛ پس از آن منو و «راهنما» باز می‌شود.)' }
      if (draft.one) return saved({ ...profile, name: text }, true)
      return { step: 'p_org', draft, profile: { ...profile, name: text }, reply: ORG_PROMPT, markup: keyboard([['شخصی']]) }
    case 'p_org': {
      if (!text || text.length > 250) return { step, draft, reply: 'نام سازمان و سمت را کوتاه بنویسید.' }
      const [org, ...rest] = text === 'شخصی' ? ['', ''] : text.split(/\s*[—–\-،,]\s*/)
      const p = { ...profile, org: org || '', role: rest.join(' ').trim() }
      if (draft.one) return saved(p, true)
      return { step: 'p_phone', draft, profile: p, reply: PHONE_PROMPT, markup: PHONE_KB() }
    }
    case 'p_phone': {
      const ph = parsePhone(input)
      if (!ph.ok) return { step, draft, reply: 'شماره درست نیست؛ مثلاً ۰۹۱۲۱۲۳۴۵۶۷ بنویسید یا «بدون شماره» را بزنید.', markup: PHONE_KB() }
      return saved({ ...profile, phone: ph.phone }, draft.editing)
    }

    case 'm_subject':
      if (text.length < 5) return { step, draft, reply: 'موضوع را کمی کامل‌تر بنویسید تا دفتر بتواند وقت مناسب بدهد.' }
      return { step: 'm_mode', draft: { ...draft, subject: text.slice(0, 600) }, reply: draft.kind === 'session' ? 'جلسه به چه صورت برگزار شود؟' : 'ملاقات به چه صورت باشد؟', markup: withBack([['حضوری', 'برخط (آنلاین)', 'تلفنی']]) }
    case 'm_mode': {
      const mode = /برخط|آنلاین|online/i.test(text) ? 'online' : /تلفن/.test(text) ? 'phone' : /حضور/.test(text) ? 'in_person' : null
      if (!mode) return { step, draft, reply: 'یکی از گزینه‌ها را انتخاب کنید: حضوری، برخط یا تلفنی.', markup: withBack([['حضوری', 'برخط (آنلاین)', 'تلفنی']]) }
      return { step: 'm_time', draft: { ...draft, mode }, reply: 'چه روز و ساعتی برایتان مناسب‌تر است؟\n(مثلاً: یکشنبه صبح، یا هفتهٔ آینده بعدازظهر)', markup: withBack([['فرقی نمی‌کند']]) }
    }
    case 'm_time': case 'c_time': {
      const d = { ...draft, time: SKIP.test(text) ? null : text.slice(0, 200) }
      const kind: Kind = step === 'm_time' ? (draft.kind === 'session' ? 'session' : 'meeting') : 'call_back'
      return { step: step === 'm_time' ? 'm_confirm' : 'c_confirm', draft: d, reply: summary(kind, d, profile), markup: CONFIRM }
    }

    case 'c_phone': {
      const ph = parsePhone(input)
      if (!ph.ok || !ph.phone) return { step, draft, reply: 'برای تماس، یک شمارهٔ درست لازم است (مثلاً ۰۹۱۲۱۲۳۴۵۶۷).', markup: PHONE_KB(false) }
      const p = { ...profile, phone: ph.phone }
      return { step: 'c_subject', draft, profile: p, reply: `شماره ذخیره شد. موضوع تماس چیست؟`, markup: withBack() }
    }
    case 'c_subject':
      if (text.length < 3) return { step, draft, reply: 'موضوع تماس را کوتاه بنویسید.' }
      return { step: 'c_time', draft: { ...draft, subject: text.slice(0, 600) }, reply: 'چه زمانی برای تماس مناسب است؟', markup: withBack([['فرقی نمی‌کند']]) }

    case 'g_text':
      if (text.length < 3) return { step, draft, reply: 'متن پیام را بنویسید.' }
      return { step: 'g_confirm', draft: { ...draft, subject: text.slice(0, 1500) }, reply: summary('message', { ...draft, subject: text.slice(0, 1500) }, profile), markup: CONFIRM }

    case 'm_confirm': case 'c_confirm': case 'g_confirm': {
      const kind: Kind = step === 'm_confirm' ? (draft.kind === 'session' ? 'session' : 'meeting') : step === 'c_confirm' ? 'call_back' : 'message'
      if (/^(ثبت|req:submit|بله)$/.test(text)) return { step: 'menu', draft, reply: '', submit: kind, markup: menuMarkup() }
      return { step, draft, reply: `${summary(kind, draft, profile)}\n\nبرای ثبت، دکمهٔ «ثبت» را بزنید.`, markup: CONFIRM }
    }
    default:
      return menuTurn(profile, 'یکی از گزینه‌های منو را انتخاب کنید.')
  }
}

export const submitted = (code: string, kind: Kind = 'meeting') => kind === 'message'
  ? `پیام شما با کد ${code} به دفتر مجری طرح رسید ✅`
  : `${KIND_FA[kind]} شما با کد ${code} ثبت شد ✅\nنتیجه همین‌جا به شما خبر داده می‌شود؛ از «${MENU.track}» هم می‌توانید وضعیت آن را ببینید.`

export interface TrackRow { code: string; kind: string; subject: string; status: string; received_at: string; starts_at: string | null; decision_note: string | null; referred_to: string | null }
const ST_FA: Record<string, string> = { new: '🕓 دریافت شد، در صف بررسی', awaiting_decision: '🕓 در حال بررسی مجری طرح', approved: '✅ پذیرفته شد', rejected: '✖️ امکان‌پذیر نبود', referred: '↪️ ارجاع شد', closed: '☑️ بسته شد' }

/** the person's own requests, newest first, with a button to withdraw those still under review */
export function trackMessage(rows: TrackRow[]): { text: string; markup?: Markup } {
  if (!rows.length) return { text: 'هنوز درخواستی از این حساب ثبت نشده است.' }
  const lines = rows.map((r) => [
    `${r.code} · ${KIND_FA[r.kind as Kind] ?? 'درخواست'}`,
    r.subject,
    ST_FA[r.status] ?? r.status,
    r.status === 'approved' && r.starts_at ? `زمان: ${faWhen(r.starts_at)}` : '',
    r.referred_to ? `ارجاع به: ${r.referred_to}` : '',
    r.decision_note && r.status !== 'approved' ? `توضیح: ${r.decision_note}` : '',
  ].filter(Boolean).join('\n'))
  const open = rows.filter((r) => r.status === 'new' || r.status === 'awaiting_decision').slice(0, 4)
  return {
    text: `درخواست‌های اخیر شما:\n\n${lines.join('\n\n')}`,
    markup: open.length ? { inline_keyboard: open.map((r) => [{ text: `لغو ${r.code}`, callback_data: `cx:${r.code}` }]) } : undefined,
  }
}
export const cancelCode = (data: string | undefined) => (data ?? '').match(/^cx:(R-\d{1,8})$/)?.[1] ?? null

/**
 * What to bring so the meeting ends in a decision, by the kind of meeting. A phone call needs no papers: only the
 * points to settle. `minutes` is the meeting's length, to ask for a short opening summary.
 */
export function prepText(mkind: string | undefined, mode: string | undefined, minutes?: number): string {
  if (mode === 'phone') return [
    '📝 برای اینکه تماس به نتیجه برسد:',
    '• در زمان تعیین‌شده تلفن شما در دسترس باشد.',
    '• نکته‌ها و پرسش‌هایی که باید در این تماس روشن شود را از قبل یادداشت کنید.',
  ].join('\n')
  const time = minutes && minutes > 0 ? `وقت جلسه حدود ${faNum(minutes)} دقیقه است؛ ` : ''
  const core = [
    '• شرح کوتاه موضوع و وضعیت فعلی',
    '• مشکلات و موانعی که پیش آمده، با تاریخ و اثر آن‌ها بر کار',
    '• راه‌حل‌های پیشنهادی شما (اگر چند راه هست، مزایا و هزینهٔ هر کدام)',
    '• تصمیم یا کمکی که از مجری طرح انتظار دارید',
  ]
  const byKind: Record<string, { head: string; docs: string[]; tip?: string }> = {
    site_visit: {
      head: '📝 برای بازدید، لطفاً این موارد مکتوب همراه شما باشد تا در محل به جمع‌بندی برسیم:',
      docs: ['• نقشه‌ها و مدارک فنی محل بازدید، عکس‌ها و گزارش آخرین وضعیت', '• فهرست نقاطی که باید دیده شود و مسائل هر نقطه'],
      tip: 'لوازم ایمنی همراه داشته باشید و فرد آشنا به محل را برای همراهی هماهنگ کنید.',
    },
    online: {
      head: '📝 برای جلسهٔ برخط، لطفاً این موارد را مکتوب آماده کنید تا جلسه به جمع‌بندی برسد:',
      docs: ['• مستندات مرتبط با موضوع (نامه‌ها، گزارش‌ها، نقشه‌ها) آمادهٔ نمایش روی صفحه'],
      tip: 'چند دقیقه زودتر پیوند جلسه، صدا و تصویر را آزمایش کنید.',
    },
    internal: {
      head: '📝 برای جلسه، لطفاً این موارد مکتوب همراه شما باشد:',
      docs: ['• گزارش پیشرفت و آمار به‌روز موضوع'],
    },
  }
  const k = byKind[mkind ?? ''] ?? {
    head: '📝 برای اینکه جلسه به جمع‌بندی برسد، لطفاً این موارد را به‌صورت مکتوب همراه داشته باشید:',
    docs: ['• مستندات مرتبط با موضوع (نامه‌ها، قرارداد، صورت‌جلسه‌ها، گزارش‌ها)'],
  }
  return [k.head, ...k.docs, ...core, '', `${time}بهتر است جلسه با خلاصهٔ دو دقیقه‌ای موضوع شروع شود.${k.tip ? `\n${k.tip}` : ''}`].join('\n')
}
const minutesOf = (p: Record<string, unknown>) => (p.starts_at && p.ends_at ? Math.round((Date.parse(String(p.ends_at)) - Date.parse(String(p.starts_at))) / 60000) : undefined)

const invWhere = (p: Record<string, unknown>) => [p.location ? `محل: ${p.location}` : '', p.link ? `پیوند جلسه: ${p.link}` : ''].filter(Boolean).join('\n')
const invWhen = (p: Record<string, unknown>) => (p.all_day ? `${faWhen(String(p.starts_at)).replace(/،? ساعت .*$/, '')} (تمام روز)` : faWhen(String(p.starts_at)))

/** the invitation, its changes and its day-before note to someone asked to attend a meeting */
export function inviteText(kind: string, p: Record<string, unknown>): string {
  const name = String(p.name ?? ''), title = String(p.title ?? '')
  switch (kind) {
    case 'invite':
      return [
        '📩 دعوت‌نامهٔ جلسه',
        `${p.honorific ? `${p.honorific} ` : ''}${name} گرامی، از شما برای شرکت در این جلسه دعوت می‌شود:`,
        `عنوان: ${title}`, `زمان: ${invWhen(p)}`, invWhere(p),
        p.personal ? `دعوت‌کننده: ${p.host ?? 'برگزارکنندهٔ جلسه'}` : p.host ? `دعوت‌کننده: دفتر مجری طرح (${p.host})` : 'دعوت‌کننده: دفتر مجری طرح',
        [p.chair ? `رئیس جلسه: ${p.chair}` : '', p.secretary ? `دبیر جلسه: ${p.secretary}` : ''].filter(Boolean).join(' · '),
        p.agenda ? `دستور جلسه: ${p.agenda}` : '',
        '', prepText(p.mkind as string, p.mode as string, minutesOf(p)), '',
        'لطفاً با دکمه‌های زیر حضور خود را اعلام کنید.',
      ].filter((x, i) => x || i === 8 || i === 10).join('\n')
    case 'invite_moved':
      return [`🔁 زمان جلسهٔ «${title}» تغییر کرد.`, `زمان تازه: ${faWhen(String(p.starts_at))}`, invWhere(p), 'لطفاً دوباره حضور خود را اعلام کنید.'].filter(Boolean).join('\n')
    case 'invite_cancelled':
      return p.removed
        ? `${name} گرامی، حضور شما در جلسهٔ «${title}» (${faWhen(String(p.starts_at))}) دیگر لازم نیست. از همراهی شما سپاسگزاریم.`
        : `❌ جلسهٔ «${title}» که برای ${faWhen(String(p.starts_at))} تعیین شده بود لغو شد.`
    case 'invite_prep':
      return [`⏰ یادآوری جلسهٔ فردا: «${title}»`, `زمان: ${faWhen(String(p.starts_at))}`, invWhere(p), '', prepText(p.mkind as string, p.mode as string, minutesOf(p)),
        p.replied ? '' : '\nهنوز حضور خود را اعلام نکرده‌اید.'].filter((x, i) => x || i === 3).join('\n')
    default:
      return ''
  }
}
/** the answer buttons under an invitation (and under a move, or a reminder not yet answered) */
export function outboxMarkup(kind: string, p: Record<string, unknown>): Markup | undefined {
  const id = String(p.id ?? '')
  if (!/^[0-9a-f-]{36}$/.test(id)) return undefined
  if (kind === 'invite' || kind === 'invite_moved' || (kind === 'invite_prep' && !p.replied)) {
    return { inline_keyboard: [[{ text: '✅ شرکت می‌کنم', callback_data: `iv:y:${id}` }, { text: '✖️ نمی‌توانم شرکت کنم', callback_data: `iv:n:${id}` }]] }
  }
  return undefined
}

const faDate = (d: unknown) => { try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Tehran' }).format(new Date(`${String(d)}T12:00:00+03:30`)) } catch { return String(d ?? '') } }
const WHERE_MN = 'در سامانهٔ فرین، «سامانه هوشمند مدیریت دفتر مجری طرح ← صورت‌جلسات و مصوبات»'
/** messages of the minutes and resolutions centre (staff linked to the bot) */
export function minutesText(kind: string, p: Record<string, unknown>): string {
  const code = String(p.code ?? ''), title = String(p.title ?? '')
  switch (kind) {
    case 'mn_chair': return [`📝 صورت‌جلسهٔ ${code} برای تأیید شما (رئیس جلسه) فرستاده شد.`, `«${title}»`, '', `برای تأیید یا برگشت: ${WHERE_MN}`].join('\n')
    case 'mn_returned': return [`↩️ صورت‌جلسهٔ ${code} از رئیس جلسه برگشت خورد.`, `«${title}»`, p.note ? `توضیح: ${p.note}` : '', '', `اصلاح و ارسال دوباره: ${WHERE_MN}`].filter((x, i) => x || i === 3).join('\n')
    case 'mn_sign': return [p.again ? `⏰ یادآوری: تأیید صورت‌جلسهٔ ${code} هنوز از شما مانده است.` : `✍️ تأیید الکترونیکی صورت‌جلسهٔ ${code} از شما خواسته شده است.`, `«${title}»`,
      p.due ? `مهلت تأیید: ${faDate(p.due)}` : '', '', `تأیید یا اعلام مخالفت (با ذکر علت): ${WHERE_MN}`].filter((x, i) => x || i === 3).join('\n')
    case 'mn_published': {
      const mine = Array.isArray(p.mine) ? (p.mine as { code: string; title: string; due: string | null }[]) : []
      return [`📣 صورت‌جلسهٔ ${code} نهایی و ابلاغ شد.`, `«${title}»`,
        ...(mine.length ? ['', 'اقدام‌های به عهدهٔ شما:', ...mine.map((x) => `• ${x.code} — ${x.title}${x.due ? ` (مهلت: ${faDate(x.due)})` : ''}`)] : []),
        '', `مشاهدهٔ صورت‌جلسه و ثبت پیشرفت: ${WHERE_MN}`].join('\n')
    }
    case 'mn_due': {
      const left = Number(p.left)
      const when = left < 0 ? `${faNum(-left)} روز از مهلت گذشته است` : left === 0 ? 'مهلت آن امروز است' : `${faNum(left)} روز تا مهلت مانده است`
      return [left < 0 ? `🔴 اقدام معوق: ${code}` : `⏰ یادآوری اقدام: ${code}`, `«${title}»`, `${when} (${faDate(p.due)}).`, p.follow ? 'شما مسئول پیگیری این مصوبه هستید.' : '', '', `ثبت پیشرفت یا اعلام انجام: ${WHERE_MN}`]
        .filter((x, i) => x || i === 4).join('\n')
    }
    case 'mn_amended': return [`✏️ مصوبهٔ ${code} پس از ابلاغ اصلاح شد.`, `«${title}»`, p.due ? `مهلت تازه: ${faDate(p.due)}` : '', p.reason ? `دلیل: ${p.reason}` : ''].filter(Boolean).join('\n')
    default: return ''
  }
}

/** the message to a requester about their request or meeting (rows of ofc_outbox) */
export function outboxText(kind: string, p: Record<string, unknown>): string {
  if (kind.startsWith('invite')) return inviteText(kind, p)
  if (kind.startsWith('mn_')) return minutesText(kind, p)
  // a letter put before somebody (correspondence/009): its number only, the letter itself is read in the system
  if (kind === 'cor_letter') return [`${p.urgent ? '🔴 نامهٔ فوری' : '✉️ نامه'} ${p.formal ? 'به شما ابلاغ شد' : 'به شما ارجاع شد'}`, `شماره: ${faNum(String(p.no ?? ''))}`, ...(p.due ? [`مهلت: ${faDate(String(p.due))}`] : []), '', 'برای خواندن نامه وارد سامانهٔ فرین، بخش مکاتبات شوید.'].join('\n')
  // the agreement of electronic delivery (correspondence/011)
  if (kind === 'cor_accord') { const who = [p.name, p.org].filter(Boolean).join('، '); return p.step === 'sent' ? ['🤝 توافق‌نامه‌ای برای تأیید شما فرستاده شد', `از طرف: ${who}`, '', 'برای خواندن و تأیید آن وارد سامانهٔ فرین، بخش مکاتبات شوید.'].join('\n') : `${p.step === 'accepted' ? '✅' : 'ℹ️'} ${who} توافق‌نامهٔ ابلاغ الکترونیکی را ${({ accepted: 'پذیرفت و امضا کرد', refused: 'نپذیرفت', withdrawn: 'پس گرفت', ended: 'پایان داد' } as Record<string, string>)[String(p.step)] ?? 'به‌روز کرد'}.` }
  // the trust center's evening anchor (esign/005): kept by its readers, outside the system
  if (kind === 'esg_anchor') return ['🔏 هش روزانهٔ سوابق اعتبار اسناد فرین', `روز: ${faDate(String(p.day))} · رویداد: ${String(p.last)}`, '', String(p.head), '', 'این پیام را پاک نکنید. اگر روزی دربارهٔ دست‌خوردن سوابق تردید شد، این هش در «مرکز اعتبار اسناد» با سوابق مقایسه می‌شود.'].join('\n')
  // the trust center (esign/007): a document was revoked or replaced · someone keeps failing to verify a code
  if (kind === 'esg_news') return [p.news === 'revoked' ? '⛔️ سندی که در دست دارید باطل شد' : '🔄 سندی که در دست دارید نسخهٔ تازه دارد', `${String(p.title ?? '')}`, `شناسه: ${String(p.code)}`, ...(p.news === 'revoked' && p.reason ? [`دلیل: ${String(p.reason)}`] : []), '', p.news === 'revoked' ? 'به نسخهٔ قبلی استناد نکنید.' : 'نسخهٔ قبلی را کنار بگذارید و فایل تازه را از فرین بگیرید.',
    ...(Array.isArray(p.outside) && p.outside.length ? ['', 'به این افراد هم رونوشت داده‌اید؛ به آن‌ها خبر دهید:', ...(p.outside as string[]).map((x) => `• ${x}`)] : [])].join('\n')
  if (kind === 'esg_alert') return [p.forged ? '🚨 یک QR ساختگی با نام سند فرین بررسی شد' : '⚠️ چند بررسی ناموفق روی یک سند فرین', String(p.title ?? ''), `شناسه: ${String(p.code)} · ${String(p.n)} بررسی ناموفق در ۲۴ ساعت`, '', 'شاید کسی برگه یا فایل دستکاری‌شده‌ای در دست دارد. جزئیات در «مرکز اعتبار اسناد ← سوابق و زنجیره» است.'].join('\n')
  if (kind === 'day_brief' || kind === 'day_close') return dayText(kind, p)
  const code = String(p.code ?? ''), subject = String(p.subject ?? '')
  const where = [p.location ? `محل: ${p.location}` : '', p.link ? `پیوند جلسه: ${p.link}` : ''].filter(Boolean).join('\n')
  switch (kind) {
    case 'request_approved':
      if (p.kind === 'call_back') return [`✅ درخواست تماس شما (${code}) پذیرفته شد.`, `موضوع: ${subject}`, p.starts_at ? `زمان تماس: ${faWhen(String(p.starts_at))}` : 'دفتر مجری طرح به‌زودی با شما تماس می‌گیرد.'].filter(Boolean).join('\n')
      return [`✅ ${p.kind === 'session' ? 'درخواست جلسهٔ' : 'درخواست ملاقات'} شما (${code}) پذیرفته شد.`, `موضوع: ${subject}`, p.starts_at ? `زمان: ${faWhen(String(p.starts_at))}` : '', where,
        p.mode === 'phone' ? '' : 'لطفاً چند دقیقه زودتر حاضر باشید.', '', prepText(p.mkind as string, p.mode as string, minutesOf(p))].filter((x, i) => x || i === 5).join('\n')
    case 'meeting_prep':
      return [p.mode === 'phone' ? `⏰ یادآوری تماس (${code})` : `⏰ یادآوری ملاقات (${code})`, `موضوع: ${subject}`, `زمان: ${faWhen(String(p.starts_at))}`, where, '', prepText(p.mkind as string, p.mode as string, minutesOf(p))].filter((x, i) => x || i === 4).join('\n')
    case 'request_rejected':
      return [`${p.kind === 'call_back' ? 'درخواست تماس' : p.kind === 'session' ? 'درخواست جلسهٔ' : 'درخواست ملاقات'} شما (${code}) در این زمان امکان‌پذیر نیست.`, p.note ? `توضیح دفتر: ${p.note}` : '', `برای درخواست تازه از منو «${MENU.meeting}» را بزنید.`].filter(Boolean).join('\n')
    case 'request_referred':
      return [`درخواست شما (${code}) برای پیگیری به ${p.referred_to ?? 'واحد مربوط'} ارجاع شد.`, p.note ? `توضیح: ${p.note}` : ''].filter(Boolean).join('\n')
    case 'request_closed':
      return [p.kind === 'message' ? `پیام شما (${code}) در دفتر مجری طرح بررسی شد.` : p.kind === 'call_back' ? `درخواست تماس شما (${code}) انجام شد.` : `درخواست شما (${code}) بسته شد.`, p.note ? `نتیجه: ${p.note}` : ''].filter(Boolean).join('\n')
    case 'staff_meeting_moved':
      return [`🔁 جابه‌جایی جلسه ${code}`, `«${p.title ?? ''}»`, `زمان قبلی: ${faWhen(String(p.old_starts_at))}`, `زمان تازه: ${faWhen(String(p.starts_at))} تا ${faTime(String(p.ends_at))}`,
        p.location ? `محل: ${p.location}` : '', p.reason ? `دلیل: ${p.reason}` : '', p.by ? `ثبت‌کننده: ${p.by}` : '', p.status === 'pending' ? 'وضعیت: منتظر تأیید' : ''].filter(Boolean).join('\n')
    case 'staff_meeting_cancelled':
      return [`✖️ لغو جلسه ${code}`, `«${p.title ?? ''}»`, `زمان: ${faWhen(String(p.old_starts_at))}`, p.reason ? `دلیل: ${p.reason}` : '', p.by ? `ثبت‌کننده: ${p.by}` : ''].filter(Boolean).join('\n')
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
  const text = `${icon} دفتر مجری طرح · ${n.title}\n${n.body}`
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

const CLASS_FA: Record<string, string> = {
  crisis: 'بحرانی', ceo_ministry: 'مدیرعامل/وزارتخانه', mission: 'مأموریت', committee: 'کارگروه', project_review: 'پایش پروژه', staff: 'کارکنان', contractor: 'پیمانکار/مشاور', routine: 'عادی',
}
/** the morning brief and the end-of-day summary of the office (ofc_queue_brief) */
export function dayText(kind: string, p: Record<string, unknown>): string {
  const n = (k: string) => Number(p[k] ?? 0)
  const line = (k: string, label: string) => (n(k) > 0 ? `• ${label}: ${faNum(String(n(k)))}` : '')
  if (kind === 'day_close') {
    return ['🗂 جمع‌بندی پایان روز دفتر', line('not_closed', 'جلسات امروز که نتیجه‌شان ثبت نشده'), line('open_requests', 'درخواست‌های تعیین‌تکلیف‌نشده'),
      line('late_items', 'اقدامات عقب‌افتاده'), n('tomorrow') ? `• جلسات فردا: ${faNum(String(n('tomorrow')))}${n('tomorrow_pending') ? ` (${faNum(String(n('tomorrow_pending')))} مورد هنوز تأیید نشده)` : ''}` : '• فردا جلسه‌ای ثبت نشده است.',
      '', 'لطفاً برنامهٔ اولیهٔ فردا را در سامانه تنظیم کنید.'].filter((x, i, a) => x || (i > 0 && a[i - 1])).join('\n')
  }
  const rows = (Array.isArray(p.rows) ? p.rows : []) as { title: string; starts_at: string; ends_at: string; status: string; location: string | null; all_day: boolean; class?: string | null }[]
  const exec = p.role === 'executive'
  const agenda = rows.length
    ? rows.map((r) => `• ${r.all_day ? 'تمام روز' : `${faTime(r.starts_at)}–${faTime(r.ends_at)}`} ${r.title}${r.class && CLASS_FA[r.class] ? ` [${CLASS_FA[r.class]}]` : ''}${r.status === 'pending' ? ' (منتظر تأیید)' : ''}${r.location ? ` — ${r.location}` : ''}`)
    : ['امروز جلسه‌ای ثبت نشده است.']
  return [`☀️ برنامهٔ امروز ${exec ? 'مجری طرح' : 'دفتر مجری طرح'}`, p.mission ? `✈️ مأموریت: ${p.mission}` : '', ...agenda, '',
    line('awaiting', exec ? 'درخواست‌های منتظر تصمیم شما' : 'درخواست‌های تازهٔ بررسی‌نشده'), line('due_today', 'اقدامات با مهلت امروز'),
    line('late_items', 'اقدامات عقب‌افتاده'), exec ? '' : line('no_brief', 'جلسات امروز بدون خلاصه و مستندات')].filter((x, i, a) => x || (i > 0 && a[i - 1] && i < a.length - 1)).join('\n').trim()
}
