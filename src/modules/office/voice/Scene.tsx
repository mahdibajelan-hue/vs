import { useEffect, useRef, type ReactNode } from 'react'
import { Pause, Play } from 'lucide-react'
import { heardAt, useVoice } from './useVoice'
import { barsOf, lengthOf, roomFor } from './lib/bars'
import { loud } from './tape'
import { clock, fa, tint } from './words'

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const ease = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k) }

/**
 * The sign of the assistant: sound comes in on the right as threads and lies down on the left as lines of writing. While a recording runs the
 * threads move with the real level of the microphone; while words are being written they are still and the lines light up.
 */
export function Threads({ mode }: { mode: 'idle' | 'live' | 'work' }) {
  const at = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = at.current, g = cv?.getContext('2d'); if (!cv || !g) return
    const quiet = calm(), past = new Float32Array(241); let w = 0, h = 0, level = 0, soft = 0, last = 0, rest = 0, frame = 0, seen = true, c = { t: [] as string[], ink: '' }
    const colours = () => { const s = getComputedStyle(cv), v = (k: string) => s.getPropertyValue(k).trim(); c = { t: ['--ofc-blue', '--ofc-sky', '--ofc-violet', '--ofc-ink', '--ofc-teal'].map(v), ink: v('--text-primary') } }
    const want = (ms: number) => { if (mode === 'idle') return 0.3 + 0.12 * Math.sin(ms / 1900); if (mode === 'work') return 0; const l = useVoice.getState().live; return l && !l.paused ? l.level : 0 }
    const draw = (ms: number) => {
      if (!w) return; g.clearRect(0, 0, w, h)
      const idle = mode === 'idle', n = 15, x1 = idle ? w * 0.56 : w, mid = h * (idle ? 0.5 : mode === 'live' ? 0.54 : 0.5), gap = idle ? 20 : mode === 'live' ? 11 : Math.min(9, h / 20), amp = h * (idle ? 0.34 : 0.44)
      for (let i = 0; i < n; i++) {
        const k = i - (n - 1) / 2, col = c.t[i % 5], a = x1 * 0.3
        g.beginPath()
        for (let x = x1; x >= a; x -= 6) {
          const u = x / x1, m = ease(0.36, 0.74, u), p = (1 - u) * 170, q = Math.floor(p), l = past[q] + (past[q + 1] - past[q]) * (p - q), env = Math.sin(Math.min(1, (1 - u) * (idle ? 2.2 : 9)) * Math.PI / 2)
          const y = mid + k * gap * (1 - m * 0.86) + (Math.sin(u * 9 + i * 0.34 + ms / 900) * 0.6 + Math.sin(u * 17 - i * 0.5 + ms / 620) * 0.4) * amp * l * m * env * (1 - Math.abs(k) / n * 0.8)
          if (x === x1) g.moveTo(x, y); else g.lineTo(x, y)
        }
        const f = g.createLinearGradient(a, 0, x1, 0); f.addColorStop(0, `${col}00`); f.addColorStop(0.2, `${col}88`); f.addColorStop(0.75, `${col}dd`); f.addColorStop(1, `${col}${idle ? '00' : '22'}`); g.strokeStyle = f; g.lineWidth = 1.35; g.stroke()
        if (i % 2) continue
        let x = x1 * 0.37 - i * 37 % 34; const edge = idle ? 26 : 36; g.lineCap = 'round'; g.lineWidth = idle ? 5 : 3.5
        for (let j = 0; x > edge + 26 && j < 9; j++) { const e = Math.max(edge, x - 18 - (i * 31 + j * 53) % 46), on = idle ? 1 : mode === 'work' ? 0.55 + 0.45 * Math.sin(ms / 420 - j * 0.7 - i * 0.35) : 0.75; g.globalAlpha = (j ? 0.26 : 0.75) * on * ease(x1 * 0.38, x1 * 0.24, x); g.strokeStyle = j ? c.ink : col; g.beginPath(); g.moveTo(x, mid + k * gap); g.lineTo(e, mid + k * gap); g.stroke(); x = e - 11 }
        g.globalAlpha = 1
      }
    }
    const still = () => { past.fill(mode === 'work' ? 0 : 0.4); draw(4000) }
    const loop = (ms: number) => {
      frame = requestAnimationFrame(loop); const dt = Math.min(100, ms - last); last = ms; if (!seen) return
      // the past moves on by time, not by frames: a fast screen does not make the threads run faster
      for (rest += dt; rest >= 16; rest -= 16) { const t = want(ms); level += (t - level) * (t > level ? 0.3 : 0.12); /* a second time, or a sudden word would put a corner in the threads */ soft += (level - soft) * 0.12; past.copyWithin(1, 0); past[0] = soft }
      draw(ms)
    }
    colours()
    const size = new ResizeObserver(() => { const r = cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1); w = r.width; h = r.height; cv.width = w * d; cv.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); if (quiet) still() }); size.observe(cv)
    const eye = new IntersectionObserver((e) => { seen = e[e.length - 1].isIntersecting }); eye.observe(cv)
    const theme = new MutationObserver(() => { colours(); if (quiet) still() }); theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    if (!quiet) { if (mode === 'idle') past.fill(0.3); frame = requestAnimationFrame(loop) }
    return () => { cancelAnimationFrame(frame); size.disconnect(); eye.disconnect(); theme.disconnect() }
  }, [mode])
  return <canvas ref={at} className="vd-threads" aria-hidden />
}

