import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type PointerEvent as Press, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, ArrowUp, ChartSpline, ChevronDown, CircleHelp, History, Loader2, Maximize2, Mic, Settings as Gear, Square, Volume2, VolumeX, X } from 'lucide-react'
import { Answer } from '../AssistantPanel'
import { Guide } from '../Guide'
import { plain } from '../lib/places'
import { greet } from '../lib/chat'
import { hasMoney } from '../lib/speech'
import { useAuthStore } from '../../../store/useAuthStore'
import { tehranHour, useAssistant } from '../store'
import { useAskVoice } from '../useAskVoice'
import { useSound, useSpeech } from '../useSpeech'
import type { Character } from './engine'
import { Figure } from './Figure'
import { AFTER_ANSWER_MS, moodOf, type Mood } from './moods'
import { homeSpot, opensTo, shiftWithin, within, type Shift } from './stand'
import type { ProjectionProps } from './Projection'
import './companion.css'

const Settings = lazy(() => import('../Settings').then((m) => ({ default: m.Settings }))), CarView = lazy(() => import('../CarView').then((m) => ({ default: m.CarView })))
const UNSURE = new Set(['unknown', 'cannot'])
/** one choice for both figures: they answer aloud until somebody turns it off on this device */
const MUTE = 'farin.companions.mute', wasMute = () => { try { return localStorage.getItem(MUTE) === '1' } catch { return false } }
const MONEY = 'پاسخ مبلغ دارد؛ آن را روی صفحه ببینید.'
/** greeted in this visit or not */
const greeted = (id: string) => { try { const was = sessionStorage.getItem(`farin.${id}.greeted`) === '1'; sessionStorage.setItem(`farin.${id}.greeted`, '1'); return was } catch { return false } }

export interface CompanionProps {
  id: 'avid' | 'radin'
  who: Character
  /** what stands in his place while he is away */
  emblem?: ReactNode
  /** questions offered when the box is opened */
  offers: string[]
  /** small, called from a button and put anywhere on the page; without it he belongs to the page itself */
  stand?: { open: boolean; from: DOMRect | null; /** the answer he comes with (0: none) */ told: number; close: () => void; gone: () => void }
  /** belongs to the page, yet he and the button that stands for him can be put elsewhere on it (`at`: how far from his own place) */
  /** an answer about one project's progress is shown by this on the page, in the place of the card */
  stage?: ComponentType<ProjectionProps>
  place?: { open: boolean; setOpen: (v: boolean) => void; at: Shift; put: (at: Shift) => void; called: number }
}
/**
 * A figure that answers on the page itself. Questions, rights, the daily share and the history are the assistant's own (store.ts): each figure is another
 * face of the same conversation, so the panel goes on where he stopped and the other way round.
 */
