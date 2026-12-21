// Pure helpers for the notification dispatcher (unit-tested from src/modules/issues/lib/notifyLogic.test.mjs).

export type Channel = 'email' | 'sms' | 'push' | 'messenger'
export const EXTERNAL_CHANNELS: Channel[] = ['email', 'sms', 'push', 'messenger']
export const MAX_ATTEMPTS = 5

/** Exponential back-off: 5, 10, 20, 40 minutes … */
export function backoffMinutes(attempts: number): number {
  return 5 * 2 ** Math.max(0, attempts - 1)
}

export interface ProviderConfig { url: string; token: string }

/** Webhook per channel — any gateway (SMTP relay, SMS provider, FCM bridge, messenger bot) can sit behind it. */
export function providerFor(env: Record<string, string | undefined>, ch: Channel): ProviderConfig | null {
  const key = `IM_${ch.toUpperCase()}_WEBHOOK_URL`
  const url = (env[key] ?? '').trim()
  if (!url || !/^https:\/\//i.test(url)) return null
  return { url, token: (env[`IM_${ch.toUpperCase()}_WEBHOOK_TOKEN`] ?? '').trim() }
}

export type Outcome = { status: 'sent' } | { status: 'skipped'; error: string } | { status: 'retry'; error: string; delayMin: number } | { status: 'failed'; error: string }

/** Decide the next row state from one delivery attempt. `attempts` is the count BEFORE this attempt. */
export function outcomeOf(args: { configured: boolean; hasContact: boolean; ok: boolean; error?: string; attempts: number; channel: Channel }): Outcome {
  if (!args.configured) return { status: 'skipped', error: `provider_not_configured:${args.channel}` }
  if (!args.hasContact) return { status: 'skipped', error: `no_contact:${args.channel}` }
  if (args.ok) return { status: 'sent' }
  const next = args.attempts + 1
  if (next >= MAX_ATTEMPTS) return { status: 'failed', error: (args.error ?? 'unknown').slice(0, 300) }
  return { status: 'retry', error: (args.error ?? 'unknown').slice(0, 300), delayMin: backoffMinutes(next) }
}

/** Per-recipient digest: collapse many queued rows for one channel into a single message. */
export function digest(rows: { title: string; body: string }[], max = 12): { title: string; body: string } {
  const head = rows.slice(0, max).map((r, i) => `${i + 1}. ${r.title}${r.body ? ' — ' + r.body : ''}`)
  const more = rows.length > max ? `\n… و ${rows.length - max} مورد دیگر` : ''
  return { title: `${rows.length} اعلان جدید در مدیریت مسائل`, body: head.join('\n') + more }
}

// ---------------------------------------------------------------- Bale bot «Issue Tracker» (the messenger channel)

export interface BaleUpdate { update_id: number; message?: { text?: string; chat?: { id: number; first_name?: string; last_name?: string; username?: string } } }

/** «/start it3fa…» → the link code (letters and digits, 6–20), else null */
export function startCode(text: string | undefined): string | null {
  const m = (text ?? '').trim().match(/^\/start(?:@\S+)?\s+([a-z0-9]{6,20})$/i)
  return m ? m[1].toLowerCase() : null
}
export const isBareStart = (text: string | undefined) => /^\/start(?:@\S+)?$/i.test((text ?? '').trim())
export function chatName(c: { first_name?: string; last_name?: string; username?: string } | undefined): string {
  return [c?.first_name, c?.last_name].filter(Boolean).join(' ').trim() || (c?.username ? `@${c.username}` : '')
}

/** the messenger is configured by the Bale bot token, or (as before) by a webhook */
export function messengerByBale(env: Record<string, string | undefined>): boolean {
  return !!((env.BALE_BOT_TOKEN || env.IM_BALE_BOT_TOKEN) ?? '').trim()
}

const FA = (s: string | number) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const LEVEL_FA = ['', 'تشدید سطح ۱', 'تشدید سطح ۲', 'تشدید سطح ۳']
const SEV_ICON: Record<string, string> = { critical: '🔴', high: '🟠', medium: '🟡', low: '🔵' }
const SEV_FA: Record<string, string> = { critical: 'بحرانی', high: 'بالا', medium: 'متوسط', low: 'کم' }
export const STAGE_FA: Record<string, string> = {
  registered: 'ثبت‌شده', validated: 'اعتبارسنجی‌شده', analysis: 'تحلیل علت', action_plan: 'برنامهٔ اقدام', in_progress: 'در حال رفع',
  resolution_review: 'بررسی نتیجهٔ رفع', effectiveness_check: 'راستی‌آزمایی اثربخشی', closed: 'بسته‌شده', returned: 'بازگشت برای اصلاح',
  reopened: 'بازگشایی‌شده', cancelled: 'ابطال‌شده', duplicate: 'تکراری',
}
export const TASK_FA: Record<string, string> = { not_started: 'شروع‌نشده', in_progress: 'در حال انجام', blocked: 'مسدود', pending_verification: 'منتظر تأیید', done: 'انجام و تأییدشده', cancelled: 'لغوشده' }
/** the alert's name (the outbox title carries numbers of the moment it was made, e.g. «تأخیر ۸ روزه»; the due line is fresh) */
export const RULE_FA: Record<string, string> = {
  assigned: 'ارجاع جدید', approval_requested: 'درخواست تأیید رفع', extension_requested: 'درخواست تمدید مهلت', reopened: 'بازگشایی مسئله',
  due_soon: 'نزدیک سررسید', overdue: 'گذشتن از سررسید', overdue_critical: 'تأخیر مسئلهٔ با شدت بالا', blocked_long: 'انسداد طولانی',
  stale: 'مسئلهٔ بی‌حرکت', manual_reminder: 'یادآوری دستی', response_sla: 'گذشتن مهلت پاسخ اولیه', verify_waiting: 'اقدام منتظر تأیید', decision_overdue: 'تصمیم معوق',
}
/** what the person is expected to do, per rule — the line that turns an alert into a next step */
export const NEXT_STEP: Record<string, string> = {
  assigned: 'مسئله را بررسی و برنامهٔ اقدام آن را ثبت کنید.',
  approval_requested: 'نتیجهٔ رفع را بررسی کنید و تأیید یا برگشت دهید.',
  extension_requested: 'دربارهٔ درخواست تمدید مهلت تصمیم بگیرید.',
  reopened: 'علت بازگشایی را ببینید و اقدام اصلاحی را از سر بگیرید.',
  due_soon: 'پیش از سررسید پیشرفت را ثبت کنید؛ اگر نمی‌رسد، به‌موقع درخواست تمدید دهید.',
  overdue: 'پیشرفت را ثبت کنید یا با ذکر دلیل درخواست تمدید دهید؛ در غیر این صورت به سطح بالاتر تشدید می‌شود.',
  overdue_critical: 'فوری: وضعیت را ثبت کنید و با مدیر پروژه هماهنگ کنید؛ این مورد به مدیریت تشدید شده است.',
  blocked_long: 'مانعِ انسداد را رفع کنید یا تصمیم لازم را از تصمیم‌گیرنده بخواهید.',
  stale: 'وضعیت و پیشرفت مسئله را به‌روز کنید.',
  response_sla: 'مسئله را بررسی و به مرحلهٔ بعد ببرید (مهلت پاسخ اولیه گذشته است).',
  verify_waiting: 'اقدام انجام‌شده را بررسی و تأیید کنید.',
  decision_overdue: 'تصمیم را ثبت کنید؛ اقدام‌های وابسته منتظر آن هستند.',
  manual_reminder: 'وضعیت و پیشرفت را همین امروز در سامانه ثبت کنید؛ فرستندهٔ یادآوری پیگیر آن است.',
}

/** «۱۲ آذر ۱۴۰۵» from 2026-12-03 */
export function faDate(iso: string | null | undefined): string {
  if (!iso) return ''
  try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`)) } catch { return FA(iso.slice(0, 10)) }
}
/** whole days from a to b (dates as yyyy-mm-dd) */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b.slice(0, 10)}T12:00:00Z`) - Date.parse(`${a.slice(0, 10)}T12:00:00Z`)) / 86_400_000)
/** today's date in Tehran */
export const tehranToday = (now = Date.now()) => new Date(now + 3.5 * 3_600_000).toISOString().slice(0, 10)

