import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUp, ChevronDown, CircleHelp, FileSearch, History, Loader2, Mic, NotebookPen, RefreshCw, Settings as Gear, SlidersHorizontal, Square, Trash2, Volume2, VolumeX, X } from 'lucide-react'
import { useDesktop } from '../../components/Auth/launchpad/home/useDesktop'
import { supabase } from '../../lib/supabaseClient'
import { formatJalaliFa } from '../../lib/jalali'
import { tehranDateTime } from '../../lib/today'
import { deepLink, goPlace, goRow } from '../../lib/openRecord'
import { useInboxStore } from '../inbox/store/useInboxStore'
import { ModalPortal } from '../../components/common/ModalPortal'
import type { Go, Line } from './lib/answer'
import { FIRST } from './lib/first'
import { Guide } from './Guide'
import { useModuleStore } from '../../store/useModuleStore'
import { Offers, WatchTools } from './Offers'
import { AvidMark } from './figure/marks'
import { MEMBER_DOMAIN_FA } from './lib/metrics'
import { useAssistant, type Turn } from './store'
import { useAskVoice } from './useAskVoice'
import { useSound, useSpeech, type Mode, type Speech } from './useSpeech'
import './assistant.css'

const phone = () => window.matchMedia('(max-width: 767px)').matches
function go(g: Go) {
  if (phone()) useAssistant.getState().setOpen(false)
  if (g.deep && g.record) deepLink({ module: g.deep, recordId: g.record, masterProjectId: g.projectId ?? undefined })
  else if (g.record) goRow(g.module, g.tab, g.sub, g.record, g.projectId)
  else goPlace(g.module, g.tab, g.sub, g.projectId)
}
const CarView = lazy(() => import('./CarView').then((m) => ({ default: m.CarView }))), SoundSettings = lazy(() => import('./SoundSettings').then((m) => ({ default: m.SoundSettings }))), Settings = lazy(() => import('./Settings').then((m) => ({ default: m.Settings }))), VisitNote = lazy(() => import('./VisitNote').then((m) => ({ default: m.VisitNote })))
const MODES: [Mode, string][] = [['normal', 'عادی'], ['car', 'خودرو'], ['meeting', 'جلسه']]

