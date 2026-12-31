import { useEffect, useRef, useState } from 'react'
import { ArrowUp, ChevronDown, History, Loader2, Mic, RefreshCw, Sparkles, Square, Trash2, Volume2, VolumeX, X } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { formatJalaliFa } from '../../lib/jalali'
import { tehranDateTime } from '../../lib/today'
import { deepLink, goPlace, goRow } from '../../lib/openRecord'
import { useInboxStore } from '../inbox/store/useInboxStore'
import { ModalPortal } from '../../components/common/ModalPortal'
import type { Go, Line } from './lib/answer'
import { MEMBER_DOMAIN_FA } from './lib/metrics'
import { useAssistant, type Turn } from './store'
import { useAskVoice } from './useAskVoice'
import './assistant.css'

const FIRST = ['وضعیت همهٔ پروژه‌ها چطور است؟', 'کدام پروژه بیشترین عقب‌ماندگی را دارد؟', 'چه چیزی منتظر تأیید من است؟', 'چه تصمیم‌هایی معوق است؟']
const phone = () => window.matchMedia('(max-width: 767px)').matches
function go(g: Go) {
  if (phone()) useAssistant.getState().setOpen(false)
  if (g.deep && g.record) deepLink({ module: g.deep, recordId: g.record, masterProjectId: g.projectId ?? undefined })
  else if (g.record) goRow(g.module, g.tab, undefined, g.record, g.projectId)
  else goPlace(g.module, g.tab, undefined, g.projectId)
}
/** a Persian voice of the device, when it has one; Farin's own voice comes later */
function useVoiceOut() {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null), [on, setOn] = useState<number | null>(null)
  useEffect(() => {
    const s = window.speechSynthesis; if (!s) return
    const look = () => setVoice(s.getVoices().find((v) => /^fa/i.test(v.lang)) ?? null)
    look(); s.addEventListener?.('voiceschanged', look); return () => { s.removeEventListener?.('voiceschanged', look); s.cancel() }
  }, [])
  const say = (id: number, text: string) => {
    const s = window.speechSynthesis; s.cancel(); if (on === id) { setOn(null); return }
    const u = new SpeechSynthesisUtterance(text); u.lang = 'fa-IR'; u.voice = voice; u.onend = u.onerror = () => setOn(null); setOn(id); s.speak(u)
  }
  return { can: !!voice, on, say }
}

