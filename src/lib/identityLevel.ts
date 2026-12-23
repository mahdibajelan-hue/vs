/**
 * Identity assurance levels (supabase/esign/002) and the device key (WebAuthn) of financial signatures.
 *
 *   1 — basic: a proven way to reach the person (phone or Bale)
 *   2 — signing: + national id and birth date, two-step verification, the signing commitment, a signature sample
 *   3 — financial: + an active device key (fingerprint / Face ID) and identity checked in person (one year)
 *
 * The level is computed by the database from those records; this file only reads it and walks the person through it.
 */
import { supabase } from './supabaseClient'
import { explainEsign } from './esign'

export type StepKey = 'contact' | 'identity' | 'two_step' | 'commitment' | 'signature' | 'device' | 'in_person'
export interface LevelStep { key: StepKey; level: 1 | 2 | 3; done: boolean; totp?: boolean; otp?: boolean; active?: number; pending?: number; at?: string | null; expires_at?: string | null; by?: string | null }
export interface DeviceRow { id: string; label: string; kind?: 'phone' | 'computer'; status: 'pending' | 'active'; registered_at: string; activated_at: string | null; last_used_at: string | null }
export interface LevelDetail {
  user_id: string; name: string; level: 0 | 1 | 2 | 3; required: 1 | 2 | 3; ok: boolean; suspended: boolean
  steps: LevelStep[]; positions: { title: string; level: number }[]; override: { level: number; reason: string } | null
  financial: { project: string; project_id: string | null }[]; devices: DeviceRow[]
  officer?: boolean; email?: string; position?: string
}

export const LEVELS: Record<1 | 2 | 3, { fa: string; short: string; can: string[] }> = {
  1: { fa: 'سطح ۱ — پایه', short: 'پایه', can: ['دیدن داشبوردها و گرفتن گزارش', 'جلسات من و پاسخ به دعوت‌ها'] },
  2: { fa: 'سطح ۲ — امضای عادی', short: 'امضای عادی', can: ['امضای صورت‌جلسات', 'امضای صورت‌جلسات کارگاهی و فرم‌های نظارتی'] },
  3: { fa: 'سطح ۳ — امضای مالی', short: 'امضای مالی', can: ['امضای صورت‌وضعیت‌ها و اسناد مالی', 'تأیید هر امضا با اثر انگشت یا چهره روی گوشی خودتان'] },
}

export const STEP_FA: Record<StepKey, { title: string; why: string }> = {
  contact: { title: 'تأیید شمارهٔ همراه یا بله', why: 'راهی مطمئن برای رساندن کدها و پیام‌ها به خود شما' },
  identity: { title: 'کد ملی و تاریخ تولد', why: 'با پروندهٔ پرسنلی شما تطبیق داده می‌شود' },
  two_step: { title: 'ورود دومرحله‌ای', why: 'Google Authenticator یا کد پیامکی؛ رمز تنها کافی نیست' },
  commitment: { title: 'تعهدنامهٔ امضای الکترونیکی', why: 'پذیرش اینکه امضای شما در سامانه همان امضای شماست' },
  signature: { title: 'نمونهٔ امضا', why: 'روی برگهٔ اسنادی که تأیید می‌کنید نقش می‌بندد' },
  device: { title: 'کلید گوشی یا تبلت', why: 'اثر انگشت یا چهره روی گوشی یا تبلت خودتان؛ هر امضای مالی با آن تأیید می‌شود، نه با رمز رایانه' },
  in_person: { title: 'تأیید حضوری هویت', why: 'امور اداری طرح یا مجری طرح کارت ملی را با خود شما تطبیق می‌دهد (اعتبار یک‌ساله)' },
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(explainEsign(error.message))
  return data as T
}
export const myLevel = () => rpc<LevelDetail | null>('esg_my_level')
export const levelBoard = () => rpc<LevelDetail[]>('esg_level_board')
export const verifyIdentity = (user: string, note: string) => rpc<{ devices_activated: number; level: number }>('esg_verify_identity', { p_user: user, p_note: note })
export const revokeDevice = (id: string, reason: string) => rpc<void>('esg_revoke_device', { p_device: id, p_reason: reason })
export const setRequiredLevel = (user: string, level: number | null, reason: string) => rpc<void>('esg_set_required_level', { p_user: user, p_level: level, p_reason: reason })
export const setFinancial = (user: string, project: string | null, grant: boolean, note: string) => rpc<void>('esg_set_financial', { p_user: user, p_project: project, p_grant: grant, p_note: note })