function Row({ l }: { l: Line }) {
  const [open, setOpen] = useState(false), e = l.evidence ?? []
  return (<>
    {l.head && <li className="fa-head"><h3>{l.head}</h3></li>}
    <li className={l.tone ? `is-${l.tone}` : ''}>
      <div className="fa-line">
        <span>{l.text}{l.sub && <small>{l.sub}</small>}</span>
        {e.length > 0 && <button type="button" className="fa-src" aria-expanded={open} onClick={() => setOpen((v) => !v)}>منبع<ChevronDown size={13} aria-hidden /></button>}
        {l.go && <button type="button" className="fa-src" onClick={() => go(l.go as Go)}>باز کردن</button>}
        {l.watch && <WatchTools id={l.watch} />}
      </div>
      {open && <dl className="fa-proof">{e.map((x, i) => <div key={i}><dt>{x.label}: {x.value}</dt><dd>{x.formula}<br />{x.source}{x.asOf ? `، ${formatJalaliFa(x.asOf.slice(0, 10))}` : '، تاریخ ثبت ندارد'}</dd></div>)}</dl>}
    </li>
  </>)
}
export function Answer({ t, out, silent, voiceOk }: { t: Turn; out: Speech; /** in a meeting nothing is read aloud */ silent: boolean; voiceOk: boolean }) {
  const [note, setNote] = useState(false), key = `t${t.id}`
  const ask = useAssistant((s) => s.ask), busy = useAssistant((s) => s.busy), r = t.reply, one = !!r && !!t.plan && t.plan.projects.length === 1 && !['find', 'inbox', 'cannot', 'help', 'unknown', 'change', 'meeting', 'contract', 'resolutions', 'visit', 'chat', 'topic', 'promises', 'morning', 'watch', 'draft', 'command'].includes(r.tool)
  return (
    <article className="fa-turn">
      <p className="fa-q">{t.q}</p>
      {t.error && <p className="fa-err" role="alert">{t.error}</p>}
      {!r && !t.error && <p className="fa-wait" role="status"><Loader2 size={15} className="animate-spin" aria-hidden />در حال خواندن داده‌ها</p>}
      {r && <>
        {r.understood && <p className="fa-und">فهمیدم: {r.understood}</p>}
        <p className="fa-lead">{r.lead}</p>
        {r.choices.length > 0 && <div className="fa-chips">{r.choices.map((c) => <button key={c.id} type="button" disabled={busy} onClick={() => void ask(`${t.q} (${c.name})`, t.channel, { plan: { ...(t.plan as NonNullable<Turn['plan']>), choices: undefined, projects: [c.id], all: false } })}>{c.name}</button>)}</div>}
        {r.lines.length > 0 && <ul className="fa-lines">{r.lines.map((l, i) => <Row key={i} l={l} />)}</ul>}
        {r.offer && <Offers offer={r.offer} q={t.q} />}
        {r.notes.length > 0 && <p className="fa-notes">{r.notes.join(' ')}</p>}
        <div className="fa-chips">
          {r.next.map((q) => <button key={q} type="button" disabled={busy} onClick={() => void ask(q)}>{q}</button>)}
          {r.deep && <button type="button" disabled={busy} title="متن قراردادها و فایل‌های خوانده‌شده هم گشته می‌شود" onClick={() => void ask(t.q, t.channel, { plan: { tool: 'find', words: r.deep, projects: t.plan?.projects ?? [], all: false, deep: true, sure: true } })}><FileSearch size={14} aria-hidden />جست‌وجوی عمیق در فایل‌ها</button>}
          {(r.tool === 'inbox' || r.tool === 'morning') && <button type="button" onClick={() => { if (phone()) useAssistant.getState().setOpen(false); useInboxStore.getState().setOpen(true) }}>باز کردن کارتابل</button>}
          {one && <button type="button" disabled={busy} title="عددها دوباره از روی داده‌های همین لحظه شمرده می‌شود" onClick={() => void ask(t.q, t.channel, { plan: t.plan as NonNullable<Turn['plan']>, fresh: true })}><RefreshCw size={13} aria-hidden />شمارش همین لحظه</button>}
{r.tool === 'visit' && <button type="button" aria-expanded={note} onClick={() => setNote((v) => !v)}><NotebookPen size={14} aria-hidden />یادداشت بازدید</button>}
          {out.can && !silent && <button type="button" aria-pressed={out.on === key} onClick={() => { out.ready(); if (out.on === key) return out.stop(); void import('./lib/speech').then(({ partsOf }) => out.say(key, ['visit', 'meeting', 'morning', 'promises'].includes(r.tool) ? partsOf(r).join(' ').slice(0, 1400) : r.say)) }}>{out.on !== key ? <Volume2 size={14} aria-hidden /> : out.busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <VolumeX size={14} aria-hidden />}{out.on === key ? 'قطع صدا' : 'بخوان'}</button>}
        </div>
        {note && <Suspense fallback={null}><VisitNote projectId={r.context.projects[0] ?? null} voiceOk={voiceOk && !silent} onLeave={() => useAssistant.getState().setOpen(false)} /></Suspense>}
      </>}
    </article>
  )
}

interface Talk { id: string; at: string; q: string; lead: string }
function Past({ onAsk }: { onAsk: (q: string) => void }) {
  const [rows, setRows] = useState<Talk[] | null>(null), [sure, setSure] = useState(false)
  useEffect(() => { void supabase.from('asst_talks').select('id, at, q, lead').lte('at', new Date(Date.now() + 60_000).toISOString()).order('at', { ascending: false }).limit(60).then(({ data }) => setRows((data ?? []) as Talk[])) }, [])
  if (!rows) return <p className="fa-wait" role="status"><Loader2 size={15} className="animate-spin" aria-hidden />در حال خواندن</p>
  return <div className="fa-past">
    <p className="fa-notes">این فهرست را فقط شما می‌بینید و پس از ۹۰ روز پاک می‌شود.</p>
    {rows.length > 0 && (sure ? <div className="fa-chips"><button type="button" onClick={async () => { const { error } = await supabase.from('asst_talks').delete().lte('at', new Date(Date.now() + 60_000).toISOString()); if (!error) setRows([]); setSure(false) }}><Trash2 size={13} aria-hidden />پاک شود</button><button type="button" onClick={() => setSure(false)}>انصراف</button></div> : <div className="fa-chips"><button type="button" onClick={() => setSure(true)}><Trash2 size={13} aria-hidden />پاک کردن همهٔ گفت‌وگوها</button></div>)}
    {rows.length ? <ul>{rows.map((r) => <li key={r.id}><button type="button" onClick={() => onAsk(r.q)}><b>{r.q}</b><span>{r.lead}</span><small>{tehranDateTime(r.at)}</small></button></li>)}</ul> : <p className="fa-notes">گفت‌وگویی ثبت نشده است.</p>}
  </div>
}

