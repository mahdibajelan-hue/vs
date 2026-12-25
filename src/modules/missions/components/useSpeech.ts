import { useCallback, useEffect, useRef, useState } from 'react'
import { dictation, type SpeechRec } from '../lib/dictation'
import { transcribeViaGateway } from '../ai/gatewayProvider'
import { blobToWavBase64 } from '../lib/wav'
import { cutter } from '../lib/cutter'

type SpeechCtor = new () => SpeechRec

function nativeCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

const ANDROID = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
const canRecord = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'
/** a safety stop for a forgotten microphone: about half an hour of speech */
const MAX_TOTAL_BYTES = 30_000_000

export type VoiceState = 'idle' | 'listening' | 'transcribing'

export interface VoiceInput {
  /** A usable voice path exists (browser recogniser, or recording + server transcription). */
  supported: boolean
  /** Why voice is unavailable, in Persian, when it is. */
  unsupportedReason: string
  state: VoiceState
  listening: boolean
  error: string
  start: () => void
  stop: () => void
  /** pieces of the talk that are being written down now */
  pending: number
  /** set when a piece could not be written: it is kept, and this tries it again */
  again: (() => void) | null
}
export interface VoiceOptions { /** names and the words before, for a better spelling */ hint?: () => string; /** the part of the app that pays for it */ place?: string }

/**
 * Persian voice input with two independent paths:
 *
 *  1. Record → cut in the pauses (lib/cutter) → 16 kHz WAV → `mission-ai` (the server's own model). The text of each piece appears a moment after the
 *     pause. It does not hang on Google's recogniser, which many networks here cut off in the middle of a talk; a piece that fails is tried again and kept.
 *  2. The browser's own recogniser (Web Speech API), where the server has no model that hears, the person has no access to it, or it does not answer.
 *
 * `cloudAvailable` comes from the AI status.
 */
