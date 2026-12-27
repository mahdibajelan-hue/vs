/**
 * Connecting a phone with one tap. The browser of the phone makes a key pair and keeps it in its own store; the private half
 * is made «not extractable», so no page, file or person can copy it to another phone. A check-in signs a fresh challenge
 * with it, silently: nothing from Google, Apple or a fingerprint reader is needed. Clearing the browser's data loses the
 * key, and the phone is then connected again.
 */
import { supabase } from '../../../lib/supabaseClient'
import { installId } from './passkey'

interface Kept { personId: string; key: CryptoKey; credentialId: string }
const DB = 'farin-supervision', STORE = 'phone-keys'

function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((ok, no) => {
    const open = indexedDB.open(DB, 1)
    open.onupgradeneeded = () => { open.result.createObjectStore(STORE, { keyPath: 'personId' }) }
    open.onerror = () => no(new Error('no_storage'))
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction(STORE, mode), r = run(tx.objectStore(STORE))
        tx.oncomplete = () => { db.close(); ok(r.result as T) }
        tx.onerror = tx.onabort = () => { db.close(); no(new Error('no_storage')) }
      } catch { db.close(); no(new Error('no_storage')) }
    }
  })
}
const read = (personId: string) => store<Kept | undefined>('readonly', (s) => s.get(personId)).catch(() => undefined)
/** the name under which this browser is registered as the phone of this person; null = it is not */
export const phoneKeyId = async (personId: string) => (await read(personId))?.credentialId ?? null
export const forgetPhoneKey = (personId: string) => store<void>('readwrite', (s) => s.delete(personId)).catch(() => undefined)

const b64 = (b: ArrayBuffer) => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
const sign = async (key: CryptoKey, personId: string, challenge: string) => b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`farin-sv|${personId}|${challenge}`)))

async function call<T>(action: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('sv-passkey', { body: { action, ...body } })
  if (!error) return data as T
  let code = 'network'
  try { const c = (error as { context?: Response }).context; if (c && typeof c.json === 'function') code = ((await c.json()) as { error?: string }).error ?? 'server' } catch { code = 'server' }
  throw new Error(code)
}

/** the phone's model as the head will recognise it; Android tells the real one only when asked */
export async function phoneName(): Promise<string> {
  const ua = navigator.userAgent
  let model = /iPhone/.test(ua) ? 'آیفون' : /iPad/.test(ua) ? 'آیپد' : /Android[^;)]*;\s*([^;)]+)/.exec(ua)?.[1]?.replace(/\s*Build\/.*$/, '').trim() ?? ''
  try { const d = (navigator as unknown as { userAgentData?: { getHighEntropyValues: (k: string[]) => Promise<{ model?: string }> } }).userAgentData; const m = (await d?.getHighEntropyValues(['model']))?.model; if (m) model = m } catch { /* the plain name does */ }
  if (!model || model === 'K' || model === 'wv') model = 'گوشی اندروید'
  const browser = /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /EdgA?\/|EdgiOS/.test(ua) ? 'Edge' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : ''
  return [model, browser].filter(Boolean).join(' · ').slice(0, 80)
}

/** makes this phone the person's phone; the first one is active at once, a later one waits for the head of supervision */
const going = new Map<string, Promise<'active' | 'pending'>>()
export function connectPhone(personId: string): Promise<'active' | 'pending'> {
  // two taps, or a check-in while the phone is being connected, are one connection
  let p = going.get(personId)
  if (!p) { p = connect(personId).finally(() => going.delete(personId)); going.set(personId, p) }
  return p
}
async function connect(personId: string): Promise<'active' | 'pending'> {
  if (!window.isSecureContext || !crypto.subtle) throw new Error('not_secure')
  if (!installId()) throw new Error('no_storage')
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']) as CryptoKeyPair
  // the store is tried before the server hears of the key: a private window would lose it
  await store<void>('readwrite', (s) => s.put({ personId: `try:${personId}`, key: pair.privateKey, credentialId: '' }))
  try {
    const { challenge } = await call<{ challenge: string }>('key-options', { personId, for: 'register' })
    const r = await call<{ credentialId: string; status: 'active' | 'pending' }>('key-register', { personId, publicKey: b64(await crypto.subtle.exportKey('spki', pair.publicKey)), signature: await sign(pair.privateKey, personId, challenge), installId: installId(), label: await phoneName() })
    await store<void>('readwrite', (s) => s.put({ personId, key: pair.privateKey, credentialId: r.credentialId } satisfies Kept))
    try { void navigator.storage?.persist?.() } catch { /* asks the browser not to clear it by itself */ }
    return r.status
  } finally { void forgetPhoneKey(`try:${personId}`) }
}