function Row({ l }: { l: Line }) {
  const [open, setOpen] = useState(false), e = l.evidence ?? []
  return (
    <li className={l.tone ? `is-${l.tone}` : ''}>
      <div className="fa-line">
        <span>{l.text}{l.sub && <small>{l.sub}</small>}</span>
        {e.length > 0 && <button type="button" className="fa-src" aria-expanded={open} onClick={() => setOpen((v) => !v)}>منبع<ChevronDown size={13} aria-hidden /></button>}
        {l.go && <button type="button" className="fa-src" onClick={() => go(l.go as Go)}>باز کردن</button>}
      </div>
      {open && <dl className="fa-proof">{e.map((x, i) => <div key={i}><dt>{x.label}: {x.value}</dt><dd>{x.formula}<br />{x.source}{x.asOf ? `، ${formatJalaliFa(x.asOf.slice(0, 10))}` : '، تاریخ ثبت ندارد'}</dd></div>)}</dl>}
    </li>
  )
}
function Answer({ t, out }: { t: Turn; out: ReturnType<typeof useVoiceOut> }) {
  const ask = useAssistant((s) => s.ask), busy = useAssistant((s) => s.busy), r = t.reply, one = !!r && !!t.plan && t.plan.projects.length === 1 && !['find', 'inbox', 'cannot', 'help', 'unknown', 'change'].includes(r.tool)
  return (
    <article className="fa-turn">
      <p className="fa-q">{t.q}</p>
      {t.error && <p className="fa-err" role="alert">{t.error}</p>}
      {!r && !t.error && <p className="fa-wait" role="status"><Loader2 size={15} className="animate-spin" aria-hidden />در حال خواندن داده‌ها</p>}
      {r && <>
        <p className="fa-und">فهمیدم: {r.understood}</p>
        <p className="fa-lead">{r.lead}</p>
        {r.choices.length > 0 && <div className="fa-chips">{r.choices.map((c) => <button key={c.id} type="button" disabled={busy} onClick={() => void ask(`${t.q} (${c.name})`, t.channel, { plan: { ...(t.plan as NonNullable<Turn['plan']>), choices: undefined, projects: [c.id], all: false } })}>{c.name}</button>)}</div>}
        {r.lines.length > 0 && <ul className="fa-lines">{r.lines.map((l, i) => <Row key={i} l={l} />)}</ul>}
        {r.notes.length > 0 && <p className="fa-notes">{r.notes.join(' ')}</p>}
        <div className="fa-chips">
          {r.next.map((q) => <button key={q} type="button" disabled={busy} onClick={() => void ask(q)}>{q}</button>)}
          {r.tool === 'inbox' && <button type="button" onClick={() => { if (phone()) useAssistant.getState().setOpen(false); useInboxStore.getState().setOpen(true) }}>باز کردن کارتابل</button>}
          {one && <button type="button" disabled={busy} title="عددها دوباره از روی داده‌های همین لحظه شمرده می‌شود" onClick={() => void ask(t.q, t.channel, { plan: t.plan as NonNullable<Turn['plan']>, fresh: true })}><RefreshCw size={13} aria-hidden />شمارش همین لحظه</button>}
          {out.can && <button type="button" aria-pressed={out.on === t.id} onClick={() => out.say(t.id, r.say)}>{out.on === t.id ? <VolumeX size={14} aria-hidden /> : <Volume2 size={14} aria-hidden />}{out.on === t.id ? 'قطع صدا' : 'بخوان'}</button>}
        </div>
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
  const { me, open, setOpen, turns, busy, ask } = useAssistant(), [text, setText] = useState(''), [past, setPast] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null), end = useRef<HTMLDivElement>(null), out = useVoiceOut()
  const voice = useAskVoice((t) => void ask(t, 'voice'), () => 'نام پروژه‌ها، پیشرفت، عقب‌ماندگی، صورت‌وضعیت، ریسک، مسئله'), speak = !!me?.channels.includes('voice') && voice.can, write = !!me?.channels.includes('text')
  const stop = voice.stop
  useEffect(() => { if (!open) { stop(true); window.speechSynthesis?.cancel(); return } if (!phone()) box.current?.focus() }, [open, stop])
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) setOpen(false) }
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k)
  }, [open, setOpen])
  const last = turns[turns.length - 1]
  useEffect(() => { end.current?.lastElementChild?.scrollIntoView({ block: 'start', behavior: 'auto' }) }, [turns.length, last?.reply, last?.error])
  if (!open || !me) return null
  const send = () => { const q = text.trim(); if (!q || busy) return; setText(''); setPast(false); void ask(q) }
  return (
    <ModalPortal>
      <aside className="fa-panel" role="dialog" aria-label="دستیار فرین" dir="rtl">
        <header><Sparkles size={17} aria-hidden /><b>دستیار فرین</b>
          <button type="button" aria-label="گفت‌وگوهای پیشین" aria-pressed={past} onClick={() => setPast((v) => !v)}><History size={17} aria-hidden /></button>
          <button type="button" aria-label="بستن دستیار" onClick={() => setOpen(false)}><X size={18} aria-hidden /></button></header>
        <div className="fa-body" ref={end}>
          {past ? <Past onAsk={(q) => { setPast(false); void ask(q) }} /> : !turns.length ? <div className="fa-hello">
            <h2>چه می‌خواهید بدانید؟</h2>
            <p>جواب‌ها از داده‌های خود سامانه و با دسترسی خود شماست. دستیار چیزی را ثبت، تأیید یا ارسال نمی‌کند.</p>
            <div className="fa-firsts">{FIRST.map((q) => <button key={q} type="button" disabled={busy} onClick={() => void ask(q)}>{q}</button>)}</div>
            <small>حوزه‌های شما: {me.domains.map((d) => MEMBER_DOMAIN_FA[d]).join('، ')}{me.until ? `؛ عضویت تا ${formatJalaliFa(me.until)}` : ''}</small>
          </div> : turns.map((t) => <Answer key={t.id} t={t} out={out} />)}
        </div>
        <footer>
          {voice.error && <p className="fa-err" role="alert">{voice.error}</p>}
          {speak && <div className="fa-mic" data-on={voice.state} style={{ ['--lv' as string]: voice.level }}>
            <button type="button" disabled={busy || voice.state === 'writing'} aria-label={voice.state === 'hearing' ? 'پایان صحبت و پرسیدن' : 'پرسیدن با صدا'} onClick={() => (voice.state === 'hearing' ? voice.stop() : (setPast(false), void voice.start()))}>{voice.state === 'writing' ? <Loader2 className="animate-spin" aria-hidden /> : voice.state === 'hearing' ? <Square aria-hidden /> : <Mic aria-hidden />}</button>
            <span role="status">{voice.state === 'hearing' ? 'می‌شنوم؛ پس از پایان دوباره بزنید' : voice.state === 'writing' ? 'در حال نوشتن گفتار' : 'برای پرسیدن بزنید'}</span>
            {voice.state === 'hearing' && <button type="button" className="fa-cancel" onClick={() => voice.stop(true)}>انصراف</button>}
          </div>}
          {write && <form onSubmit={(e) => { e.preventDefault(); send() }}>
            <textarea ref={box} rows={1} value={text} maxLength={500} aria-label="پرسش شما" placeholder="پرسش خود را بنویسید" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
            <button type="submit" disabled={busy || !text.trim()} aria-label="پرسیدن"><ArrowUp size={18} aria-hidden /></button>
          </form>}
        </footer>
      </aside>
    </ModalPortal>
  )
}
