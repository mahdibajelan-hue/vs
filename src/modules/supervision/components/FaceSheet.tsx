import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, Check, Loader2, ShieldCheck, TriangleAlert, X, ZoomIn } from 'lucide-react'
import { faceError, judge, loadWatcher, sendCheck, sendEnroll, startCheck, CONSENT, type EnrollFrames, type FaceResult, type Hint, type Move } from '../lib/face'
import type { Face } from '../../../../supabase/functions/sv-face/faceCore.ts'

type Step = 'front' | Move
/** what a check-in goes on with: the server's comparison, or why there is none */
export type FaceAnswer = { checkId: string | null; result: FaceResult | null; why?: string }
const SAY: Record<Step, string> = { front: 'روبه‌رو به دوربین نگاه کنید', right: 'آرام سرتان را به راست بچرخانید', left: 'آرام سرتان را به چپ بچرخانید', near: 'گوشی را به صورتتان نزدیک‌تر بیاورید' }
const HINT: Record<Hint, string> = { none: 'صورتتان را داخل دایره بگیرید', two: 'فقط خودتان جلوی دوربین باشید', far: 'گوشی را کمی نزدیک‌تر بیاورید', dark: 'نور کم است؛ رو به نور بایستید', front: 'مستقیم نگاه کنید', move: 'کمی بیشتر…', close: 'گوشی را کمی دورتر بگیرید', good: 'خوب است؛ ثابت بمانید' }
const ARROW = { right: ArrowRight, left: ArrowLeft, near: ZoomIn }

/**
 * دیدن چهره — the camera in a circle and one instruction at a time. `enroll` records the face once (front, right, left, nearer);
 * `check` asks two movements the server picked at random and answers with the comparison.
 */
