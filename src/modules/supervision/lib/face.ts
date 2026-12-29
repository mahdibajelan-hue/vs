/**
 * The phone's side of the face check: it watches the camera, tells the person what to do and takes the pictures at the
 * right moment. Who the person is, is decided on the server (edge function sv-face) from the pictures themselves.
 */
import { SUPABASE_URL } from '../../../lib/runtimeConfig'
import { reachable } from '../../../lib/storageLink'
import { supabase } from '../../../lib/supabaseClient'
import { brightness, findFaces, isFront, moved, openSession, type Face, type Move } from '../../../../supabase/functions/sv-face/faceCore.ts'

export type { Move }
export type FaceResult = 'match' | 'unsure' | 'mismatch' | 'not_live' | 'unchecked'
export type EnrollFrames = Record<'front' | Move, string>

const file = (f: string) => new URL(`${import.meta.env.BASE_URL}face/${f}`, window.location.href).href

async function ask<T>(fn: string, body: Record<string, unknown> | Blob): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body })
  if (!error) return data as T
  let code = 'network', missing: string[] | undefined
  try { const c = (error as { context?: Response }).context; if (c && typeof c.json === 'function') { const j = (await c.json()) as { error?: string; missing?: string[] }; code = j.error ?? 'server'; missing = j.missing } } catch { code = 'server' }
  throw Object.assign(new Error(code), { missing })
}
/** the server's engine files come from the app itself; the first browser that finds them missing hands them over */
async function giveEngine(files: string[]) {
  for (const f of files) { const r = await fetch(file(f)); if (!r.ok) throw new Error('engine_missing'); await ask(`sv-face?engine=${f}`, new Blob([await r.arrayBuffer()], { type: 'application/octet-stream' })) }
}
export async function readyEngine(): Promise<void> {
  const { missing } = await ask<{ missing: string[] }>('sv-face', { action: 'engine' })
  if (missing.length) await giveEngine(missing)
}
async function withEngine<T>(body: Record<string, unknown>): Promise<T> {
  try { return await ask<T>('sv-face', body) } catch (e) {
    const m = (e as { missing?: string[] }).missing
    if ((e as Error).message !== 'engine_missing' || !m?.length) throw e
    await giveEngine(m)
    return ask<T>('sv-face', body)
  }
}
export const startCheck = (personId: string) => ask<{ checkId: string; moves: Move[] }>('sv-face', { action: 'start', personId })
export const sendCheck = (personId: string, checkId: string, frames: string[]) => withEngine<{ result: FaceResult; tries: number }>({ action: 'check', personId, checkId, frames })
export const sendEnroll = (personId: string, frames: EnrollFrames, consentText: string) => withEngine<{ status: string }>({ action: 'enroll', personId, consent: true, consentText, frames })
export type FacePhotos = Record<'taken' | 'front' | 'right' | 'left' | 'near', string | null>
export async function facePhotos(x: { faceId?: string; checkId?: string }): Promise<FacePhotos> {
  const p = await ask<FacePhotos>('sv-face', { action: 'photos', ...x })
  return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, reachable(v, SUPABASE_URL)])) as FacePhotos
}

/* ── watching the camera */
export interface Seen { faces: Face[]; light: number }
type Watch = (img: ImageData) => Promise<Seen>
let watcher: Promise<Watch> | null = null
/** the face finder of the phone (about 3 MB the first time, then from the browser's own store) */
export function loadWatcher(): Promise<Watch> {
  watcher ??= (async () => {
    const [ort, wasm, model] = await Promise.all([import(/* @vite-ignore */ file('ort.js')), ...['ort.wasm', 'detect.onnx'].map(async (f) => { const r = await fetch(file(f)); if (!r.ok) throw new Error('no_engine'); return r.arrayBuffer() })])
    const finder = await openSession(ort, wasm as ArrayBuffer, new Uint8Array(model as ArrayBuffer))
    return async (img: ImageData) => { const faces = await findFaces(ort, finder, img, 320); return { faces, light: faces[0] ? brightness(img, faces[0]) : 128 } }
  })().catch((e) => { watcher = null; throw e })
  return watcher
}
export type Hint = 'none' | 'two' | 'far' | 'dark' | 'front' | 'close' | 'move' | 'good'
/** is this the moment to take the picture of this step, and if not, what is wrong */
export function judge(s: Seen, width: number, height: number, step: 'front' | Move, front: Face | null): Hint {
  const f = s.faces[0]
  if (!f) return 'none'
  if (s.faces[1] && s.faces[1].w > f.w * 0.6) return 'two'
  if (f.w < Math.min(width, height) * 0.27 || f.w < 80) return 'far'
  if (s.light < 55) return 'dark'
  if (step === 'front') return !isFront(f) ? 'front' : f.w > Math.min(width, height) * 0.6 ? 'close' : 'good'
  return front && moved(front, f, step) ? 'good' : 'move'
}

const ERR: Record<string, string> = {
  camera_denied: 'اجازهٔ دوربین داده نشده است. روی آیکون کنار نشانی سایت بزنید، «Camera / دوربین» را روی «اجازه» بگذارید و دوباره امتحان کنید.',
  camera_missing: 'دوربین این گوشی در دسترس نیست. برنامهٔ دیگری را که از دوربین استفاده می‌کند ببندید؛ اگر صفحه داخل برنامهٔ دیگری باز است، آن را در Chrome یا Safari باز کنید.',
  no_face: 'در یکی از عکس‌ها چهره‌ای دیده نشد؛ صورتتان را کامل داخل دایره بگیرید.',
  two_faces: 'چهرهٔ دیگری هم در عکس است؛ تنها جلوی دوربین باشید.',
  dark: 'نور کم است؛ رو به نور بایستید.',
  not_front: 'در عکس نخست باید روبه‌رو نگاه کنید.',
  not_live: 'حرکت خواسته‌شده درست دیده نشد؛ آرام و کمی بیشتر انجامش دهید.',
  not_same: 'چهرهٔ عکس‌ها یکی نبود؛ همهٔ مراحل را خودتان انجام دهید.',
  bad_picture: 'یکی از عکس‌ها درست گرفته نشد؛ دوباره امتحان کنید.',
  too_many: 'تعداد تلاش‌ها زیاد شد؛ ده دقیقهٔ دیگر امتحان کنید.',
  expired: 'زمان این بررسی گذشت؛ دوباره امتحان کنید.',
  no_face_recorded: 'هنوز چهره‌ای برای شما ثبت نشده است.',
  not_linked: 'حساب شما به نفری در این پروژه وصل نیست.',
  unauthorized: 'نشست شما پایان یافته است؛ یک بار خارج و دوباره وارد شوید.',
  network: 'ارتباط با سرور برقرار نشد. اینترنت را بررسی کنید و دوباره بزنید.',
}
export const faceError = (e: unknown): string => ERR[(e as Error)?.message] ?? 'بررسی چهره انجام نشد؛ چند لحظه بعد دوباره امتحان کنید.'

export const CONSENT = 'می‌پذیرم سامانه چند عکس از چهرهٔ من بگیرد و از آن‌ها الگوی عددی چهره بسازد تا هنگام ثبت ورود و خروج معلوم شود خودم پای گوشی هستم. این عکس‌ها فقط روی سرور خود سامانه می‌ماند و تنها سرپرست نظارت، مدیر پروژه و مدیر سامانه آن‌ها را می‌بینند. عکس هر ورود و خروج پس از ۶۰ روز پاک می‌شود و با پایان همکاری، الگو و عکس‌های چهره حذف می‌شود. اگر نپذیرم، سرپرست حضور مرا دستی ثبت می‌کند.'