// ── the device key (WebAuthn) ──────────────────────────────────────────────────────────────────────────────────────
export async function deviceKeySupported(): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !window.PublicKeyCredential || !window.isSecureContext) return false
    // a phone may still be missing a place to keep the key (keyStoreReady); that is a setting, not a lack of support
    if (onPhoneNow()) return true
    // a computer calls the phone: it needs Bluetooth; browsers that cannot tell are given the benefit of the doubt
    const can = await (PublicKeyCredential as unknown as { getClientCapabilities?: () => Promise<Record<string, boolean>> }).getClientCapabilities?.().catch(() => null)
    return can?.hybridTransport !== false
  } catch { return false }
}
const toBytes = (s: string) => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)) }
const toB64 = (buf: ArrayBuffer | null) => { if (!buf) return ''; let s = ''; for (const x of new Uint8Array(buf)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
type Json = Record<string, unknown>
type CredDesc = { id: string; transports?: AuthenticatorTransport[] }
const descs = (list: unknown): PublicKeyCredentialDescriptor[] => ((list ?? []) as CredDesc[]).map((c) => ({ id: toBytes(c.id), type: 'public-key', transports: c.transports }))

/** an iPad's browser calls itself a Mac; the touch screen tells it apart */
const isTablet = () => /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1
/** is the page open on a phone or tablet? there its own fingerprint or face confirms; on a computer the phone is called by a QR code */
export const onPhoneNow = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent) || isTablet()
async function call(action: string, body: Json = {}): Promise<Json> {
  const { data, error } = await supabase.functions.invoke('esign', { body: { action, tablet: isTablet(), ...body } })
  const err = (data as { error?: string } | null)?.error
  if (error || err) {
    let code = err ?? error?.message ?? 'failed'
    try { const ctx = (error as { context?: Response } | null)?.context; if (ctx) code = ((await ctx.json()) as { error?: string }).error ?? code } catch { /* keep */ }
    throw new Error(code)
  }
  return data as Json
}

/**
 * Does this phone say it can keep a key right now? An iPhone answers no when no password app is on or iCloud Keychain is
 * off, and some iOS versions answer no in browsers other than Safari although it works. So a no only shows the guide;
 * the button stays, and iOS itself offers to turn the Keychain on.
 */
export async function keyStoreReady(): Promise<boolean> {
  if (!onPhoneNow()) return true
  try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable() } catch { return true }
}

/** a short, plain name of this device for the lists */
export function deviceLabel(): string {
  const ua = navigator.userAgent
  const m = /\(([^)]+)\)/.exec(ua)?.[1] ?? ''
  const model = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android[^;]*;\s*([^;)]+)/.exec(m)?.[1]?.trim() || (/Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'دستگاه')
  const browser = /EdgA?\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ''
  return [model, browser].filter(Boolean).join(' · ').slice(0, 80)
}

/** registers this device's key for the signed-in person (pending until the officer activates it in person) */
type Hinted<T> = T & { hints?: string[] }
export async function registerDeviceKey(): Promise<{ status: string }> {
  const o = await call('pk_register_options')
  const user = o.user as { id: string; name: string; displayName: string }
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: toBytes(String(o.challenge)), rp: o.rp as PublicKeyCredentialRpEntity,
      user: { id: toBytes(user.id), name: user.name, displayName: user.displayName },
      pubKeyCredParams: o.pubKeyCredParams as PublicKeyCredentialParameters[], timeout: o.timeout as number, attestation: 'none',
      excludeCredentials: descs(o.excludeCredentials), authenticatorSelection: o.authenticatorSelection as AuthenticatorSelectionCriteria, hints: o.hints as string[] | undefined,
    } as Hinted<PublicKeyCredentialCreationOptions>,
  }) as PublicKeyCredential | null
  if (!cred) throw new Error('cancelled')
  const r = cred.response as AuthenticatorAttestationResponse
  const response = {
    id: cred.id, rawId: toB64(cred.rawId), type: cred.type, authenticatorAttachment: cred.authenticatorAttachment ?? undefined, clientExtensionResults: cred.getClientExtensionResults(),
    response: { clientDataJSON: toB64(r.clientDataJSON), attestationObject: toB64(r.attestationObject), transports: typeof r.getTransports === 'function' ? r.getTransports() : [] },
  }
  return call('pk_register_verify', { response, label: onPhoneNow() ? deviceLabel() : 'گوشی یا تبلت (ثبت با QR)' }) as Promise<{ status: string }>
}