export function Companion({ id, who, emblem, offers: questions, stand, place, stage: Stage }: CompanionProps) {
  const [hello, setHello] = useState(false), [words, setWords] = useState(0), [flat, setFlat] = useState({ id: 0, why: '' }), [picture, setPicture] = useState({ id: 0, say: '' }), described = useRef(0)
  const { me, open: panel, setOpen: setPanel, turns, busy, ask } = useAssistant()
  const full = useAuthStore((s) => s.profile?.fullName ?? ''), greeting = useMemo(() => greet({ who: id, hour: tehranHour(), name: full, turn: 0 }), // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, full, hello])
  const small = !!stand, present = (stand ?? place)?.open ?? true, [shown, setShown] = useState(present), [card, setCard] = useState(!!stand?.told), [near, setNear] = useState(small && !stand?.told), [help, setHelp] = useState(false), /** his settings are open */ [tune, setTune] = useState(false), [text, setText] = useState(''), [mute, setMute] = useState(wasMute)
  const box = useRef<HTMLInputElement>(null), root = useRef<HTMLElement>(null), list = useRef<HTMLDivElement>(null), told = useRef(0)
  const last = turns[turns.length - 1], out = useSpeech(!!me && shown, id), mode = useSound((s) => s.mode), silent = mode === 'meeting', car = mode === 'car'
  const voice = useAskVoice((t) => send(t, 'voice'), () => 'نام پروژه‌ها، پیشرفت، عقب‌ماندگی، صورت‌وضعیت، ریسک، مسئله'), speak = !!me?.channels.includes('voice') && voice.can && !silent, write = !!me?.channels.includes('text')
  const { stop: quiet, say, can, looking } = out, { stop: deaf } = voice
  function send(q: string, channel: 'text' | 'voice' = 'text') { const t = q.trim(); if (!t || busy) return; setText(''); setHelp(false); setTune(false); setCard(true); setHello(false); quiet(); void ask(t, channel, { who: id }) }

  // the look of a new answer stays a few seconds
  const done = last && (last.reply || last.error) ? last.id : 0, [seen, setSeen] = useState(done), fresh = done > 0 && done !== seen
  useEffect(() => { if (!fresh) return; const t = window.setTimeout(() => setSeen(done), AFTER_ANSWER_MS); return () => window.clearTimeout(t) }, [fresh, done])
  // what was asked here is answered aloud; amounts of money are not read out by themselves, others may be in the room
  useEffect(() => {
    if (!last?.reply || told.current === last.id || panel || !card || looking) return
    told.current = last.id; if (can && !silent && !car && !mute) void say(`t${last.id}`, hasMoney(last.reply.say) ? MONEY : last.reply.say)
  }, [last, can, looking, silent, car, mute, say, panel, card])
  // when the picture stands and he has finished the answer, he says what it shows
  useEffect(() => { if (!picture.id || picture.id !== last?.id || described.current === picture.id || told.current !== picture.id || out.on || out.busy || !card || panel) return; described.current = picture.id; if (can && !silent && !mute) void say(`p${picture.id}`, picture.say) }, [picture, last, out.on, out.busy, card, panel, can, silent, mute, say])
  // a form that was opened must be seen whole: the card steps aside, the voice goes on
  const filled = last?.reply?.form ? last.id : 0
  useEffect(() => { if (!filled) return; const t = window.setTimeout(() => { setCard(false); setNear(false) }, 2500); return () => window.clearTimeout(t) }, [filled])
  useEffect(() => { list.current?.scrollTo({ top: 0 }) }, [last?.id])
  // he greets once, when he first appears
  useEffect(() => { if (small || !present || turns.length || greeted(id)) return; const a = window.setTimeout(() => setHello(true), 1500), b = window.setTimeout(() => setHello(false), 9500); return () => { window.clearTimeout(a); window.clearTimeout(b) } // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [present])
  useEffect(() => { if (panel) { quiet(); deaf(true); setHello(false) } }, [panel, quiet, deaf])
  // pressing elsewhere puts the suggestions away; the answer stays until it is closed
  useEffect(() => { if (!near) return; const f = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node) && voiceOn.current === 'idle') setNear(false) }; document.addEventListener('pointerdown', f); return () => document.removeEventListener('pointerdown', f) }, [near])
  // a command took the person to another page: the answer comes along
  const told_ = stand?.told ?? 0, comes = useRef(told_); comes.current = told_
  useEffect(() => { if (told_) { setHelp(false); setTune(false); setCard(true); setNear(false) } }, [told_])
  const voiceOn = useRef(voice.state); voiceOn.current = voice.state
  const sentBack = stand?.gone, gone = useCallback(() => { setShown(false); sentBack?.() }, [sentBack])
  // he comes out of the button in the bar and goes back into it
  const from = stand?.from ?? null, came = useRef(false)
  useLayoutEffect(() => {
    if (!small) return
    const el = root.current?.querySelector('.av-figure'), r = el?.getBoundingClientRect(); if (!present) { quiet(); deaf(true); setCard(false); setHelp(false); setTune(false); setNear(false) } else if (comes.current) setShown(true); else { setShown(true); setNear(true); window.setTimeout(() => box.current?.focus({ preventScroll: true }), 60) }
    if (!el || !r || !from || (!present && !came.current) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { came.current = present; return }
    came.current = present; el.getAnimations().forEach((a) => a.cancel())
    const far = { transform: `translate(${from.left + from.width / 2 - r.left - r.width / 2}px, ${from.top + from.height / 2 - r.top - r.height / 2}px) scale(.3)`, opacity: .2 }, near_ = { transform: 'none', opacity: 1 }
    el.animate(present ? [far, near_] : [near_, far], { duration: present ? 340 : 280, easing: 'cubic-bezier(.32, .72, 0, 1)', fill: present ? 'none' : 'forwards' })
  }, [small, present, from, quiet, deaf])
  // he can be put anywhere; closing him forgets the place
  const [spot, setSpot] = useState(() => homeSpot(window.innerWidth, window.innerHeight)), grab = useRef<{ dx: number; dy: number; x: number; y: number; moved: boolean } | null>(null), dragged = useRef(false)
  useEffect(() => { if (!small) return; const f = () => setSpot((s) => within(s.x, s.y, window.innerWidth, window.innerHeight)); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [small])
  // on the page itself he is shifted from his own place, and always kept wholly inside the window; the box beside him opens towards the room there is
  const [shift, setShift] = useState<Shift>({ x: 0, y: 0 }), [beside, setBeside] = useState({ side: 'right', way: 'up', room: 0, wide: 0, tall: 0 }), now = useRef(shift), wish = place?.at, called = place?.called ?? 0
  const settle = useCallback((want: Shift) => {
    const all = [...(root.current?.querySelectorAll('.av-figure, .av-ask, .av-sign') ?? [])].map((e) => e.getBoundingClientRect()); if (!all.length || (!want.x && !want.y && !now.current.x && !now.current.y)) return now.current
    const b = { left: Math.min(...all.map((r) => r.left)), top: Math.min(...all.map((r) => r.top)), right: Math.max(...all.map((r) => r.right)), bottom: Math.max(...all.map((r) => r.bottom)) }, w = window.innerWidth, h = window.innerHeight, roof = Math.max(0, document.querySelector('.launchpad-header')?.getBoundingClientRect().bottom ?? 0)
    const s = want.x || want.y ? shiftWithin(want, now.current, b, w, h, roof) : want, dx = s.x - now.current.x, dy = s.y - now.current.y, left = b.left + dx, right = b.right + dx, top = b.top + dy, bottom = b.bottom + dy
    const side = left + right > w ? 'left' : 'right', way = top + bottom > roof + h * .9 ? 'up' : 'down'
    now.current = s; setShift(s); setBeside({ side, way, room: Math.round(way === 'up' ? bottom - roof - 12 : h - top - 12), wide: Math.round((side === 'left' ? left : w - right) - 24), tall: Math.round(b.bottom - b.top) }); return s
  }, [])
  useLayoutEffect(() => { if (!wish) return; settle(wish); const f = () => settle(wish); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [wish, shown, present, settle])
  useEffect(() => { if (!called) return; setShown(true); setNear(true); const t = window.setTimeout(() => box.current?.focus({ preventScroll: true }), 60); return () => window.clearTimeout(t) }, [called])
  // sent away from the bar too: he falls silent
  useEffect(() => { if (place && !present) { quiet(); deaf(true); setCard(false); setTune(false); setNear(false); setHello(false) } // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [present])
  const moved = !!place && (shift.x !== 0 || shift.y !== 0), at = small ? spot : shift, to = opensTo(spot.x, spot.y, window.innerWidth, window.innerHeight)
  const put = (x: number, y: number) => { if (small) setSpot(within(x, y, window.innerWidth, window.innerHeight)); else settle({ x, y }) }
  const arrows = (e: { key: string; preventDefault: () => void }) => { const d = ({ ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] } as Record<string, number[]>)[e.key]; if (d) { e.preventDefault(); put(at.x + d[0], at.y + d[1]); place?.put(now.current) } }
  const drop = () => { if (grab.current?.moved) place?.put(now.current); grab.current = null }
  const drag = {
    onPointerDown: (e: Press<HTMLButtonElement>) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); dragged.current = false; grab.current = { dx: e.clientX - at.x, dy: e.clientY - at.y, x: e.clientX, y: e.clientY, moved: false } },
    onPointerMove: (e: Press<HTMLButtonElement>) => { const g = grab.current; if (!g) return; if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) return; g.moved = dragged.current = true; put(e.clientX - g.dx, e.clientY - g.dy) },
    onPointerUp: drop, onPointerCancel: drop, onKeyDown: arrows,
  }
  if (!me) return null

  const leave = () => { if (stand) return stand.close()
    quiet(); deaf(true); setCard(false); setNear(false); setHello(false); place?.setOpen(false) }
  const comeBack = () => { if (dragged.current) { dragged.current = false; return } setShown(true); place?.setOpen(true); setNear(true); window.setTimeout(() => box.current?.focus(), 60) }
  const r = last?.reply, speaking = !!out.on && !out.busy
  // the picture stands until it is closed or the words are asked for; without data for it, the card says why
  const curve = Stage && !car && r?.curve && last && flat.id !== last.id ? r.curve : null, shows = !!curve && card && !help && !tune && !panel && shown && present && words !== last?.id, page = shows ? root.current?.parentElement ?? null : null
  const mood: Mood = hello && !busy ? 'greeting' : moodOf({ hearing: voice.state === 'hearing', working: busy || voice.state === 'writing' || out.busy, speaking, long: (r?.lines.length ?? 0) > 1, chat: fresh && card && r?.tool === 'chat', fresh: fresh && card ? { error: !!last?.error, unsure: !!r && (r.choices.length > 0 || UNSURE.has(r.tool)), bad: !!r?.lines.some((l) => l.tone === 'bad') } : null })
  const answer = card && last && !help && !tune, offers = !answer && !help && !tune && near && write, asked = [...new Set([...turns].reverse().map((t) => t.q))].filter((q, i, l) => !questions.slice(0, 3).some((x) => plain(x) === plain(q)) && l.findIndex((x) => plain(x) === plain(q)) === i).slice(0, 2), asking = !small || near || help || tune || !!answer || voice.state !== 'idle', open = () => { setNear(true); setHello(false); window.setTimeout(() => box.current?.focus(), 60) }
  // to the questions he offers, with the last ones of the person among them
  const back = () => { setHelp(false); setTune(false); setCard(false); quiet(); setNear(true); if (write) window.setTimeout(() => box.current?.focus({ preventScroll: true }), 60) }
  // his settings: the gear beside him, or the right button of the mouse on him. What was open before comes back when they are closed
  const tuning = (v: boolean) => { setTune(v); setHelp(false); setHello(false); if (v) { quiet(); deaf(true) } else if (out.on === 'sample') quiet() }
  const aloud = (v: boolean) => { setMute(!v); try { if (v) localStorage.removeItem(MUTE); else localStorage.setItem(MUTE, '1') } catch { /* a private window */ } }
  return (
    <section ref={root} className={small ? 'av is-small' : 'av'} aria-label={`${who.name}، دستیار فرین`} data-panel={panel || undefined} dir="rtl" {...(small ? { 'data-side': to.side, 'data-way': to.way, style: { left: spot.x, top: spot.y, ['--room' as string]: `${to.room}px` } } : moved ? { 'data-moved': true, 'data-side': beside.side, 'data-way': beside.way, style: { left: shift.x, bottom: -shift.y, ['--room' as string]: `${beside.room}px`, ['--wide' as string]: `${beside.wide}px`, ['--tall' as string]: `${beside.tall}px` } } : {})} onKeyDown={(e) => { if (e.key !== 'Escape') return; if (voice.state === 'hearing') deaf(true); else if (tune) tuning(false); else if (help) back(); else if (answer) { setCard(false); quiet() } else setNear(false) }}>
      {shown ? <>
        <Figure who={who} mood={mood} present={present} paused={panel} reading={out.reading} onGone={gone} />
        {(small || place) && present && <button type="button" className="av-call" aria-expanded={small ? asking : near} aria-label={small && asking ? `بستن کادر پرسش ${who.name}` : `پرسیدن از ${who.name}`} title="برای جابه‌جایی بکشید؛ کلیک راست: تنظیمات" {...drag} onContextMenu={(e) => { e.preventDefault(); tuning(!tune) }} onClick={() => { if (dragged.current) { dragged.current = false; return } if (small ? !asking : !near) return open(); setNear(false); setCard(false); setHelp(false); setTune(false); quiet(); deaf(true) }} />}
        {present && <>
          {tune ? <div className="fa-panel av-card" role="region" aria-label={`تنظیمات ${who.name}`}>
            <header><button type="button" aria-label="بازگشت" title="بازگشت" onClick={() => tuning(false)}><ArrowRight size={18} aria-hidden /></button><b>تنظیمات {who.name}</b>
              <button type="button" aria-label="بستن تنظیمات" onClick={() => tuning(false)}><X size={18} aria-hidden /></button></header>
            <div className="av-body"><Suspense fallback={null}><Settings who={id} out={out} aloud={can ? { on: !mute, set: aloud } : undefined} onMode={() => { quiet(); deaf(true) }} /></Suspense></div>
          </div> : help ? <div className="fa-panel av-card" role="region" aria-label={`راهنمای ${who.name}`}>
            <header><button type="button" aria-label="بازگشت به پرسش‌ها" title="بازگشت به پرسش‌ها" onClick={back}><ArrowRight size={18} aria-hidden /></button><b>راهنمای {who.name}</b>
              <button type="button" aria-label="بستن راهنما" onClick={() => setHelp(false)}><X size={18} aria-hidden /></button></header>
            <div className="av-body"><Guide busy={busy} write={write} onAsk={(q) => { out.ready(); send(q) }} onFill={(q) => { setHelp(false); setCard(false); setNear(true); setText(q); window.setTimeout(() => { const b = box.current, i = q.indexOf('…'); b?.focus(); b?.setSelectionRange(i, i + 1) }, 60) }} /></div>
          </div> : page && Stage && curve && last ? createPortal(<Suspense fallback={null}><Stage key={last.id} project={curve.project} part={curve.part} name={curve.name} at={shift} page={page} onWords={() => setWords(last.id)} onClose={() => { setCard(false); quiet() }} onDrawn={(t) => setPicture({ id: last.id, say: t })} onNone={(why) => setFlat({ id: last.id, why })} /></Suspense>, page) : answer ? <div className="fa-panel av-card" role="region" aria-label={`پاسخ ${who.name}`}>
            <header><button type="button" aria-label="بازگشت به پرسش‌ها" title="بازگشت به پرسش‌ها" onClick={back}><ArrowRight size={18} aria-hidden /></button><b>{who.name}</b>
              {can && !silent && !car && <button type="button" aria-pressed={!mute} aria-label={mute ? 'صدا خاموش است؛ روشن شود' : 'صدا روشن است؛ خاموش شود'} title={mute ? 'روشن کردن صدا' : 'خاموش کردن صدا'} onClick={() => { const m = !mute; aloud(!m); if (m) quiet(); else if (r) { out.ready(); void say(`t${last.id}`, hasMoney(r.say) ? MONEY : r.say) } }}>{mute ? <VolumeX size={17} aria-hidden /> : <Volume2 size={17} aria-hidden />}</button>}
              {curve && <button type="button" aria-label="نمایش منحنی S" title="نمایش منحنی S" onClick={() => setWords(0)}><ChartSpline size={17} aria-hidden /></button>}
              <button type="button" aria-label="ادامه در پنجرهٔ کامل گفت‌وگو" title="پنجرهٔ کامل گفت‌وگو" onClick={() => { setCard(false); setPanel(true) }}><Maximize2 size={16} aria-hidden /></button>
              <button type="button" aria-label="بستن پاسخ" onClick={() => { setCard(false); quiet() }}><X size={18} aria-hidden /></button></header>
            <div ref={list} className="av-body" aria-live="polite">{car ? <Suspense fallback={null}><CarView t={last} out={out} /></Suspense> : <Answer key={last.id} t={last} out={out} silent={silent} voiceOk={speak} />}
              {r && !car && !looking && !can && <p className="fa-notes">صدای فارسی روی این سامانه هنوز فعال نیست؛ پاسخ فقط نوشته می‌شود.</p>}
              {flat.why && flat.id === last.id && <p className="fa-notes">{flat.why}</p>}
              {out.failed && <p className="fa-notes" role="alert">صدا پخش نشد؛ با «بخوان» دوباره امتحان کنید.</p>}</div>
          </div> : offers ? <div className="av-offers">{small && <p>{greeting}</p>}{questions.slice(0, 3).map((q) => <button key={q} type="button" disabled={busy} onClick={() => { out.ready(); send(q) }}>{q}</button>)}
            {asked.map((q) => <button key={q} type="button" className="is-past" disabled={busy} title="دوباره پرسیده شود" onClick={() => { out.ready(); send(q) }}><History size={14} aria-hidden /><span>{q}</span></button>)}
            <button type="button" className="is-guide" onClick={() => { setHelp(true); setHello(false) }}><CircleHelp size={15} aria-hidden />راهنما: چه کارهایی از من برمی‌آید</button>
            <button type="button" className="is-guide" onClick={() => tuning(true)}><Gear size={15} aria-hidden />تنظیمات: حالت خودرو، جلسه و صدا</button></div>
            : hello ? <p className="av-hello" role="status">{greeting}</p> : null}
          {voice.error && <p className="av-err" role="alert">{voice.error}</p>}
          {asking && <form className="av-ask" data-on={voice.state} onSubmit={(e) => { e.preventDefault(); out.ready(); send(text) }}>
            {voice.state !== 'idle' ? <span role="status">{voice.state === 'hearing' ? voice.words || (voice.live ? 'می‌شنوم…' : 'می‌شنوم؛ پس از پایان دوباره بزنید') : 'در حال نوشتن گفتار'}</span>
              : write ? <input ref={box} value={text} maxLength={500} aria-label={`پرسش از ${who.name}`} placeholder={`از ${who.name} بپرسید`} autoComplete="off" onFocus={() => { setNear(true); setHello(false) }} onChange={(e) => setText(e.target.value)} /> : <span>برای پرسیدن، میکروفون را بزنید</span>}
            {speak && <button type="button" className="av-mic" style={{ ['--lv' as string]: voice.level }} disabled={busy || voice.state === 'writing'} aria-label={voice.state === 'hearing' ? 'پایان صحبت و پرسیدن' : 'پرسیدن با صدا'} onClick={() => { if (voice.state === 'hearing') return deaf(); setHello(false); out.ready(); quiet(); void voice.start() }}>{voice.state === 'writing' ? <Loader2 size={18} className="animate-spin" aria-hidden /> : voice.state === 'hearing' ? <Square size={16} aria-hidden /> : <Mic size={18} aria-hidden />}</button>}
            {write && voice.state === 'idle' && <button type="submit" className="av-send" disabled={busy || !text.trim()} aria-label="پرسیدن">{busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <ArrowUp size={18} aria-hidden />}</button>}
          </form>}
          <button type="button" className="av-gear" data-way={mode} aria-expanded={tune} aria-label={`تنظیمات ${who.name}${mode === 'normal' ? '' : `؛ حالت ${car ? 'خودرو' : 'جلسه'} روشن است`}`} title={`تنظیمات ${who.name}`} onClick={() => tuning(!tune)}><Gear size={16} aria-hidden />{mode !== 'normal' && <span>{car ? 'خودرو' : 'جلسه'}</span>}</button>
          <button type="button" className="av-away" aria-label={`کنار رفتن ${who.name}`} title={`کنار رفتن ${who.name}`} onClick={leave}><ChevronDown size={16} aria-hidden /></button>
        </>}
      </> : <button type="button" className="av-sign" aria-label={`باز کردن ${who.name}، دستیار فرین`} title={`${who.name}؛ برای جابه‌جایی بکشید`} {...(place ? drag : {})} onClick={comeBack}>{emblem}</button>}
    </section>
  )
}