/** a figure that belongs to one number, always the same: the speaker is known again by it in the talk, the list and the proposals */
const raysOf = (n: number) => {
  let x = n * 97 + 13; const r = () => (x = x * 16807 % 2147483647) / 2147483647, a = Array.from({ length: 6 }, () => 0.35 + r() * 0.65); let d = ''
  for (let i = 0; i < 36; i++) { const t = i / 36 * Math.PI * 2, e = 13 + a[Math.abs(i % 12 - 6) % 6] * 8; d += `M${(24 + Math.cos(t) * 12).toFixed(1)} ${(24 + Math.sin(t) * 12).toFixed(1)}L${(24 + Math.cos(t) * e).toFixed(1)} ${(24 + Math.sin(t) * e).toFixed(1)}` }
  return d
}
export function Rosette({ n, children }: { n: number; children?: ReactNode }) {
  return <span className="vd-ros"><svg viewBox="0 0 48 48" aria-hidden><circle cx="24" cy="24" r="22.5" /><path d={raysOf(n)} /></svg>{children}</span>
}

/** the whole meeting as one strip, in the colours of its speakers; a click plays from there */
export function Tape({ live }: { live?: boolean }) {
  const segments = useVoice((s) => s.segments), records = useVoice((s) => s.records), speakers = useVoice((s) => s.speakers), playing = useVoice((s) => s.playing), play = useVoice((s) => s.play), second = useVoice((s) => (live && s.live ? Math.floor(s.live.ms / 1000) : 0))
  const head = useRef<HTMLSpanElement>(null), box = useRef<HTMLDivElement>(null), time = useRef<HTMLSpanElement>(null)
  const before = live ? lengthOf(segments, records) : 0, total = live ? roomFor(Math.max(before, records.reduce((a, r) => a + (r.state === 'closed' ? r.ms : 0), 0) + second * 1000)) : lengthOf(segments, records), bars = barsOf(segments, records, total, 150, loud)
  const withSound = segments.filter((s) => s.part_id && !records.find((r) => r.id === s.record_id)?.sound_gone_at)
  const from = (ms: number) => { const s = withSound.find((x) => x.ord + x.to_ms - x.from_ms > ms) ?? withSound[withSound.length - 1]; if (s && s.id !== playing) void play(s.id, true).catch(() => undefined) }
  const step = (d: number) => { const i = withSound.findIndex((x) => x.id === playing), s = withSound[Math.min(withSound.length - 1, Math.max(0, i + d))]; if (s && s.id !== playing) void play(s.id, true).catch(() => undefined) }
  useEffect(() => {
    if (!playing || live) return; let f = 0
    const go = () => { f = requestAnimationFrame(go); const ms = heardAt(); if (ms === null || !box.current) return; if (head.current) head.current.style.transform = `translateX(${-Math.min(1, ms / total) * box.current.clientWidth}px)`; if (time.current) time.current.textContent = clock(ms) }
    go(); return () => cancelAnimationFrame(f)
  }, [playing, total, live])
  const now = segments.find((s) => s.id === playing), strip = bars.map((b, i) => <i key={i} className={b.heard ? '' : 'is-none'} style={{ height: `${b.heard ? Math.round(b.h) : 6}%`, ...(b.speaker ? { background: tint(speakers.find((s) => s.id === b.speaker)) } : {}) }} />)
  if (live) return <div className="vd-tape is-live" aria-hidden>{strip}</div>
  if (!withSound.length) return null
  return <>
    <button type="button" className="vd-go" aria-label={playing ? 'توقف پخش' : 'پخش جلسه از آغاز'} onClick={() => (playing ? useVoice.getState().quiet() : from(0))}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
    <span className="vd-time"><span ref={time}>{clock(now?.ord ?? 0)}</span> از {clock(total)}</span>
    <div ref={box} className={`vd-tape${playing ? ' is-on' : ''}`} role="slider" tabIndex={0} aria-label="جای پخش در جلسه" aria-valuemin={0} aria-valuemax={Math.round(total / 1000)} aria-valuenow={Math.round((now?.ord ?? 0) / 1000)} aria-valuetext={clock(now?.ord ?? 0)}
      onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); from((r.right - e.clientX) / r.width * total) }} onKeyDown={(e) => { const d = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0; if (d) { e.preventDefault(); step(d) } }}>{strip}<span ref={head} className="vd-head" /></div>
  </>
}