export function useSpeech(onText: (finalChunk: string, interim: string) => void, cloudAvailable: boolean, options: VoiceOptions = {}): VoiceInput {
  const [state, setState] = useState<VoiceState>('idle')
  const [error, setError] = useState('')
  const recRef = useRef<{ stop: () => void } | null>(null)
  const mediaRef = useRef<{ rec: MediaRecorder; stream: MediaStream; chunks: Blob[]; timer: number; close: () => void } | null>(null)
  const nativeBroken = useRef(false), cloudBroken = useRef(false), failed = useRef<Blob[]>([]), opt = useRef(options), native0 = useRef<() => void>(() => undefined)
  opt.current = options
  const [pending, setPending] = useState(0), [kept, setKept] = useState(0)
  /** closes the piece that is being recorded */
  const lastRef = useRef<(() => void) | null>(null)
  /** the user has pressed the microphone and not yet stopped: the recording goes on segment by segment */
  const wantRef = useRef(false)
  const cb = useRef(onText)
  cb.current = onText

  const native = nativeCtor() !== null && !nativeBroken.current
  const cloud = cloudAvailable && canRecord() && !cloudBroken.current
  const secure = typeof window === 'undefined' || window.isSecureContext
  const supported = secure && (native || cloud)
  const unsupportedReason = !secure
    ? 'میکروفون فقط روی نشانی امن (https) کار می‌کند.'
    : !native && !canRecord()
      ? 'این مرورگر به میکروفون دسترسی ندارد. از دکمه میکروفون روی صفحه‌کلید گوشی (دیکته) استفاده کنید.'
      : !native && !cloudAvailable
        ? 'تبدیل گفتار این مرورگر پشتیبانی نمی‌شود و سرویس تبدیل صدا فعال نیست. از دکمه میکروفون روی صفحه‌کلید گوشی (دیکته) استفاده کنید.'
        : ''

  const stopMedia = useCallback(() => {
    const m = mediaRef.current
    if (!m) return
    window.clearInterval(m.timer)
    if (m.rec.state !== 'inactive') lastRef.current?.()
  }, [])

  /** One recorded piece into text. Pieces are queued, so their text arrives in the order spoken. True: written, or nothing was said in it. */
  const transcribe = useCallback(async (blob: Blob): Promise<boolean> => {
    if (blob.size < 1500) return true
    let base64 = ''
    try { base64 = (await blobToWavBase64(blob)).base64 } catch (e) { setError(`پردازش صدای ضبط‌شده در این مرورگر ممکن نبود (${(e instanceof Error ? e.message : String(e)).slice(0, 120)}). متن را تایپ کنید.`); return true }
    for (let i = 1; ; i++) {
      try {
        const text = await transcribeViaGateway(base64, { hint: opt.current.hint?.(), place: opt.current.place })
        if (text) cb.current(text, '')
        return true
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e), limit = /سهم امروز|سقف مصرف|فعال نیست/.exec(why)
        if (!limit && i < 3) { await new Promise((ok) => setTimeout(ok, i * 1500)); continue }
        failed.current.push(blob); setKept(failed.current.length)
        setError(limit ? why.replace(/^\w+: /, '').slice(0, 200) : 'بخشی از گفتار نوشته نشد، ولی صدای آن نگه داشته شده است.')
        return false
      }
    }
  }, [])

  const startCloud = useCallback(async () => {
    setError('')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    } catch (e) {
      setState('idle')
      const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError')
      setError(denied ? 'دسترسی به میکروفون مجاز نشد. در تنظیمات مرورگر اجازه میکروفون را فعال کنید.' : 'میکروفون در دسترس نیست.')
      return
    }
    wantRef.current = true
    let queue: Promise<void> = Promise.resolve(), total = 0, wrote = false, sent = 0
    // how loud it is, to find the pauses
    let ctx: AudioContext | null = null, ear: AnalyserNode | null = null
    try { ctx = new AudioContext(); void ctx.resume(); ear = ctx.createAnalyser(); ear.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(ear) } catch { ear = null }
    const wave = new Float32Array(1024), level = () => { if (!ear || ctx?.state !== 'running') return null; ear.getFloatTimeDomainData(wave); let x = 0; for (const v of wave) x += v * v; return Math.sqrt(x / wave.length) }
    const cuts = cutter(Date.now())
    /** the server does not answer at all: the talk goes on with the browser's recogniser, and what was said is kept */
    const giveUp = () => {
      if (wrote || !wantRef.current || !nativeCtor() || nativeBroken.current) return
      cloudBroken.current = true; wantRef.current = false; stopMedia(); native0.current()
      setError('سرویس تبدیل صدا پاسخ نداد؛ تایپ صوتی با تشخیص گفتار مرورگر ادامه دارد.')
    }
    // the talk is cut into pieces on the same microphone stream: the next piece starts before this one is closed, so no word falls between
    const begin = () => {
      const rec = new MediaRecorder(stream), chunks: Blob[] = []; let use = true
      rec.ondataavailable = (e) => { if (e.data.size) { chunks.push(e.data); total += e.data.size } }
      rec.onstop = () => {
        const last = mediaRef.current?.rec === rec
        if (last) { mediaRef.current?.close(); mediaRef.current = null; if (!cloudBroken.current) setState('transcribing') }
        if (use) { sent++; setPending((n) => n + 1); queue = queue.then(() => transcribe(new Blob(chunks, { type: rec.mimeType || 'audio/mp4' }))).then((ok) => { setPending((n) => n - 1); if (ok) wrote = true; else giveUp() }) }
        if (last && !cloudBroken.current) void queue.then(() => { setState((x) => (x === 'transcribing' ? 'idle' : x)); if (!sent) setError('صدایی شنیده نشد؛ نزدیک‌تر به میکروفون صحبت کنید.') })
      }
      const end = (keep: boolean) => { use = keep; if (rec.state !== 'inactive') rec.stop() }
      const timer = window.setInterval(() => {
        if (!wantRef.current || rec.state === 'inactive') return
        const what = cuts.feed(level(), Date.now())
        if (!what) return
        window.clearInterval(timer)
        if (total < MAX_TOTAL_BYTES) begin(); else wantRef.current = false
        cuts.begin(Date.now()); end(what === 'cut')
      }, 60)
      mediaRef.current = { rec, stream, chunks, timer, close: () => { window.clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); void ctx?.close().catch(() => undefined) } }
      rec.addEventListener('stop', () => window.clearInterval(timer))
      lastRef.current = () => end(cuts.voiced())
      rec.start()
    }
    // a microphone that is taken away (a call, a cable) ends the talk; what was said is written
    stream.getAudioTracks()[0]?.addEventListener('ended', () => { wantRef.current = false; lastRef.current?.() })
    begin()
    setState('listening')
  }, [transcribe, stopMedia])
  const again = useCallback(() => {
    const list = failed.current.splice(0); setKept(0); setError(''); cloudBroken.current = false; setPending((n) => n + list.length)
    void (async () => { for (const b of list) { await transcribe(b); setPending((n) => n - 1) } })()
  }, [transcribe])

  const startNative = useCallback(() => {
    const C = nativeCtor()
    if (!C) return
    setError(''); setState('listening')
    recRef.current = dictation({
      // Chrome on Android repeats earlier words in continuous mode; there each sentence is its own session
      make: () => new C(), continuous: !ANDROID, onText: (settled, part) => cb.current(settled, part),
      onEnd: (why, heard) => {
        recRef.current = null
        setState((s) => (s === 'listening' ? 'idle' : s))
        if (!why) return
        if (why === 'not-allowed') { setError('دسترسی به میکروفون مجاز نشد. در تنظیمات مرورگر اجازه میکروفون را فعال کنید.'); return }
        if (heard) { setError('تایپ صوتی قطع شد؛ هرچه گفته بودید نوشته شده است. اینترنت را ببینید و دوباره روی میکروفون بزنید.'); return }
        // the recogniser is of no use here (network, service-not-allowed, language-not-supported, audio-capture …):
        // record and let the server write it down, for this and later presses
        nativeBroken.current = true
        if (cloud) { setError('تشخیص گفتار مرورگر کار نکرد؛ در حال استفاده از سرویس تبدیل صدا…'); void startCloud() }
        else setError(why === 'no-speech' ? 'صدایی شنیده نشد؛ دوباره تلاش کنید.' : 'تشخیص گفتار مرورگر کار نکرد. از دیکته صفحه‌کلید گوشی استفاده کنید.')
        if (why === 'no-speech' && !cloud) nativeBroken.current = false
      },
    })
  }, [cloud, startCloud])
  native0.current = startNative

  const start = useCallback(() => {
    if (state !== 'idle') return
    if (cloud) void startCloud()
    else if (nativeCtor() && !nativeBroken.current) startNative()
  }, [state, startNative, startCloud, cloud])

  const stop = useCallback(() => {
    wantRef.current = false
    recRef.current?.stop()
    stopMedia()
  }, [stopMedia])

  useEffect(
    () => () => {
      wantRef.current = false
      recRef.current?.stop()
      const m = mediaRef.current
      if (m) {
        m.close()
      }
    },
    [],
  )

  return { supported, unsupportedReason, state, listening: state === 'listening', error, start, stop, pending, again: kept > 0 && state === 'idle' && pending === 0 ? again : null }
}
