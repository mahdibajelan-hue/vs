import { supabase } from './supabaseClient'

/**
 * The second step of sign-in and of signing: Google Authenticator (Supabase Auth's TOTP factor; free) or a one-time
 * code by SMS (the `sms` function, when the admin turned the SMS panel on). What is asked, and when, comes from
 * public.sec_settings through sec_my_policy().
 */
export interface SecPolicy {
  login_2fa: 'off' | 'optional' | 'required'
  login_methods: string[]
  sign_2fa: boolean
  sign_methods: string[]
  step_up_minutes: number
  sms_login: boolean
  sms_sign: boolean
  phone_masked: string
  aal: string
  login_ok: boolean
  sign_ok: boolean
}
export type Purpose = 'login' | 'sign'

export async function myPolicy(): Promise<SecPolicy | null> {
  const { data, error } = await supabase.rpc('sec_my_policy')
  if (error) return null // before the SQL update reaches a server: no second step
  return data as SecPolicy | null
}

export async function totpFactor(): Promise<{ id: string; verified: boolean } | null> {
  const { data } = await supabase.auth.mfa.listFactors()
  const f = data?.totp?.[0] ?? data?.all?.find((x) => x.factor_type === 'totp') ?? null
  return f ? { id: f.id, verified: f.status === 'verified' } : null
}

/** the authenticator whose code must be given before this session may change the password; null: none is needed */
export async function passwordNeedsCode(): Promise<string | null> {
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
  if (data?.currentLevel === 'aal2') return null
  const f = await totpFactor()
  return f?.verified ? f.id : null
}
/** why the sign-in service refused a new password */
export function passwordRefusal(e: { message: string; code?: string; status?: number }): string {
  const t = `${e.code ?? ''} ${e.message}`
  if (/insufficient_aal|AAL2/i.test(t)) return 'برای تغییر رمز، کد Google Authenticator لازم است؛ آن را وارد کنید'
  if (/same_password|different from the old/i.test(t)) return 'رمز تازه باید با رمز قبلی متفاوت باشد'
  if (/weak|short|at least/i.test(t)) return 'این رمز ساده یا کوتاه است؛ دست‌کم ۸ نویسه با حرف و عدد انتخاب کنید'
  if (/longer than|72/i.test(t)) return 'رمز خیلی بلند است؛ کوتاه‌تر بنویسید'
  if (/rate|too many|429/i.test(t)) return 'تلاش‌ها زیاد شد؛ چند دقیقه بعد دوباره امتحان کنید'
  if (/session|jwt|token|403/i.test(t)) return 'نشست شما بسته شده است؛ خارج شوید و دوباره وارد شوید'
  if (/failed to fetch|network|load failed/i.test(t)) return 'ارتباط با سرور برقرار نشد؛ اینترنت را ببینید و دوباره تلاش کنید'
  return `ثبت رمز انجام نشد؛ این کد را به مدیر سامانه بدهید: ${e.code || e.status || 'نامشخص'}`
}

/** start setting up Google Authenticator: a QR code (SVG) and the secret to type in by hand */
export async function enrollTotp(): Promise<{ id: string; qr: string; secret: string }> {
  // an unfinished set-up from before is removed first (only one authenticator per person)
  const { data: list } = await supabase.auth.mfa.listFactors()
  for (const f of list?.all ?? []) if (f.factor_type === 'totp' && f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id })
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `farin-${Date.now()}`, issuer: 'Farin' })
  if (error || !data) throw new Error(explain(error?.message ?? 'enroll_failed'))
  return { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret }
}

/** the six digits of the app: confirms a new set-up, or passes the second step for `purpose` */
export async function verifyTotp(factorId: string, code: string, purpose?: Purpose): Promise<void> {
  // the server insists the challenge and the answer come from the same internet address; a network that switches
  // addresses between two requests (some mobile networks, proxies) gets a few quiet retries
  let error: { message: string; code?: string } | null = null
  for (let i = 0; i < 3; i++) {
    ;({ error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: digits(code) }))
    if (!error || !/ip_address_mismatch|IP addresses mismatch/i.test(`${error.code ?? ''} ${error.message}`)) break
  }
  if (error) throw new Error(explain(`${error.code ?? ''} ${error.message}`))
  if (purpose) await supabase.rpc('sec_mark_totp', { p_purpose: purpose })
}

export async function removeTotp(factorId: string): Promise<void> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId })
  if (error) throw new Error(explain(error.message))
}

export async function smsSend(purpose: Purpose): Promise<string> {
  const { data, error } = await supabase.functions.invoke('sms', { body: { action: 'otp', purpose } })
  const err = (data as { error?: string; retryIn?: number } | null)?.error ?? (error ? await bodyError(error) : null)
  if (err) throw new Error(explain(err, (data as { retryIn?: number } | null)?.retryIn))
  return (data as { phone?: string }).phone ?? ''
}

export async function smsVerify(purpose: Purpose, code: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke('sms', { body: { action: 'verify', purpose, code: digits(code) } })
  const err = (data as { error?: string } | null)?.error ?? (error ? await bodyError(error) : null)
  if (err) throw new Error(explain(err))
}

export const digits = (s: string) => s.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/\D/g, '').slice(0, 6)

async function bodyError(e: unknown): Promise<string> {
  const ctx = (e as { context?: Response }).context
  try { const b = ctx ? await ctx.json() : null; return (b as { error?: string } | null)?.error ?? 'request_failed' } catch { return (e as Error)?.message ?? 'request_failed' }
}

export function explain(code: string, retryIn?: number): string {
  const m: Record<string, string> = {
    wait: `برای کد تازه ${retryIn ? `${retryIn.toLocaleString('fa-IR')} ثانیهٔ دیگر` : 'یک دقیقه'} صبر کنید`,
    too_many: 'در یک ساعت گذشته کد زیادی درخواست شده؛ کمی بعد دوباره تلاش کنید',
    no_phone: 'شمارهٔ همراه شما در پروفایل ثبت نشده است',
    sms_otp_off: 'ارسال کد با پیامک خاموش است',
    sms_disabled: 'پنل پیامک خاموش است',
    sms_key_missing: 'کلید پنل پیامک روی سرور ثبت نشده است',
    sms_cap_reached: 'سقف پیامک این ماه پر شده است',
    sms_send_failed: 'پنل پیامک پیام را نپذیرفت؛ جزئیات در سابقهٔ پیامک‌ها',
    expired: 'کد منقضی شده یا درخواست نشده؛ کد تازه بگیرید',
    too_many_tries: 'تعداد تلاش‌ها زیاد شد؛ کد تازه بگیرید',
    wrong_code: 'کد درست نیست',
    bad_phone: 'شماره همراه معتبر نیست',
    forbidden: 'این کار فقط برای ادمین سامانه است',
  }
  if (m[code]) return m[code]
  if (/ip_address_mismatch|IP addresses mismatch/i.test(code)) return 'نشانی اینترنت شما در میانهٔ تأیید عوض شد (فیلترشکن یا شبکهٔ همراه)؛ کد تازه را دوباره وارد کنید'
  if (/mfa_verification_failed|invalid totp|invalid code|code.*invalid/i.test(code)) return 'کد شش‌رقمی درست نیست؛ کد تازهٔ برنامه را وارد کنید'
  if (/mfa.*disabled|enroll.*not enabled|not enabled/i.test(code)) return 'ورود دومرحله‌ای با Google Authenticator روی سرور فعال نیست'
  if (/expired/i.test(code)) return 'زمان کد گذشت؛ کد تازه را وارد کنید'
  return 'انجام نشد؛ دوباره تلاش کنید'
}