/** the one-use token of a check-in, signed by this phone */
export async function phoneToken(personId: string): Promise<string> {
  const k = await read(personId)
  if (!k) throw new Error('no_key')
  const { challenge, bio } = await call<{ challenge: string; bio?: string | null }>('key-options', { personId, for: 'punch', credentialId: k.credentialId })
  // the fingerprint is asked for where it was added; without it the check-in goes on, marked (or is refused by the server)
  const finger = bio ? await askFinger(bio, challenge).catch(() => undefined) : undefined
  try { return (await call<{ token: string }>('key-verify', { personId, credentialId: k.credentialId, signature: await sign(k.key, personId, challenge), installId: installId(), bio: finger })).token } catch (e) {
    if ((e as Error).message === 'device_revoked') await forgetPhoneKey(personId)
    throw e
  }
}

/* ── the phone's own lock (fingerprint, face, or its PIN) as a second key of the connected phone */
const bytes = (s: string) => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)) }
async function askFinger(id: string, challenge: string) {
  const c = await navigator.credentials.get({ publicKey: { challenge: bytes(challenge), rpId: location.hostname, allowCredentials: [{ id: bytes(id), type: 'public-key', transports: ['internal'] }], userVerification: 'required', timeout: 60_000 } }) as PublicKeyCredential
  const r = c.response as AuthenticatorAssertionResponse
  return { id: c.id, rawId: b64(c.rawId), type: c.type, clientExtensionResults: {}, response: { clientDataJSON: b64(r.clientDataJSON), authenticatorData: b64(r.authenticatorData), signature: b64(r.signature) } }
}
export async function fingerPossible(): Promise<boolean> {
  try { return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable() } catch { return false }
}
/** adds the fingerprint (or the lock) of this phone to its key */
export async function addFinger(personId: string): Promise<void> {
  const k = await read(personId)
  if (!k) throw new Error('device_revoked')
  type O = { challenge: string; rp: PublicKeyCredentialRpEntity; user: { id: string; name: string; displayName: string }; pubKeyCredParams: PublicKeyCredentialParameters[]; timeout: number; authenticatorSelection: AuthenticatorSelectionCriteria }
  const o = await call<O>('bio-options', { personId, credentialId: k.credentialId })
  let c: PublicKeyCredential | null
  try {
    c = await navigator.credentials.create({ publicKey: { challenge: bytes(o.challenge), rp: o.rp, user: { ...o.user, id: bytes(o.user.id) }, pubKeyCredParams: o.pubKeyCredParams, timeout: o.timeout, attestation: 'none', authenticatorSelection: o.authenticatorSelection } }) as PublicKeyCredential | null
  } catch (e) { throw new Error((e as Error)?.name === 'NotAllowedError' ? 'bio_cancelled' : 'bio_failed', { cause: e }) }
  if (!c) throw new Error('bio_cancelled')
  const r = c.response as AuthenticatorAttestationResponse
  await call('bio-register', { personId, credentialId: k.credentialId, response: { id: c.id, rawId: b64(c.rawId), type: c.type, clientExtensionResults: {}, response: { clientDataJSON: b64(r.clientDataJSON), attestationObject: b64(r.attestationObject), transports: r.getTransports?.() ?? [] } } })
}

const ERR: Record<string, string> = {
  bio_cancelled: 'اثر انگشت یا قفل گوشی تأیید نشد. اگر گوشی قفل صفحه ندارد، اول آن را در تنظیمات گوشی فعال کنید.',
  bio_failed: 'این گوشی یا مرورگر اجازهٔ استفاده از اثر انگشت را نمی‌دهد؛ مشکلی نیست، ثبت حضور بدون آن هم کار می‌کند.',
  origin_not_allowed: 'اثر انگشت برای این نشانی سامانه فعال نشده است؛ به پشتیبانی سامانه بگویید.',
  not_secure: 'سامانه باید با نشانی امن (https) باز شود.',
  no_storage: 'مرورگر اجازهٔ نگهداری کلید گوشی را نمی‌دهد. اگر در حالت ناشناس (Private / Incognito) هستید، سامانه را در پنجرهٔ معمولی باز کنید.',
  device_in_use: 'با این گوشی پیش‌تر حساب همکار دیگری وصل شده است؛ هر نفر باید گوشی خودش را وصل کند. اگر این گوشی واقعاً مال شماست، از سرپرست نظارت بخواهید گوشی قبلی را غیرفعال کند.',
  device_pending: 'این گوشی هنوز منتظر تأیید سرپرست نظارت است.',
  device_revoked: 'اتصال این گوشی برداشته شده است؛ یک بار دیگر «وصل کردن این گوشی» را بزنید.',
  not_linked: 'حساب شما به نفری در این پروژه وصل نیست؛ به سرپرست نظارت بگویید.',
  challenge_expired: 'زمان ارتباط گذشت؛ دوباره بزنید.',
  verify_failed: 'کلید این گوشی پذیرفته نشد؛ گوشی را دوباره وصل کنید.',
  unauthorized: 'نشست شما پایان یافته است؛ یک بار خارج و دوباره وارد شوید.',
  network: 'ارتباط با سرور برقرار نشد. اینترنت را بررسی کنید و دوباره بزنید.',
}
export const phoneError = (e: unknown): string => ERR[(e as Error)?.message] ?? 'سرور پاسخ درستی نداد؛ چند لحظه بعد دوباره بزنید. اگر تکرار شد به پشتیبانی سامانه بگویید.'