const wave = (y: number, a: number, f: number, p: number) => { let d = ''; for (let x = 20; x <= 220; x += 4) d += `${d ? 'L' : 'M'}${x} ${(y + Math.sin(x * f + p) * a * Math.sin((x - 20) / 200 * Math.PI)).toFixed(1)}`; return d }
const WAVES = Array.from({ length: 6 }, (_, i) => wave(38, 26 - i * 4, 0.055 + i * 0.006, i * 0.7))
const LINES = [14, 28, 42, 56].map((y, r) => ({ y: y + 4, c: ['blue', 'blue', 'amber', 'blue'][r], a: 220 - r * 9 % 22, b: 150, d: 142 - r * 9 % 22, e: 96, f: 88 - r * 9 % 22, g: r % 2 ? 52 : 30 }))
/** small pictures drawn from the same threads and lines as the scene */
export function Picture({ of }: { of: 'sound' | 'voices' | 'words' | 'result' }) {
  return <svg className="vd-pic" viewBox="0 0 240 76" aria-hidden>
    {of === 'sound' && WAVES.map((d, i) => <path key={i} d={d} fill="none" stroke={`var(--ofc-${['blue', 'sky', 'violet'][i % 3]})`} strokeWidth="1.6" strokeLinecap="round" opacity={0.95 - i * 0.12} />)}
    {of === 'voices' && [1, 2, 3, 4].map((n, i) => <g key={n} className="vd-ray" transform={`translate(${170 - i * 52} 14)`} style={{ ['--t' as string]: tint({ n }) }}><circle cx="24" cy="24" r="22.5" /><path d={raysOf(n)} /></g>)}
    {of === 'words' && LINES.map((l) => <g key={l.y} strokeWidth="4" strokeLinecap="round" stroke="var(--text-secondary)"><path d={`M${l.a} ${l.y}H${l.b}`} stroke={`var(--ofc-${l.c})`} /><path d={`M${l.d} ${l.y}H${l.e}M${l.f} ${l.y}H${l.g}`} opacity=".45" /></g>)}
    {of === 'result' && <><rect x="62" y="6" width="150" height="64" rx="12" fill="var(--ofc-soft)" stroke="var(--ofc-line-2)" /><g strokeWidth="4" strokeLinecap="round" stroke="var(--text-secondary)"><path d="M196 24H128" stroke="var(--text-primary)" /><path d="M196 40H108M196 54H140" opacity=".45" /></g><circle cx="66" cy="54" r="15" fill="var(--ofc-green)" /><path d="m59 54 5 5 9-10" fill="none" stroke="var(--bg-panel-solid)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></>}
  </svg>
}
export const How = () => <div className="vd-how">{([['sound', 'ضبط می‌کند', 'با قطع اینترنت هم صدا روی همین دستگاه می‌ماند.'], ['voices', 'گوینده‌ها را جدا می‌کند', 'روی همین دستگاه؛ هر صدا نقش و رنگ خودش را می‌گیرد.'], ['words', 'گفتار را می‌نویسد', 'هر جمله به صدای خودش وصل است و قابل اصلاح.'], ['result', 'مصوبه پیشنهاد می‌دهد', 'با مسئول، تأییدکننده و مهلت؛ شما تأیید می‌کنید.']] as const).map(([k, t, s]) => <article key={k}><Picture of={k} /><b>{t}</b><p>{s}</p></article>)}</div>

/** what goes on after the recording: the true counts of the work, never a made-up percentage */
export function Working({ cancel }: { cancel: () => void }) {
  const v = useVoice(), written = v.segments.filter((s) => s.state === 'done' || s.state === 'empty').length, left = v.segments.filter((s) => s.state === 'wait' || s.state === 'work').length, all = written + left
  const [t, sub, share] = v.reading !== null ? [`خواندن فایل صوتی: ${fa(Math.round(v.reading * 100))}٪`, 'تا پایان خواندن، صفحه را باز نگه دارید.', v.reading] : v.queue > 0 ? ['جدا کردن گوینده‌ها', `${fa(v.queue)} بخش صدا در حال جداسازی و بارگذاری است؛ می‌توانید به کار خود ادامه دهید.`, null] : v.writing || left > 0 ? ['نوشتن گفتار', `${fa(written)} از ${fa(all)} بخش نوشته شده است. بستن صفحه کار را متوقف نمی‌کند.`, all ? written / all : null] : ['پیدا کردن مصوبه‌ها، مسئول‌ها و مهلت‌ها', 'برای جلسهٔ بلند چند دقیقه طول می‌کشد.', null]
  return <section className="vd-scene is-work"><Threads mode="work" />
    <div className="vd-doing" role="status"><b>{t}</b><span>{sub}</span></div>{v.reading !== null && <button type="button" className="ofc-btn is-sm" onClick={cancel}>توقف</button>}
    {share !== null && <span className="vd-share" aria-hidden><i style={{ transform: `scaleX(${share})` }} /></span>}</section>
}
