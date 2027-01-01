import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUp, ChevronDown, Loader2, Maximize2, Mic, Square, X } from 'lucide-react'
import { Answer } from '../AssistantPanel'
import { FIRST } from '../lib/first'
import { hasMoney } from '../lib/speech'
import { useAssistant } from '../store'
import { useAskVoice } from '../useAskVoice'
import { useSound, useSpeech } from '../useSpeech'
import { AvidFigure } from './AvidFigure'
import { AvidEmblem } from './AvidMark'
import { AFTER_ANSWER_MS, moodOf, type Mood } from './moods'
import './avid.css'

const AWAY = 'farin.avid.away'
const wasAway = () => { try { return localStorage.getItem(AWAY) === '1' } catch { return false } }
const keepAway = (v: boolean) => { try { if (v) localStorage.setItem(AWAY, '1'); else localStorage.removeItem(AWAY) } catch { /* a private window */ } }
const UNSURE = new Set(['unknown', 'cannot'])

/**
 * Avid on the desktop's home page: he stands at the lower left of the scene and answers there. Questions, rights, the daily share and the history are the
 * assistant's own (store.ts): this is a second face of the same conversation, so the panel goes on where he stopped and the other way round.
 */
export function AvidHome() {
  const { me, open: panel, setOpen: setPanel, turns, busy, ask } = useAssistant()
  const [present, setPresent] = useState(() => !wasAway()), [shown, setShown] = useState(present), [card, setCard] = useState(false), [near, setNear] = useState(false), [text, setText] = useState(''), [hello, setHello] = useState(false)
  const box = useRef<HTMLInputElement>(null), root = useRef<HTMLElement>(null), list = useRef<HTMLDivElement>(null), told = useRef(0)
  const last = turns[turns.length - 1], out = useSpeech(!!me && shown), mode = useSound((s) => s.mode), silent = mode === 'meeting'
  const voice = useAskVoice((t) => send(t, 'voice'), () => 'نام پروژه‌ها، پیشرفت، عقب‌ماندگی، صورت‌وضعیت، ریسک، مسئله'), speak = !!me?.channels.includes('voice') && voice.can && !silent, write = !!me?.channels.includes('text')
  const { stop: quiet, say, can } = out, { stop: deaf } = voice
  function send(q: string, channel: 'text' | 'voice' = 'text') { const t = q.trim(); if (!t || busy) return; setText(''); setCard(true); setHello(false); quiet(); void ask(t, channel) }

  // the look of a new answer stays a few seconds
  const done = last && (last.reply || last.error) ? last.id : 0, [seen, setSeen] = useState(done), fresh = done > 0 && done !== seen
  useEffect(() => { if (!fresh) return; const t = window.setTimeout(() => setSeen(done), AFTER_ANSWER_MS); return () => window.clearTimeout(t) }, [fresh, done])
  // what was asked aloud here is answered aloud; amounts of money are not read out by themselves
  useEffect(() => {
    if (!last?.reply || last.channel !== 'voice' || told.current === last.id || panel || !card) return
    told.current = last.id; if (can && !silent && !hasMoney(last.reply.say)) void say(`t${last.id}`, last.reply.say)
  }, [last, can, silent, say, panel, card])
  useEffect(() => { list.current?.scrollTo({ top: 0 }) }, [last?.id])
  // he greets once, when he first appears
  useEffect(() => { if (!present || turns.length) return; const a = window.setTimeout(() => setHello(true), 1500), b = window.setTimeout(() => setHello(false), 8500); return () => { window.clearTimeout(a); window.clearTimeout(b) } // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [present])
  useEffect(() => { if (panel) { quiet(); deaf(true); setHello(false) } }, [panel, quiet, deaf])
  // pressing elsewhere puts the suggestions away; the answer stays until it is closed
  useEffect(() => { if (!near) return; const f = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setNear(false) }; document.addEventListener('pointerdown', f); return () => document.removeEventListener('pointerdown', f) }, [near])
  const gone = useCallback(() => setShown(false), [])
  if (!me) return null

  const leave = () => { quiet(); deaf(true); setCard(false); setNear(false); setHello(false); setPresent(false); keepAway(true) }
  const comeBack = () => { setShown(true); setPresent(true); keepAway(false); window.setTimeout(() => box.current?.focus(), 60) }
  const r = last?.reply, speaking = !!out.on && !out.busy
  const mood: Mood = hello && !busy ? 'greeting' : moodOf({ hearing: voice.state === 'hearing', working: busy || voice.state === 'writing' || out.busy, speaking, long: (r?.lines.length ?? 0) > 1, fresh: fresh && card ? { error: !!last?.error, unsure: !!r && (r.choices.length > 0 || UNSURE.has(r.tool)), bad: !!r?.lines.some((l) => l.tone === 'bad') } : null })
  const answer = card && last, offers = !answer && near && write
  return (
    <section ref={root} className="av" aria-label="آوید، دستیار فرین" data-panel={panel || undefined} dir="rtl" onKeyDown={(e) => { if (e.key !== 'Escape') return; if (voice.state === 'hearing') deaf(true); else if (answer) { setCard(false); quiet() } else setNear(false) }}>
      {shown ? <>
        <AvidFigure mood={mood} present={present} paused={panel} reading={out.reading} onGone={gone} />
        {present && <>
          {answer ? <div className="fa-panel av-card" role="region" aria-label="پاسخ آوید">
            <header><b>آوید</b>
              <button type="button" aria-label="ادامه در پنجرهٔ کامل گفت‌وگو" title="پنجرهٔ کامل گفت‌وگو" onClick={() => { setCard(false); setPanel(true) }}><Maximize2 size={16} aria-hidden /></button>
              <button type="button" aria-label="بستن پاسخ" onClick={() => { setCard(false); quiet() }}><X size={18} aria-hidden /></button></header>
            <div ref={list} className="av-body" aria-live="polite"><Answer key={last.id} t={last} out={out} silent={silent} voiceOk={speak} /></div>
          </div> : offers ? <div className="av-offers">{FIRST.slice(0, 3).map((q) => <button key={q} type="button" disabled={busy} onClick={() => { out.ready(); send(q) }}>{q}</button>)}</div>
            : hello ? <p className="av-hello" role="status">سلام، من آوید هستم. دربارهٔ پروژه‌ها از من بپرسید.</p> : null}
          {voice.error && <p className="av-err" role="alert">{voice.error}</p>}
          <form className="av-ask" data-on={voice.state} onSubmit={(e) => { e.preventDefault(); out.ready(); send(text) }}>
            {voice.state !== 'idle' ? <span role="status">{voice.state === 'hearing' ? 'می‌شنوم؛ پس از پایان دوباره بزنید' : 'در حال نوشتن گفتار'}</span>
              : write ? <input ref={box} value={text} maxLength={500} aria-label="پرسش از آوید" placeholder="از آوید بپرسید" autoComplete="off" onFocus={() => { setNear(true); setHello(false) }} onChange={(e) => setText(e.target.value)} /> : <span>برای پرسیدن، میکروفون را بزنید</span>}
            {speak && <button type="button" className="av-mic" style={{ ['--lv' as string]: voice.level }} disabled={busy || voice.state === 'writing'} aria-label={voice.state === 'hearing' ? 'پایان صحبت و پرسیدن' : 'پرسیدن با صدا'} onClick={() => { if (voice.state === 'hearing') return deaf(); setHello(false); out.ready(); quiet(); void voice.start() }}>{voice.state === 'writing' ? <Loader2 size={18} className="animate-spin" aria-hidden /> : voice.state === 'hearing' ? <Square size={16} aria-hidden /> : <Mic size={18} aria-hidden />}</button>}
            {write && voice.state === 'idle' && <button type="submit" className="av-send" disabled={busy || !text.trim()} aria-label="پرسیدن">{busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <ArrowUp size={18} aria-hidden />}</button>}
          </form>
          <button type="button" className="av-away" aria-label="کنار رفتن آوید" title="کنار رفتن آوید" onClick={leave}><ChevronDown size={16} aria-hidden /></button>
        </>}
      </> : <button type="button" className="av-sign dh-press" aria-label="باز کردن آوید، دستیار فرین" title="آوید، دستیار فرین" onClick={comeBack}><AvidEmblem size={72} /></button>}
    </section>
  )
}
