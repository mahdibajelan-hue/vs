/**
 * Identity assurance levels (supabase/esign/002, 006).
 *
 *   1 — basic: a proven way to reach the person (phone or Bale)
 *   2 — signing: + national id and birth date, two-step verification, the signing commitment, a signature sample
 *   3 — financial: + identity checked in person (one year), with the authenticator the person had at that time
 *
 * The level is computed by the database from those records; this file only reads it and walks the person through it.
 */
import { supabase } from './supabaseClient'
import { explainEsign } from './esign'

export type StepKey = 'contact' | 'identity' | 'two_step' | 'commitment' | 'signature' | 'in_person'
export interface LevelStep { key: StepKey; level: 1 | 2 | 3; done: boolean; totp?: boolean; otp?: boolean; changed?: boolean; at?: string | null; expires_at?: string | null; by?: string | null }
export interface LevelDetail {
  user_id: string; name: string; level: 0 | 1 | 2 | 3; required: 1 | 2 | 3; ok: boolean; suspended: boolean
  steps: LevelStep[]; positions: { title: string; level: number }[]; override: { level: number; reason: string } | null
  financial: { project: string; project_id: string | null }[]
  officer?: boolean; email?: string; position?: string
}

export const LEVELS: Record<1 | 2 | 3, { fa: string; short: string; can: string[] }> = {
  1: { fa: 'سطح ۱ — پایه', short: 'پایه', can: ['دیدن داشبوردها و گرفتن گزارش', 'جلسات من و پاسخ به دعوت‌ها'] },
  2: { fa: 'سطح ۲ — امضای عادی', short: 'امضای عادی', can: ['امضای صورت‌جلسات', 'امضای صورت‌جلسات کارگاهی و فرم‌های نظارتی'] },
  3: { fa: 'سطح ۳ — امضای مالی', short: 'امضای مالی', can: ['امضای صورت‌وضعیت‌ها و اسناد مالی', 'هر امضا با پذیرش تعهدنامه و کد یک‌بارمصرف'] },
}

export const STEP_FA: Record<StepKey, { title: string; why: string }> = {
  contact: { title: 'تأیید شمارهٔ همراه یا بله', why: 'راهی مطمئن برای رساندن کدها و پیام‌ها به خود شما' },
  identity: { title: 'کد ملی و تاریخ تولد', why: 'با پروندهٔ پرسنلی شما تطبیق داده می‌شود' },
  two_step: { title: 'ورود دومرحله‌ای', why: 'Google Authenticator یا کد پیامکی؛ رمز تنها کافی نیست' },
  commitment: { title: 'تعهدنامهٔ امضای الکترونیکی', why: 'پذیرش اینکه امضای شما در سامانه همان امضای شماست' },
  signature: { title: 'نمونهٔ امضا', why: 'روی برگهٔ اسنادی که تأیید می‌کنید نقش می‌بندد' },
  in_person: { title: 'تأیید حضوری هویت', why: 'امور اداری طرح یا مجری طرح کارت ملی را با خود شما تطبیق می‌دهد (اعتبار یک‌ساله؛ با عوض شدن Google Authenticator دوباره لازم است)' },
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(explainEsign(error.message))
  return data as T
}
export const myLevel = () => rpc<LevelDetail | null>('esg_my_level')
export const levelBoard = () => rpc<LevelDetail[]>('esg_level_board')
export const verifyIdentity = (user: string, note: string) => rpc<{ devices_activated: number; level: number }>('esg_verify_identity', { p_user: user, p_note: note })
export const setRequiredLevel = (user: string, level: number | null, reason: string) => rpc<void>('esg_set_required_level', { p_user: user, p_level: level, p_reason: reason })
export const setFinancial = (user: string, project: string | null, grant: boolean, note: string) => rpc<void>('esg_set_financial', { p_user: user, p_project: project, p_grant: grant, p_note: note })

// ── the phone key of «ورود و خروج من» (a financial signature uses a one-time code instead: supabase/esign/006) ────────
/** an iPad's browser calls itself a Mac; the touch screen tells it apart */
const isTablet = () => /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1
/** is the page open on a phone or tablet? there its own fingerprint or face confirms; on a computer the phone is called by a QR code */
export const onPhoneNow = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent) || isTablet()

/**
 * Does this phone say it can keep a key right now? An iPhone answers no when no password app is on or iCloud Keychain is
 * off, and some iOS versions answer no in browsers other than Safari although it works. So a no only shows the guide;
 * the button stays, and iOS itself offers to turn the Keychain on.
 */
export async function keyStoreReady(): Promise<boolean> {
  if (!onPhoneNow()) return true
  try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable() } catch { return true }
}