/** «دستیار فرین»: beside the page on a computer, a page of its own with one big microphone on a phone */
export function AssistantPanel() {
  const { me, open, setOpen, turns, busy, ask } = useAssistant(), [text, setText] = useState(''), [side, setSide] = useState<'' | 'past' | 'sound' | 'first' | 'guide'>('')
  const box = useRef<HTMLTextAreaElement>(null), end = useRef<HTMLDivElement>(null), home = useModuleStore((s) => !s.activeModule && !s.radarOpen), desktop = useDesktop(), who = home || phone() ? 'avid' as const : 'radin' as const, out = useSpeech(open && !!me, who), { mode, setMode } = useSound()
  const voice = useAskVoice((t) => { setSide(''); void ask(t, 'voice') }, () => 'نام پروژه‌ها، پیشرفت، عقب‌ماندگی، صورت‌وضعیت، ریسک، مسئله'), speak = !!me?.channels.includes('voice') && voice.can, write = !!me?.channels.includes('text')
  const stop = voice.stop, quiet = out.stop, past = side === 'past'
  useEffect(() => { if (!open) { stop(true); quiet(); return } if (!phone()) box.current?.focus() }, [open, stop, quiet])
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) setOpen(false) }
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k)
  }, [open, setOpen])
  // on a phone the panel covers the page that a command opened; while driving it stays
  const moved = useAssistant((s) => s.moved), was = useRef(moved)
  useEffect(() => { if (moved === was.current) return; was.current = moved; if (phone() && mode !== 'car') setOpen(false) }, [moved, mode, setOpen])
  const last = turns[turns.length - 1]
  useEffect(() => { end.current?.lastElementChild?.scrollIntoView({ block: 'start', behavior: 'auto' }) }, [turns.length, last?.reply, last?.error])
  if (!open || !me) return null
  const send = () => { const q = text.trim(); if (!q || busy) return; setText(''); setSide(''); out.ready(); quiet(); void ask(q) }
  return (
    <ModalPortal>
      <aside className="fa-panel" role="dialog" aria-label="دستیار فرین" dir="rtl">
        <header>{side || turns.length > 0 ? <button type="button" aria-label={side && side !== 'first' ? 'بازگشت' : side ? 'بازگشت به گفت‌وگو' : 'بازگشت به پرسش‌های پیشنهادی'} title="بازگشت" disabled={side === 'first' && !turns.length} onClick={() => { quiet(); setSide(side ? '' : 'first') }}><ArrowRight size={18} aria-hidden /></button> : <AvidMark size={20} />}<b>دستیار فرین</b>
          <button type="button" aria-label="راهنمای دستیار" title="راهنما" aria-pressed={side === 'guide'} onClick={() => setSide(side === 'guide' ? '' : 'guide')}><CircleHelp size={17} aria-hidden /></button>
          <button type="button" aria-label="گفت‌وگوهای پیشین" aria-pressed={past} onClick={() => setSide(past ? '' : 'past')}><History size={17} aria-hidden /></button>
          <button type="button" aria-label={desktop ? 'تنظیمات دستیار' : 'تنظیم صدا'} title={desktop ? 'تنظیمات دستیار' : undefined} aria-pressed={side === 'sound'} onClick={() => setSide(side === 'sound' ? '' : 'sound')}>{desktop ? <Gear size={17} aria-hidden /> : <SlidersHorizontal size={17} aria-hidden />}</button>
          <button type="button" aria-label="بستن دستیار" onClick={() => setOpen(false)}><X size={18} aria-hidden /></button></header>
        {/* on a computer the way he works is chosen in the settings; here it is only said when it is not the usual one */}
        {desktop ? mode !== 'normal' && side !== 'sound' && <p className="fa-now"><span>حالت {mode === 'car' ? 'خودرو' : 'جلسه'} روشن است</span><button type="button" onClick={() => { quiet(); stop(true); setMode('normal') }}>بازگشت به عادی</button></p> : <div className="fa-modes" role="group" aria-label="حالت دستیار">{MODES.map(([k, w]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => { out.ready(); if (k !== mode) { quiet(); stop(true) } setMode(k); setSide('') }}>{w}</button>)}</div>}
        <div className="fa-body" ref={end}>
          {side === 'guide' ? <Guide busy={busy} write={write} onAsk={(q) => { setSide(''); out.ready(); quiet(); void ask(q) }} onFill={(q) => { setSide(''); setText(q); window.setTimeout(() => { const i = q.indexOf('…'); box.current?.focus(); box.current?.setSelectionRange(i, i + 1) }, 60) }} /> : side === 'sound' ? <Suspense fallback={null}>{desktop ? <Settings who={who} out={out} onMode={() => { quiet(); stop(true) }} /> : <SoundSettings out={out} />}</Suspense> : past ? <Past onAsk={(q) => { setSide(''); void ask(q) }} /> : mode === 'car' ? <Suspense fallback={null}><CarView t={last} out={out} /></Suspense> : !turns.length || side === 'first' ? <div className="fa-hello">
            <h2>چه می‌خواهید بدانید؟</h2>
            <p>{mode === 'meeting' ? 'در این حالت چیزی با صدا خوانده یا شنیده نمی‌شود. ادعایی را که می‌شنوید بنویسید تا مقدار تأییدشده را کنار آن بگذارم.' : 'جواب‌ها از داده‌های خود سامانه و با دسترسی خود شماست. دستیار جز با تأیید شما چیزی ثبت نمی‌کند.'}</p>
            <div className="fa-firsts">{[...(me.domains.includes('office') ? ['برای جلسهٔ بعدی آماده‌ام کن'] : []), ...(mode === 'meeting' ? ['می‌گوید هفتاد درصد لوله‌گذاری تمام شده', 'مصوبه‌های از مهلت گذشته کدام‌اند؟'] : FIRST), ...(side === 'first' ? [...new Set([...turns].reverse().map((t) => t.q))].slice(0, 3) : [])].filter((q, i, l) => l.indexOf(q) === i).map((q) => <button key={q} type="button" disabled={busy} onClick={() => { setSide(''); void ask(q) }}>{q}</button>)}</div>
            <div className="fa-chips"><button type="button" onClick={() => setSide('guide')}><CircleHelp size={14} aria-hidden />راهنما: چه کارهایی از دستیار برمی‌آید</button></div>
            <small>حوزه‌های شما: {me.domains.map((d) => MEMBER_DOMAIN_FA[d]).join('، ')}{me.until ? `؛ عضویت تا ${formatJalaliFa(me.until)}` : ''}</small>
          </div> : turns.map((t) => <Answer key={t.id} t={t} out={out} silent={mode === 'meeting'} voiceOk={speak} />)}
        </div>
        <footer>
          {voice.error && <p className="fa-err" role="alert">{voice.error}</p>}
          {speak && mode !== 'meeting' && <div className={`fa-mic${mode === 'car' ? ' is-car' : ''}`} data-on={voice.state} style={{ ['--lv' as string]: voice.level }}>
            <button type="button" disabled={busy || voice.state === 'writing'} aria-label={voice.state === 'hearing' ? 'پایان صحبت و پرسیدن' : 'پرسیدن با صدا'} onClick={() => (voice.state === 'hearing' ? voice.stop() : (setSide(''), out.ready(), quiet(), void voice.start()))}>{voice.state === 'writing' ? <Loader2 className="animate-spin" aria-hidden /> : voice.state === 'hearing' ? <Square aria-hidden /> : <Mic aria-hidden />}</button>
            <span role="status">{voice.state === 'hearing' ? voice.words || (voice.live ? 'می‌شنوم؛ حرفتان که تمام شد خودم می‌پرسم' : 'می‌شنوم؛ پس از پایان دوباره بزنید') : voice.state === 'writing' ? 'در حال نوشتن گفتار' : 'برای پرسیدن بزنید'}</span>
            {voice.state === 'hearing' && <button type="button" className="fa-cancel" onClick={() => voice.stop(true)}>انصراف</button>}
          </div>}
          {write && (mode !== 'car' || !speak) && <form onSubmit={(e) => { e.preventDefault(); send() }}>
            <textarea ref={box} rows={1} value={text} maxLength={500} aria-label="پرسش شما" placeholder={mode === 'meeting' ? 'مثلاً: می‌گوید ۷۰ درصد جوشکاری تمام شده' : 'پرسش خود را بنویسید'} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
            <button type="submit" disabled={busy || !text.trim()} aria-label="پرسیدن"><ArrowUp size={18} aria-hidden /></button>
          </form>}
        </footer>
      </aside>
    </ModalPortal>
  )
}
