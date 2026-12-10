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
  return !!(env.IM_BALE_BOT_TOKEN ?? '').trim()
}

const FA = (s: string | number) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const LEVEL_FA = ['', 'تشدید سطح ۱', 'تشدید سطح ۲', 'تشدید سطح ۳']
const SEV_ICON: Record<string, string> = { critical: '🔴', high: '🟠', medium: '🟡', low: '🔵' }

export interface MsgRow { title: string; body: string; level: number; severity: string; code?: string | null; risk?: boolean }

/** one Bale message for everything one person has in this run: one alert in full, several as a numbered list */
export function baleMessage(rows: MsgRow[], appUrl = '', max = 10): string {
  const line = (r: MsgRow) => {
    const head = `${SEV_ICON[r.severity] ?? '🔔'} ${r.title}`
    const tags = [r.code ? `کد ${r.code}` : '', r.level > 0 ? LEVEL_FA[Math.min(3, r.level)] : ''].filter(Boolean).join(' · ')
    return [head, r.body, tags].filter(Boolean).join('\n')
  }
  const link = appUrl ? `\n\n🔗 پیگیری در سامانه: ${appUrl}` : ''
  if (rows.length === 1) return `🔔 هشدار مدیریت موانع و اقدامات\n\n${line(rows[0])}${link}`
  const shown = rows.slice(0, max).map((r, i) => `${FA(i + 1)}) ${line(r)}`).join('\n\n')
  const more = rows.length > max ? `\n\n… و ${FA(rows.length - max)} هشدار دیگر` : ''
  return `🔔 ${FA(rows.length)} هشدار مدیریت موانع و اقدامات\n\n${shown}${more}${link}`
}

export const BALE_LINKED = 'حساب بله شما به «مدیریت موانع و اقدامات» فرین وصل شد ✅\nاز این پس هشدارهای اقدام‌های باز، سررسیدهای گذشته و تصمیم‌های معوق شما همین‌جا فرستاده می‌شود.'
export const BALE_BAD_CODE = 'این کد اتصال معتبر نیست یا منقضی شده است. در سامانه، در «اعلان و تشدید»، دوباره «اتصال به بله» را بزنید.'
export const BALE_HOW = 'برای دریافت هشدارها، در سامانهٔ فرین به «مدیریت موانع و اقدامات ← اعلان و تشدید» بروید و «اتصال به بله» را بزنید.'
export const BALE_NOT_READ = 'این ربات فقط هشدارهای سامانه را می‌فرستد و پیام‌ها را کسی نمی‌خواند. برای پیگیری، به خود مسئله در سامانهٔ فرین مراجعه کنید.'
