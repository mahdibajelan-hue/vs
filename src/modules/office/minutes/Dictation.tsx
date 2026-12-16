import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, MicOff } from 'lucide-react'

/**
 * Persian voice typing with the browser's own speech recognition (Web Speech API, `fa-IR`) — no AI model of FARIN and
 * no server of ours: Chrome, Edge and Safari turn speech into text themselves. The recognised sentences are added to
 * the end of the field; the words still being heard show under it. Where the browser has no recogniser (Chrome or
 * Firefox on iPhone, some in-app browsers) the button explains that the keyboard's own microphone can be used.
 */
interface Rec {
  lang: string; interimResults: boolean; continuous: boolean
  start: () => void; stop: () => void; abort: () => void
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}
const Ctor = (): (new () => Rec) | null => {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}
const ERR: Record<string, string> = {
  'not-allowed': 'اجازهٔ میکروفون داده نشده است؛ از تنظیمات مرورگر اجازه دهید.',
  'service-not-allowed': 'اجازهٔ میکروفون داده نشده است؛ از تنظیمات مرورگر اجازه دهید.',
  'no-speech': 'صدایی شنیده نشد؛ دوباره امتحان کنید.',
  network: 'تشخیص گفتار مرورگر به اینترنت نیاز دارد.',
  'audio-capture': 'میکروفونی پیدا نشد.',
}

/** one recogniser on the page at a time: starting a second field stops the first */
let active: Rec | null = null

export function useDictation(onFinal: (text: string) => void) {
  const supported = !!Ctor()
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const rec = useRef<Rec | null>(null)
  const want = useRef(false)
  const cb = useRef(onFinal); cb.current = onFinal
  useEffect(() => () => { want.current = false; rec.current?.abort() }, [])
  const begin = useCallback(() => {
    const C = Ctor(); if (!C) return
    active?.abort()
    const r = new C(); rec.current = r; active = r
    r.lang = 'fa-IR'; r.interimResults = true; r.continuous = true
    r.onresult = (e) => {
      let live = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]
        if (res.isFinal) { const t = res[0].transcript.trim(); if (t) cb.current(t) } else live += res[0].transcript
      }
      setInterim(live.trim())
    }
    r.onerror = (e) => { if (e.error !== 'aborted') { setError(ERR[e.error] ?? 'تشخیص گفتار متوقف شد.'); if (e.error !== 'no-speech') want.current = false } }
    // browsers end a session after a pause: keep listening until the user presses stop
    r.onend = () => { setInterim(''); if (want.current && rec.current === r) { try { r.start(); return } catch { /* restart refused */ } } setListening(false); if (active === r) active = null }
    try { r.start(); setListening(true); setError('') } catch { setError('شروع تایپ صوتی ممکن نشد.') }
  }, [])
  const start = useCallback(() => { want.current = true; begin() }, [begin])
  const stop = useCallback(() => { want.current = false; rec.current?.stop() }, [])
  return { supported, listening, interim, error, start, stop }
}

/** add recognised text to a field's value: a space, or a new line after a full stop */
export const appendText = (prev: string | null | undefined, t: string) => {
  const p = (prev ?? '').replace(/\s+$/, '')
  return p ? `${p}${/[.!؟?]$/.test(p) ? '\n' : ' '}${t}` : t
}

/** the microphone button beside a text field */
export function MicButton({ onText, label = 'تایپ صوتی' }: { onText: (t: string) => void; label?: string }) {
  const d = useDictation(onText)
  const [why, setWhy] = useState(false)
  if (!d.supported) {
    return <span className="mn-mic-wrap">
      <button type="button" className="mn-mic is-off" aria-label={`${label}: در این مرورگر در دسترس نیست`} onClick={() => setWhy((v) => !v)}><MicOff size={14} aria-hidden /></button>
      {why && <small className="mn-mic-note">این مرورگر تشخیص گفتار ندارد. در Safari یا Chrome (رایانه و اندروید) باز کنید، یا از دکمهٔ میکروفون صفحه‌کلید گوشی استفاده کنید.</small>}
    </span>
  }
  return <span className="mn-mic-wrap">
    <button type="button" className={`mn-mic ${d.listening ? 'is-on' : ''}`} aria-pressed={d.listening} aria-label={d.listening ? `توقف ${label}` : label}
      title={d.listening ? 'برای توقف بزنید' : 'بگویید تا نوشته شود (فارسی)'} onClick={() => (d.listening ? d.stop() : d.start())}>
      <Mic size={14} aria-hidden />{d.listening ? 'در حال شنیدن… توقف' : label}
    </button>
    {d.interim && <small className="mn-mic-live" aria-live="polite">{d.interim}</small>}
    {d.error && <small className="mn-mic-note" role="alert">{d.error}</small>}
  </span>
}