/** everything known about one alert, for a message a manager of many projects can act on */
export interface AlertCtx {
  rule: string; title: string; body: string; level: number; severity: string
  code?: string | null; project?: string; issueTitle?: string; stage?: string
  task?: { title: string; status?: string; progress?: number | null; due?: string | null } | null
  decision?: { code: string; title: string; neededBy?: string | null; decider?: string } | null
  responsible?: string; followUp?: string; approver?: string
  due?: string | null; registered?: string | null; extensions?: number; blocked?: string
  /** a manual reminder's short note */
  note?: string
}

function alertBlock(a: AlertCtx, today: string): string {
  // a manual reminder keeps its own title («یادآوری از …»): who sent it matters
  const what = (a.rule === 'manual_reminder' ? a.title.split(':')[0].trim() : RULE_FA[a.rule]) || a.title.split(':')[0].trim() || a.title
  const tags = [a.level > 0 ? LEVEL_FA[Math.min(3, a.level)] : '', SEV_FA[a.severity] ? `شدت ${SEV_FA[a.severity]}` : ''].filter(Boolean).join(' · ')
  const out = [`${SEV_ICON[a.severity] ?? '🔔'} ${FA(what)}${tags ? ` — ${tags}` : ''}`]
  out.push(`📌 ${a.code ? `${a.code} · ` : ''}${a.issueTitle || a.body}`)
  if (a.task) out.push(`🔧 اقدام: ${a.task.title}`)
  if (a.decision) out.push(`⚖️ تصمیم: ${a.decision.code} · ${a.decision.title}`)
  if (a.responsible) out.push(`👤 ${a.decision ? 'تصمیم‌گیرنده' : 'مسئول اقدام'} ⬅️ ${a.responsible}`)
  const due = a.decision?.neededBy || a.task?.due || a.due
  if (due) {
    const d = daysBetween(due, today)
    const rel = d > 0 ? `⏳ ${FA(d)} روز گذشته` : d === 0 ? '⏳ امروز' : `${FA(-d)} روز مانده`
    out.push(`📅 مهلت: ${faDate(due)} ⬅️ ${rel}`)
  }
  if (a.registered) out.push(`🗓 ثبت: ${faDate(a.registered)} (${FA(Math.max(0, daysBetween(a.registered, today)))} روز پیش)`)
  const state = [a.task?.status ? `اقدام ${TASK_FA[a.task.status] ?? a.task.status}` : '', a.stage ? `مسئله در مرحلهٔ ${STAGE_FA[a.stage] ?? a.stage}` : '',
    a.task?.progress != null ? `پیشرفت ${FA(a.task.progress)}٪` : '', a.extensions ? `${FA(a.extensions)} بار تمدید` : '', a.blocked ? `مسدود: ${a.blocked}` : ''].filter(Boolean).join(' · ')
  if (state) out.push(`🚦 وضعیت: ${state}`)
  const people = [a.followUp ? `پیگیری: ${a.followUp}` : '', a.approver ? `تأیید: ${a.approver}` : ''].filter(Boolean).join(' · ')
  if (people) out.push(`👥 ${people}`)
  if (a.note) out.push(`💬 یادداشت: ${a.note}`)
  if (NEXT_STEP[a.rule]) out.push(`✅ اقدام لازم: ${NEXT_STEP[a.rule]}`)
  return out.join('\n')
}

