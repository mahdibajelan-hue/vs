import { useCallback, useEffect, useRef, useState } from 'react'
import { transcribeViaGateway } from '../missions/ai/gatewayProvider'
import { dictation, type SpeechRec } from '../missions/lib/dictation'
import { engineFailed, firstEngine, type Engine } from '../missions/lib/voiceEngine'
import { blobToSound } from '../missions/lib/wav'
import { sizes } from './lib/hearing'
import { hears, meterOf } from './lib/heard'

/** the longest question that is heard */
const MAX_MS = 45_000
/** this long without a new word, the question is over */
const QUIET_MS = 2200
type Ctor = new () => SpeechRec
const own = (): Ctor | null => { if (typeof window === 'undefined') return null; const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor }; return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null }
const records = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'
/** who will write the next question down: the browser where it can, the server where it cannot or where the person chose so */
export const engineNow = (): Engine => (own() && (!records() || firstEngine(navigator.userAgent) === 'browser') ? 'browser' : 'server')
export const bothEngines = () => own() !== null && records()
/** a second opening of the microphone disturbs the recogniser of phones; there the words alone tell that somebody speaks */
const PHONE = typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)
const allowed = async () => { try { return (await navigator.permissions.query({ name: 'microphone' as PermissionName })).state === 'granted' } catch { return false } }
const DENIED = 'اجازهٔ میکروفون داده نشد؛ آن را در تنظیمات مرورگر برای این سایت باز کنید.'
/**
 * One spoken question. The browser's own recogniser hears it first: its Persian is the best there is and the words are seen while one speaks; its maker
 * (Google, Microsoft) receives the sound. Where it cannot be reached, knows no Persian (Apple) or the person chose so, the question is recorded and written
 * down by Farin's server, and not kept. `level` 0..1 is what is heard now, `words` what has been understood so far.
 */
export function useAskVoice(onText: (t: string) => void, hint: () => string) {
  const [state, setState] = useState<'idle' | 'hearing' | 'writing'>('idle'), [error, setError] = useState(''), [level, setLevel] = useState(0), [words, setWords] = useState('')
  const rec = useRef<MediaRecorder | null>(null), drop = useRef(false), press = useRef(0), cb = useRef({ onText, hint }), ear = useRef<{ stop: () => void } | null>(null), broken = useRef(false); cb.current = { onText, hint }
  const can = typeof window !== 'undefined' && window.isSecureContext && (own() !== null || records())
  const stop = useCallback((cancel = false) => {
    drop.current = cancel
    if (ear.current) { ear.current.stop(); return }
    press.current++; if (rec.current?.state === 'recording') rec.current.stop(); else setState((s) => (s === 'hearing' ? 'idle' : s))
  }, [])
  useEffect(() => () => { press.current++; drop.current = true; hears(null); ear.current?.stop(); if (rec.current?.state === 'recording') rec.current.stop() }, [])

  const record = useCallback(async () => {
    const mine = ++press.current; setError(''); setWords(''); setState('hearing'); drop.current = false
    let stream: MediaStream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }) } catch { if (press.current === mine) { setState('idle'); setError(DENIED) } return }
    if (press.current !== mine) { stream.getTracks().forEach((t) => t.stop()); return }
    const r = new MediaRecorder(stream), parts: Blob[] = [], limit = window.setTimeout(() => stop(), MAX_MS); rec.current = r
    hears(0); const still = meterOf(stream, setLevel)
    r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
    r.onstop = async () => {
      window.clearTimeout(limit); still(); hears(null); stream.getTracks().forEach((t) => t.stop()); setLevel(0); rec.current = null
      const cancelled = drop.current, blob = new Blob(parts, { type: r.mimeType })
      if (cancelled || blob.size < 1500) { setState('idle'); if (!cancelled) setError('صدایی ضبط نشد؛ دکمه را بزنید و پس از روشن‌شدن آن صحبت کنید.'); return }
      setState('writing')
      try {
        const text = await transcribeViaGateway(await blobToSound(blob), { hint: cb.current.hint(), place: 'assistant' })
        if (text) cb.current.onText(sizes(text)); else setError('گفتار شنیده نشد؛ دوباره و کمی بلندتر بپرسید.')
      } catch (e) { const t = e instanceof Error ? e.message : ''; setError(/سهم امروز|سقف مصرف|فعال نیست/.test(t) ? t.replace(/^\w+: /, '').slice(0, 200) : 'گفتار نوشته نشد؛ دوباره بپرسید یا سؤال را بنویسید.') }
      setState('idle')
    }
    r.start()
  }, [stop])

  const listen = useCallback((C: Ctor) => {
    press.current++; setError(''); setWords(''); setState('hearing'); setLevel(.12); drop.current = false
    let text = '', part = '', quiet = 0, calm = 0, over = false, asked = false, still: (() => void) | null = null
    hears(0)
    // the recogniser does not tell how loud it is; the microphone is measured beside it, once it has been allowed
    const measure = async () => {
      if (asked || PHONE || !navigator.mediaDevices?.getUserMedia) return; asked = true
      try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }), end = () => s.getTracks().forEach((t) => t.stop()); if (over) return end(); const m = meterOf(s, setLevel); still = () => { m(); end() } } catch { /* the words tell it */ }
    }
    void allowed().then((y) => { if (y && !over) void measure() })
    const clear = () => { window.clearTimeout(quiet); window.clearTimeout(calm) }
    ear.current = dictation({
      // Chrome on Android repeats earlier words when it goes on by itself
      make: () => new C(), continuous: !/Android/i.test(navigator.userAgent), maxMs: MAX_MS,
      onText: (settled, rest) => {
        text = [text, settled.trim()].filter(Boolean).join(' '); part = rest.trim(); setWords([text, part].filter(Boolean).join(' ')); void measure()
        if (!still) { const v = .35 + Math.random() * .5; setLevel(v); hears(v) }
        clear(); calm = window.setTimeout(() => { if (!still) { setLevel(.12); hears(0) } }, 650); quiet = window.setTimeout(() => ear.current?.stop(), QUIET_MS)
      },
      onEnd: (why, heard) => {
        over = true; still?.(); hears(null); clear(); ear.current = null; setLevel(0); setWords('')
        if (drop.current) { setState('idle'); return }
        const said = [text, part].filter(Boolean).join(' ').trim()
        if (said) { setState('idle'); cb.current.onText(sizes(said)); return }
        if (why === 'not-allowed') { setState('idle'); setError(DENIED); return }
        if (!why || why === 'no-speech' || heard) { setState('idle'); if (why) setError('صدایی شنیده نشد؛ دکمه را بزنید و پس از روشن‌شدن آن صحبت کنید.'); return }
        // its maker cannot be reached from here, or it knows no Persian: the server writes, now and for the next half hour
        broken.current = true; engineFailed()
        if (!records()) { setState('idle'); setError('تشخیص گفتار مرورگر در دسترس نبود؛ سؤال را بنویسید.'); return }
        void record().then(() => { if (rec.current) setError('تشخیص گفتار مرورگر در دسترس نبود و فیلترشکن ممکن است لازم باشد؛ این بار سرور فرین می‌نویسد. سؤال را دوباره بگویید.') })
      },
    })
  }, [record])
  const start = useCallback(async () => {
    if (ear.current || rec.current) return
    const C = own(); if (engineNow() === 'server') { if (records()) await record(); return }
    if (C && (!broken.current || !records() || firstEngine(navigator.userAgent) === 'browser')) listen(C); else await record()
  }, [listen, record])
  return { can, state, live: !!ear.current, error, level, words, start, stop }
}
