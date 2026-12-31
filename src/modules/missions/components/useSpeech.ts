import { useCallback, useEffect, useRef, useState } from 'react'
import { dictation, type SpeechRec } from '../lib/dictation'
import { transcribeViaGateway } from '../ai/gatewayProvider'
import { blobToSound, type Sound } from '../lib/wav'
import { cutter } from '../lib/cutter'
import { ordered } from '../lib/ordered'
import { chooseEngine, engineFailed, firstEngine, type Engine } from '../lib/voiceEngine'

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
/** the model refused MP3 once: plain recordings from then on */
let noMp3 = false

export type VoiceState = 'idle' | 'listening' | 'transcribing'

export interface VoiceInput {
  /** A usable voice path exists (browser recogniser, or recording + server transcription). */
  supported: boolean
  /** Why voice is unavailable, in Persian, when it is. */
  unsupportedReason: string
  state: VoiceState
  listening: boolean
  error: string
  /** `to`: the box the words belong to; it comes back with every piece of text, however late. Called again with another box while listening, the talk goes on in that one. */
  start: (to?: string) => void
  stop: () => void
  /** pieces of the talk that are being written down now */
  pending: number
  /** set when a piece could not be written: it is kept, and this tries it again */
  again: (() => void) | null
  /** the box that is (or was last) spoken into */
  box: string
  /** who writes the words down now, or will when the microphone is pressed */
  engine: Engine
  /** goes on with the other one, in the same box, and keeps it for this device; null where there is only one */
  swap: (() => void) | null
  /** something that was said is not written yet: wait with saving */
  busy: boolean
}
export interface VoiceOptions { /** names and the words before, for a better spelling */ hint?: (to: string) => string; /** the part of the app that pays for it */ place?: string }

/**
 * Persian voice input with two independent paths:
 *
 *  1. The browser's own recogniser (Web Speech API): the words appear while one speaks, and its Persian is the best to be had. Where its maker cannot be
 *     reached, or it knows no Persian (Apple), the talk goes on by itself on the second path, for some hours (lib/voiceEngine). The person can swap the two.
 *  2. Record → cut in the pauses (lib/cutter) → 16 kHz MP3 → `mission-ai` (the server's own model). The text of each piece appears a moment after the
 *     pause; up to three pieces are on their way at a time and are written in the order spoken. A piece that fails is tried again and kept.
 *
 * `cloudAvailable` comes from the AI status.
 */