export function FaceSheet({ personId, mode, strict = false, onDone, onCancel }: { personId: string; mode: 'enroll' | 'check'; /** the project refuses a check-in without a matching face */ strict?: boolean; onDone: (a: FaceAnswer) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null), box = useRef<HTMLDivElement>(null)
  const [steps, setSteps] = useState<Step[]>(mode === 'enroll' ? ['front', 'right', 'left', 'near'] : ['front'])
  const [at, setAt] = useState(0)
  const [hint, setHint] = useState<Hint>('none')
  const [phase, setPhase] = useState<'opening' | 'watch' | 'sending' | 'bad' | 'ok'>('opening')
  const [msg, setMsg] = useState('')
  const [hand, setHand] = useState(false) // the finder could not be loaded: the person takes the pictures
  const [again, setAgain] = useState(0)
  const [last, setLast] = useState<{ checkId: string; result: FaceResult; tries: number } | null>(null)
  const snap = useRef<(() => string | null) | null>(null), manual = useRef<(() => void) | null>(null)
  const done = useRef(onDone), cancel = useRef(onCancel)
  useEffect(() => { done.current = onDone; cancel.current = onCancel })
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, was = document.body.style.overflow
    document.body.style.overflow = 'hidden'; box.current?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel.current()
      if (e.key !== 'Tab' || !box.current) return
      const f = [...box.current.querySelectorAll<HTMLElement>('button')], i = f.indexOf(document.activeElement as HTMLElement)
      if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0]?.focus() }
    }
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = was; before?.focus?.() }
  }, [])

  const run = useCallback((alive: () => boolean, keep: (s: MediaStream) => void) => (async () => {
    setPhase('opening'); setAt(0); setMsg(''); setHint('none')
    let stream: MediaStream
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('camera_missing')
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
    } catch (e) { throw new Error(/NotAllowed|Security/.test((e as Error).name) ? 'camera_denied' : 'camera_missing', { cause: e }) }
    keep(stream)
    const v = video.current
    if (!alive() || !v) return
    v.srcObject = stream; await v.play()
    const [started, watch] = await Promise.all([mode === 'check' ? startCheck(personId) : null, loadWatcher().catch(() => null)])
    if (!alive()) return
    const list: Step[] = started ? ['front', ...started.moves] : ['front', 'right', 'left', 'near']
    setSteps(list); setHand(!watch); setPhase('watch')
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d', { willReadFrequently: true })!
    const frame = () => { const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight || 1)); canvas.width = Math.round(v.videoWidth * k); canvas.height = Math.round(v.videoHeight * k); g.drawImage(v, 0, 0, canvas.width, canvas.height); return g.getImageData(0, 0, canvas.width, canvas.height) }
    snap.current = () => { if (!v.videoWidth) return null; frame(); return canvas.toDataURL('image/jpeg', 0.85) }
    const shots: string[] = []
    let front: Face | null = null, good = 0
    while (alive() && shots.length < list.length) {
      const step = list[shots.length]
      if (!watch) { await new Promise<void>((r) => { manual.current = r }); if (!alive()) return; const s = snap.current(); if (s) { shots.push(s); setAt(shots.length) } continue }
      if (!v.videoWidth) { await new Promise((r) => setTimeout(r, 120)); continue }
      const img = frame(), seen = await watch(img), h = judge(seen, img.width, img.height, step, front)
      if (!alive()) return
      setHint(h)
      // two good looks in a row, so a blurred passing moment is not taken
      good = h === 'good' ? good + 1 : 0
      if (good >= 2) { shots.push(canvas.toDataURL('image/jpeg', 0.85)); if (step === 'front') front = seen.faces[0]; good = 0; setAt(shots.length); setHint('move') }
      await new Promise((r) => setTimeout(r, 60))
    }
    if (!alive()) return
    setPhase('sending')
    stream.getTracks().forEach((t) => t.stop())
    if (!started) {
      await sendEnroll(personId, Object.fromEntries(list.map((s, i) => [s, shots[i]])) as EnrollFrames, CONSENT)
      if (alive()) { setPhase('ok'); setTimeout(() => { if (alive()) done.current({ checkId: null, result: null }) }, 900) }
      return
    }
    const r = await sendCheck(personId, started.checkId, shots)
    if (!alive()) return
    if (r.result === 'mismatch' || r.result === 'not_live') {
      setLast({ checkId: started.checkId, ...r })
      setMsg(r.result === 'not_live' ? 'حرکت خواسته‌شده دیده نشد؛ آرام و کمی بیشتر انجامش دهید.' : 'چهره با چهرهٔ ثبت‌شدهٔ شما یکی دیده نشد. رو به نور بایستید و ماسک و عینک را بردارید.')
      setPhase('bad'); return
    }
    setPhase('ok')
    setTimeout(() => { if (alive()) done.current({ checkId: started.checkId, result: r.result }) }, 500)
  })().catch((e) => { if (alive()) { setMsg(faceError(e)); setPhase('bad') } }), [mode, personId])

  useEffect(() => {
    let on = true
    let s: MediaStream | null = null
    void run(() => on, (x) => { s = x; if (!on) x.getTracks().forEach((t) => t.stop()) })
    return () => { on = false; manual.current?.(); s?.getTracks().forEach((t) => t.stop()) }
  }, [run, again])

  const step = steps[Math.min(at, steps.length - 1)], Arrow = step === 'front' ? null : ARROW[step]
  const line = phase === 'opening' ? 'دوربین باز می‌شود…' : phase === 'sending' ? 'در حال بررسی…' : phase === 'ok' ? (mode === 'enroll' ? 'چهرهٔ شما ثبت شد' : 'دیده شد') : phase === 'bad' ? '' : SAY[step]
  return createPortal(
    <div className="im-root sv-root sv-portal"><div className="sv-face-back" role="presentation">
      <div className="sv-face" role="dialog" aria-modal="true" aria-label={mode === 'enroll' ? 'ثبت چهره' : 'نشان دادن چهره'} ref={box} tabIndex={-1} dir="rtl">
        <button type="button" className="sv-iconbtn sv-face-x" onClick={onCancel} aria-label="بستن"><X size={18} /></button>
        <div className={`sv-face-ring is-${phase} ${phase === 'watch' && hint === 'good' ? 'good' : ''}`}>
          <video ref={video} playsInline muted autoPlay />
          <svg viewBox="0 0 100 100" aria-hidden><circle cx="50" cy="50" r="48" /><circle className="on" cx="50" cy="50" r="48" pathLength={1} strokeDasharray={`${phase === 'ok' || phase === 'sending' ? 1 : at / steps.length} 1`} /></svg>
          {phase === 'watch' && Arrow && <span className={`sv-face-arrow to-${step}`}><Arrow size={30} /></span>}
          {phase === 'ok' && <span className="sv-face-tick"><Check size={44} /></span>}
          {(phase === 'opening' || phase === 'sending') && <span className="sv-face-tick wait"><Loader2 size={34} className="animate-spin" /></span>}
        </div>
        <p className="sv-face-say" role="status" aria-live="polite">{line}</p>
        {phase === 'watch' && !hand && <p className={`sv-note sv-face-hint ${hint === 'good' ? 'ok' : ''}`}>{HINT[hint]}</p>}
        {phase === 'watch' && hand && <button type="button" className="im-btn im-btn-primary sv-phone-go" onClick={() => manual.current?.()}>گرفتن عکس</button>}
        {phase === 'bad' && <>
          <p className="sv-me-msg bad"><TriangleAlert size={16} />{msg}</p>
          <button type="button" className="im-btn im-btn-primary sv-phone-go" onClick={() => setAgain((x) => x + 1)}>دوباره امتحان کنید</button>
          {mode === 'check' && !strict && <button type="button" className="im-btn im-btn-ghost" onClick={() => onDone({ checkId: last?.checkId ?? null, result: last?.result ?? null, why: msg })}>ادامه بدون تأیید چهره (برای سرپرست علامت می‌خورد)</button>}
          {mode === 'check' && strict && last && last.tries >= 3 && <button type="button" className="im-btn im-btn-ghost" onClick={() => onDone({ checkId: last.checkId, result: last.result, why: msg })}>نمی‌شود؛ به سرپرست خبر بده</button>}
        </>}
        <p className="sv-note sv-me-privacy"><ShieldCheck size={12} /> عکس‌ها فقط روی سرور خود سامانه بررسی می‌شود و به هیچ سرویس بیرونی نمی‌رود.</p>
      </div>
    </div></div>, document.body)
}