/** the second step of a financial signature: this device signs a fresh challenge after fingerprint / face */
export async function deviceKeyStepUp(): Promise<void> {
  const o = await call('pk_sign_options')
  const cred = await navigator.credentials.get({
    publicKey: { challenge: toBytes(String(o.challenge)), rpId: o.rpId as string, timeout: o.timeout as number, userVerification: 'required', allowCredentials: descs(o.allowCredentials), hints: o.hints as string[] | undefined } as Hinted<PublicKeyCredentialRequestOptions>,
  }) as PublicKeyCredential | null
  if (!cred) throw new Error('cancelled')
  const r = cred.response as AuthenticatorAssertionResponse
  const response = {
    id: cred.id, rawId: toB64(cred.rawId), type: cred.type, authenticatorAttachment: cred.authenticatorAttachment ?? undefined, clientExtensionResults: cred.getClientExtensionResults(),
    response: { clientDataJSON: toB64(r.clientDataJSON), authenticatorData: toB64(r.authenticatorData), signature: toB64(r.signature), userHandle: r.userHandle ? toB64(r.userHandle) : undefined },
  }
  await call('pk_sign_verify', { response })
}

const DEV_ERR: Record<string, string> = {
  cancelled: 'تأیید با اثر انگشت یا چهره انجام نشد. دوباره بزنید و تأیید را کامل کنید.',
  NotAllowedError: 'تأیید انجام نشد یا زمانش گذشت. اگر با رایانه امضا می‌کنید: بلوتوث رایانه و گوشی روشن باشد، گوشی نزدیک رایانه و به اینترنت وصل باشد و QR را با دوربین همان گوشی ثبت‌شده بخوانید. می‌توانید فرین را روی خود گوشی باز کنید و همان‌جا امضا کنید.',
  phone_required: 'رمز، PIN یا اثر انگشت رایانه پذیرفته نیست؛ تأیید باید با گوشی یا تبلت خودتان انجام شود.',
  phone_not_registered: 'کلیدی که برای شما فعال است مربوط به رایانه است و دیگر پذیرفته نمی‌شود. از «حساب من ← احراز هویت من» گوشی خود را ثبت کنید و آن را حضوری فعال کنید.',
  InvalidStateError: 'این گوشی قبلاً برای شما ثبت شده است.',
  too_many_devices: 'بیش از سه گوشی یا تبلت نمی‌شود ثبت کرد؛ اول یکی از قبلی‌ها را حذف کنید.',
  no_active_device: 'گوشی فعالی برای امضا ندارید؛ از «حساب من ← احراز هویت من» گوشی را ثبت کنید و برای فعال شدن آن به امور اداری طرح مراجعه کنید.',
  device_not_active: 'این گوشی فعال نیست؛ با گوشی‌ای که فعال شده امضا کنید.',
  challenge_expired: 'زمان تأیید گذشت. دوباره بزنید.',
  verify_failed: 'امضای دستگاه تأیید نشد. دوباره امتحان کنید.',
  origin_not_allowed: 'کلید گوشی فقط از نشانی رسمی سامانه ثبت و استفاده می‌شود.',
  already_registered: 'این گوشی قبلاً ثبت شده است.',
  no_session: 'نشست شما شناخته نشد؛ یک بار خارج و دوباره وارد شوید.',
}
export function deviceKeyError(e: unknown, registering = false): string {
  const name = (e as { name?: string })?.name ?? ''
  if (registering && name === 'NotAllowedError') return onPhoneNow() ? 'گوشی ثبت نشد: پنجرهٔ تأیید بسته شد یا زمانش گذشت.' : 'گوشی ثبت نشد. بلوتوث رایانه و گوشی روشن و گوشی به اینترنت وصل باشد؛ یا فرین را روی خود گوشی باز و همان‌جا ثبت کنید.'
  const msg = (e as Error)?.message ?? String(e)
  return DEV_ERR[name] ?? DEV_ERR[msg] ?? Object.entries(DEV_ERR).find(([k]) => msg.includes(k))?.[1] ?? 'ارتباط با سرور برای تأیید با گوشی برقرار نشد. اینترنت را بررسی کنید و دوباره بزنید.'
}