const RULE = '━━━━━━━━━━━━━━'
const LIMIT = 3800 // Bale's limit is 4096 characters a message

/**
 * Everything one person has in this round, grouped by project (a manager of several projects sees at once which one
 * each alert belongs to), split into messages under Bale's length limit.
 */
export function baleMessages(alerts: AlertCtx[], opts: { appUrl?: string; today?: string } = {}): string[] {
  const today = opts.today ?? tehranToday()
  const byProject = new Map<string, AlertCtx[]>()
  for (const a of alerts) byProject.set(a.project || 'بدون پروژه', [...(byProject.get(a.project || 'بدون پروژه') ?? []), a])
  const head = `🔔 مدیریت موانع و اقدامات\n${alerts.length === 1 ? 'یک هشدار برای شما' : `${FA(alerts.length)} هشدار برای شما`} · ${faDate(today)}`
  const foot = `${RULE}\n🧭 راهنما: در سامانهٔ فرین ← «مدیریت موانع و اقدامات»، کد مسئله را جستجو کنید و پیشرفت، درخواست تمدید یا تأیید را همان‌جا ثبت کنید.${opts.appUrl ? `\n🔗 ${opts.appUrl}` : ''}`
  const blocks: string[] = []
  for (const [project, list] of byProject) {
    list.forEach((a, i) => {
      const title = i === 0 ? `${RULE}\n🏗 پروژه: ${project}${list.length > 1 ? ` (${FA(list.length)} مورد)` : ''}\n${RULE}\n` : '┄┄┄┄┄┄┄┄┄┄\n'
      blocks.push(title + alertBlock(a, today))
    })
  }
  const msgs: string[] = []
  let cur = head
  for (const b of blocks) {
    if (cur.length + b.length + 2 > LIMIT) { msgs.push(cur); cur = '🔔 ادامهٔ هشدارها' }
    cur += '\n\n' + b
  }
  if (cur.length + foot.length + 2 > LIMIT) { msgs.push(cur); cur = foot } else cur += '\n\n' + foot
  msgs.push(cur)
  return msgs
}

export const BALE_LINKED = 'حساب بله شما به «مدیریت موانع و اقدامات» فرین وصل شد ✅\nاز این پس هشدارهای اقدام‌های باز، سررسیدهای گذشته و تصمیم‌های معوق شما همین‌جا فرستاده می‌شود.'
export const BALE_BAD_CODE = 'این کد اتصال معتبر نیست یا منقضی شده است. در سامانه، در «اعلان و تشدید»، دوباره «اتصال به بله» را بزنید.'
export const BALE_HOW = 'برای دریافت هشدارها، در سامانهٔ فرین به «مدیریت موانع و اقدامات ← اعلان و تشدید» بروید و «اتصال به بله» را بزنید.'
export const BALE_NOT_READ = 'این ربات فقط هشدارهای سامانه را می‌فرستد و پیام‌ها را کسی نمی‌خواند. برای پیگیری، به خود مسئله در سامانهٔ فرین مراجعه کنید.'