export function useSpeech(onText: (finalChunk: string, interim: string, to: string) => void, cloudAvailable: boolean, options: VoiceOptions = {}): VoiceInput {
  const [state, setState] = useState<VoiceState>('idle')
  const [error, setError] = useState('')
  const recRef = useRef<{ stop: () => void } | null>(null)
  const mediaRef = useRef<{ rec: MediaRecorder; stream: MediaStream; chunks: Blob[]; timer: number; close: () => void } | null>(null)
  const nativeBroken = useRef(false), cloudBroken = useRef(false), failed = useRef<{ blob: Blob; to: string }[]>([]), opt = useRef(options), native0 = useRef<(to: string) => void>(() => undefined)
  opt.current = options
  const [engine, setEngine] = useState<Engine | null>(null), goOn = useRef<string | null>(null)
  const [pending, setPending] = useState(0), [kept, setKept] = useState(0), [box, setBox] = useState('')
  const put = useRef(ordered(3)), owed = useRef(0), alive = useRef(true)
  /** the box that is spoken into now */
  const toRef = useRef('')
  /** goes on in another box: ends the piece of this one and begins the next */
  const turnRef = useRef<(() => void) | null>(null)
  /** the browser's recogniser is closing; this box is next */
  const nextRef = useRef<string | null>(null)
  /** counts the presses: a microphone that opens after the person has stopped again is closed at once */
  const press = useRef(0)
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

  const owe = useCallback((n: number) => { owed.current += n; if (alive.current) setPending(owed.current) }, [])
  /** One recorded piece into text. ok: written, or nothing was said in it. */
  const hearPiece = useCallback(async (blob: Blob, to: string, tries: number): Promise<{ ok: boolean; text: string; why?: string; /** the server was asked and wrote nothing */ mute?: boolean }> => {
    if (blob.size < 1500) return { ok: true, text: '' }
    let sound: Sound
    const ready = async () => { sound = await blobToSound(blob, noMp3) }
    try { await ready() } catch (e) { return { ok: true, text: '', why: `پردازش صدای ضبط‌شده در این مرورگر ممکن نبود (${(e instanceof Error ? e.message : String(e)).slice(0, 120)}). متن را تایپ کنید.` } }
    for (let i = 1; ; i++) {
      try { const text = await transcribeViaGateway(sound!, { hint: opt.current.hint?.(to), place: opt.current.place }); return { ok: true, text, mute: !text } } catch (e) {
        const why = e instanceof Error ? e.message : String(e), limit = /سهم امروز|سقف مصرف|فعال نیست/.exec(why)
        if (!limit && sound!.mime === 'audio/mp3' && /\b(400|415|422)\b/.test(why)) { noMp3 = true; await ready(); i--; continue }
        if (!limit && i < tries) { await new Promise((ok) => setTimeout(ok, i * 800)); continue }
        return { ok: false, text: '', why: limit ? why.replace(/^\w+: /, '').slice(0, 200) : `بخشی از گفتار نوشته نشد، ولی صدای آن نگه داشته شده است (${why.replace(/^\w+: /, '').slice(0, 90)}).` }
      }
    }
  }, [])
  /** sends a piece on its way; its text is written after that of the pieces before it, in the box it was spoken into */
  const send = useCallback((blob: Blob, to: string, tries: number, then?: (ok: boolean, mute: boolean) => void) => {
    owe(1)
    void put.current(() => hearPiece(blob, to, tries), (x) => {
      if (!alive.current) return
      if (x.text) cb.current(x.text, '', to)
      if (x.why) setError(x.why)
      if (!x.ok) { failed.current.push({ blob, to }); setKept(failed.current.length) }
      then?.(x.ok, !!x.mute); owe(-1)
      if (!owed.current && !mediaRef.current) setState((v) => (v === 'transcribing' ? 'idle' : v))
    })
  }, [hearPiece, owe])

  const startCloud = useCallback(async (to: string) => {
    const mine = ++press.current
    toRef.current = to; setBox(to); setError(''); setEngine('server')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    } catch (e) {
      setState('idle')
      const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError')
      setError(denied ? 'دسترسی به میکروفون مجاز نشد. در تنظیمات مرورگر اجازه میکروفون را فعال کنید.' : 'میکروفون در دسترس نیست.')
      return
    }
    if (press.current !== mine || !alive.current) { stream.getTracks().forEach((t) => t.stop()); return }
    wantRef.current = true
    let total = 0, wrote = false, sent = 0, mute = 0
    // how loud it is, to find the pauses
    let ctx: AudioContext | null = null, ear: AnalyserNode | null = null
    try { ctx = new AudioContext(); void ctx.resume(); ear = ctx.createAnalyser(); ear.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(ear) } catch { ear = null }
    const wave = new Float32Array(1024), level = () => { if (!ear || ctx?.state !== 'running') return null; ear.getFloatTimeDomainData(wave); let x = 0; for (const v of wave) x += v * v; return Math.sqrt(x / wave.length) }
    const cuts = cutter(Date.now())
    /** the server does not answer at all: the talk goes on with the browser's recogniser, and what was said is kept */
    const giveUp = (why = 'سرویس تبدیل صدا پاسخ نداد؛ تایپ صوتی با تشخیص گفتار مرورگر ادامه دارد.') => {
      if (wrote || !wantRef.current || !nativeCtor() || nativeBroken.current) return
      cloudBroken.current = true; wantRef.current = false; stopMedia(); native0.current(toRef.current)
      setError(why)
    }
    /** speech was sent and nothing came back: said aloud, for to the person it looks as if the microphone were dead */
    const heardNothing = () => {
      if (wrote || ++mute < 2 && wantRef.current) return
      setError('صدای شما به سرور رسید، ولی مدل متنی برای آن ننوشت. با مرورگر بنویسید، یا به مدیر سامانه خبر دهید.')
      giveUp('مدل سرور برای گفتهٔ شما متنی ننوشت؛ تایپ صوتی با تشخیص گفتار مرورگر ادامه دارد. جملهٔ آخر را دوباره بگویید.')
    }
    // the talk is cut into pieces on the same microphone stream: the next piece starts before this one is closed, so no word falls between
    const begin = () => {
      const rec = new MediaRecorder(stream), chunks: Blob[] = [], at = toRef.current; let use = true
      rec.ondataavailable = (e) => { if (e.data.size) { chunks.push(e.data); total += e.data.size } }
      rec.onstop = () => {
        const last = mediaRef.current?.rec === rec
        if (last) { mediaRef.current?.close(); mediaRef.current = null; if (!cloudBroken.current) setState('transcribing') }
        if (use) { sent++; send(new Blob(chunks, { type: rec.mimeType || 'audio/mp4' }), at, wrote ? 3 : 2, (ok, none) => { if (none) heardNothing(); else if (ok) wrote = true; else giveUp() }) }
        if (last && !owed.current) setState((x) => (x === 'transcribing' ? 'idle' : x))
        if (last && !sent && !cloudBroken.current) setError('صدایی شنیده نشد؛ نزدیک‌تر به میکروفون صحبت کنید.')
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
      turnRef.current = () => { if (rec.state === 'inactive') return; const keep = cuts.voiced(); window.clearInterval(timer); begin(); cuts.begin(Date.now()); end(keep) }
      rec.start(); setBox(at)
    }
    // a microphone that is taken away (a call, a cable) ends the talk; what was said is written
    stream.getAudioTracks()[0]?.addEventListener('ended', () => { wantRef.current = false; lastRef.current?.() })
    begin()
    setState('listening')
  }, [send, stopMedia])
  const again = useCallback(() => {
    const list = failed.current.splice(0); setKept(0); setError(''); cloudBroken.current = false
    for (const x of list) send(x.blob, x.to, 3)
  }, [send])

  const startNative = useCallback((to: string) => {
    const C = nativeCtor()
    if (!C) return
    toRef.current = to; setBox(to); setError(''); setState('listening'); setEngine('browser')
    recRef.current = dictation({
      // Chrome on Android repeats earlier words in continuous mode; there each sentence is its own session
      make: () => new C(), continuous: !ANDROID, onText: (settled, part) => { if (alive.current) cb.current(settled, part, to) },
      onEnd: (why, heard) => {
        recRef.current = null
        const next = nextRef.current; nextRef.current = null
        if (!alive.current) return
        if (next !== null && !why) { native0.current(next); return }
        setState((s) => (s === 'listening' ? 'idle' : s))
        if (!why) return
        if (why === 'not-allowed') { setError('دسترسی به میکروفون مجاز نشد. در تنظیمات مرورگر اجازه میکروفون را فعال کنید.'); return }
        // the line to the recogniser broke in the middle: what was heard is written, and the talk goes on through the server
        if (heard && cloud) { nativeBroken.current = true; engineFailed(); void startCloud(to); return }
        if (heard) { setError('تایپ صوتی قطع شد؛ هرچه گفته بودید نوشته شده است. اینترنت را ببینید و دوباره روی میکروفون بزنید.'); return }
        // the recogniser is of no use here (network, service-not-allowed, language-not-supported, audio-capture …):
        // record and let the server write it down, for this and later presses
        // silence is no fault of the recogniser: it is tried again the next time
        if (why !== 'no-speech') { nativeBroken.current = true; engineFailed() }
        if (cloud) void startCloud(to).then(() => { if (wantRef.current) setError(why === 'no-speech' ? '' : 'تشخیص گفتار مرورگر در دسترس نبود؛ با سرویس سرور ادامه می‌دهیم. جملهٔ آخر را دوباره بگویید.') })
        else setError(why === 'no-speech' ? 'صدایی شنیده نشد؛ دوباره تلاش کنید.' : 'تشخیص گفتار مرورگر کار نکرد. از دیکته صفحه‌کلید گوشی استفاده کنید.')
      },
    })
  }, [cloud, startCloud])
  native0.current = startNative

  const start = useCallback((to = '') => {
    if (mediaRef.current && wantRef.current) { if (to !== toRef.current) { toRef.current = to; turnRef.current?.() } return }
    if (recRef.current) { if (to !== toRef.current) { nextRef.current = to; recRef.current.stop() } return }
    const own = nativeCtor() !== null && !nativeBroken.current
    if (own && (!cloud || firstEngine(navigator.userAgent) === 'browser')) startNative(to)
    else if (cloud) void startCloud(to)
  }, [startNative, startCloud, cloud])

  const stop = useCallback(() => {
    wantRef.current = false; press.current++; nextRef.current = null; goOn.current = null
    recRef.current?.stop()
    stopMedia()
  }, [stopMedia])

  const both = nativeCtor() !== null && cloudAvailable && canRecord()
  const own = nativeCtor() !== null && !nativeBroken.current, ahead: Engine = own && (!cloud || firstEngine(navigator.userAgent) === 'browser') ? 'browser' : 'server'
  const current: Engine = state === 'idle' ? ahead : engine ?? ahead
  const swap = useCallback(() => {
    const on = state === 'listening', to = toRef.current, next: Engine = current === 'browser' ? 'server' : 'browser'
    chooseEngine(next); setError('')
    if (next === 'browser') nativeBroken.current = false; else cloudBroken.current = false
    stop(); if (on) goOn.current = to
    setEngine(next)
  }, [state, current, stop])
  // the other one begins when the words of the first are all written, so nothing gets out of order
  useEffect(() => { if (goOn.current === null || state !== 'idle' || pending) return; const to = goOn.current; goOn.current = null; start(to) }, [state, pending, start])

  useEffect(
    () => { alive.current = true; return () => {
      alive.current = false; wantRef.current = false; press.current++
      recRef.current?.stop()
      const m = mediaRef.current
      if (m) {
        m.close()
      }
    } },
    [],
  )

  return { supported, unsupportedReason, state, listening: state === 'listening', error, start, stop, pending, box, engine: current, swap: both ? swap : null, again: kept > 0 && state === 'idle' && pending === 0 ? again : null, busy: state !== 'idle' || pending > 0 }
}
