import { supabase } from './supabaseClient'

/** a way a one-time code reaches the person: what it proves (Bale → his Bale, SMS → his phone, email → his email) */
export type Channel = 'bale' | 'sms' | 'email'
export const CHANNEL_FA: Record<Channel, string> = { bale: 'پیام‌رسان بله', sms: 'پیامک (تلفن همراه)', email: 'ایمیل' }

/** the signed-in person's own account state (sec_my_account) */
export interface AccountState {
  national_id: string | null; birth_date: string | null; phone: string; email: string
  phone_verified: boolean; email_verified: boolean; bale_linked: boolean; bale_verified: boolean
  channels: Record<Channel, boolean>
  require_identity: boolean; require_contact: boolean
  identity_ok: boolean; contact_ok: boolean; complete: boolean
}
export async function myAccount(): Promise<AccountState | null> {
  const { data, error } = await supabase.rpc('sec_my_account')
  // before the server has migration security/007: no account checks at all
  if (error) return null
  return data as AccountState | null
}

const ERR: Record<string, string> = {
  wait: 'یک کد همین حالا فرستاده شد؛ کمی صبر کنید و دوباره بخواهید.',
  too_many: 'درخواست کد بیش از اندازه بود؛ یک ساعت دیگر دوباره تلاش کنید.',
  too_many_tries: 'این کد بیش از پنج بار اشتباه وارد شد؛ کد تازه بخواهید.',
  expired: 'کد منقضی شده یا هنوز کدی فرستاده نشده؛ کد تازه بخواهید.',
  wrong_code: 'کد درست نیست یا زمان آن گذشته است؛ اگر تکرار شد، کد تازه بخواهید.',
  channel_off: 'این راه فعلاً فعال نیست.',
  not_linked: 'اول حساب بلهٔ خود را وصل کنید.',
  no_phone: 'اول شمارهٔ همراه را ثبت کنید.',
  no_email: 'ایمیلی برای حساب شما ثبت نشده است.',
  weak_password: 'رمز عبور تازه دست‌کم ۸ نویسه باشد.',
  identity_required: 'کد ملی و تاریخ تولد خود را بنویسید.',
  bale_send_failed: 'پیام بله فرستاده نشد؛ مطمئن شوید ربات را در بله «شروع» کرده‌اید و دوباره تلاش کنید.',
  sms_send_failed: 'پیامک فرستاده نشد؛ کمی بعد دوباره تلاش کنید.',
  sms_cap_reached: 'سقف پیامک این ماه پر شده است؛ از راه دیگری استفاده کنید.',
  send_failed: 'کد فرستاده نشد؛ کمی بعد دوباره تلاش کنید.',
  unauthorized: 'ورود شما شناخته نشد؛ صفحه را تازه کنید.',
}
export async function account<T = { ok: boolean; to?: string }>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('account', { body })
  let msg = (data as { error?: string } | null)?.error ?? ''
  if (error) {
    try { msg = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? error.message } catch { msg = error.message }
  }
  if (msg) throw new Error(ERR[msg] ?? (/fetch|network/i.test(msg) ? 'ارتباط با سرور برقرار نشد.' : `انجام نشد (${msg})`))
  return data as T
}

/** linking Bale once with the Farin bot (the same link the missions module uses) */
export async function baleState(): Promise<{ configured: boolean; bot: string; linked: boolean; baleName: string }> {
  const { data, error } = await supabase.functions.invoke('bale-bot', { body: { action: 'status' } })
  if (error) return { configured: false, bot: '', linked: false, baleName: '' }
  return data as { configured: boolean; bot: string; linked: boolean; baleName: string }
}
export async function baleNewCode(): Promise<string> {
  const { data, error } = await supabase.rpc('ms_bale_new_code')
  if (error) throw new Error(error.message)
  return data as string
}
export async function baleCheckLink(): Promise<boolean> {
  const { data } = await supabase.functions.invoke('bale-bot', { body: { action: 'link' } })
  return !!(data as { linked?: boolean } | null)?.linked
}

const fa2en = (s: string) => s.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
/** the Iranian national id: ten digits, the last a checksum (the same rule as sec_national_id_ok) */
export function nationalIdOk(raw: string): boolean {
  const p = fa2en(raw).trim()
  if (!/^\d{10}$/.test(p) || /^(\d)\1{9}$/.test(p)) return false
  let s = 0
  for (let i = 0; i < 9; i++) s += Number(p[i]) * (10 - i)
  const c = s % 11
  return Number(p[9]) === (c < 2 ? c : 11 - c)
}
export const normNationalId = (raw: string) => fa2en(raw).replace(/\D/g, '')
export function normMobile(raw: string): string | null {
  const d = fa2en(raw).replace(/\D/g, '')
  const m = d.match(/^(?:0098|98|0)?(9\d{9})$/)
  return m ? `0${m[1]}` : null
}
