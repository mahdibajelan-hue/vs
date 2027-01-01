import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUp, ChevronDown, Loader2, Maximize2, Mic, Square, X } from 'lucide-react'
import { Answer } from '../AssistantPanel'
import { hasMoney } from '../lib/speech'
import { useAssistant } from '../store'
import { useAskVoice } from '../useAskVoice'
import { useSound, useSpeech } from '../useSpeech'
import type { Character } from './engine'
import { Figure } from './Figure'
import { AFTER_ANSWER_MS, moodOf, type Mood } from './moods'
import './companion.css'

const UNSURE = new Set(['unknown', 'cannot'])
/** what this browser remembers of a companion: sent away or not, greeted in this visit or not */
const wasAway = (id: string) => { try { return localStorage.getItem(`farin.${id}.away`) === '1' } catch { return false } }
const keepAway = (id: string, v: boolean) => { try { if (v) localStorage.setItem(`farin.${id}.away`, '1'); else localStorage.removeItem(`farin.${id}.away`) } catch { /* a private window */ } }
const greeted = (id: string) => { try { const was = sessionStorage.getItem(`farin.${id}.greeted`) === '1'; sessionStorage.setItem(`farin.${id}.greeted`, '1'); return was } catch { return false } }

export interface CompanionProps {
  id: 'avid' | 'radin'
  who: Character
  emblem: ReactNode
  hello: string
  /** questions offered when the box is opened */
  offers: string[]
  /** stands small in a corner and opens his question box only when he is pressed */
  small?: boolean
}
/**
 * A figure that answers on the page itself. Questions, rights, the daily share and the history are the assistant's own (store.ts): each figure is another
 * face of the same conversation, so the panel goes on where he stopped and the other way round.
 */
export function Companion({ id, who, emblem, hello: greeting, offers: questions, small }: CompanionProps) {
  const { me, open: panel, setOpen: setPanel, turns, busy, ask } = useAssistant()
  const [present, setPresent] = useState(() => !wasAway(id)), [shown, setShown] = useState(present), [card, setCard] = useState(false), [near, setNear] = useState(false), [text, setText] = useState(''), [hello, setHello] = useState(false)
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
  useEffect(() => { if (!present || turns.length || greeted(id)) return; const a = window.setTimeout(() => setHello(true), 1500), b = window.setTimeout(() => setHello(false), 8500); return () => { window.clearTimeout(a); window.clearTimeout(b) } // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [present])
  useEffect(() => { if (panel) { quiet(); deaf(true); setHello(false) } }, [panel, quiet, deaf])
  // pressing elsewhere puts the suggestions away; the answer stays until it is closed
  useEffect(() => { if (!near) return; const f = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node) && voiceOn.current === 'idle') setNear(false) }; document.addEventListener('pointerdown', f); return () => document.removeEventListener('pointerdown', f) }, [near])
  const voiceOn = useRef(voice.state); voiceOn.current = voice.state
  const gone = useCallback(() => setShown(false), [])
  if (!me) return null

  const leave = () => { quiet(); deaf(true); setCard(false); setNear(false); setHello(false); setPresent(false); keepAway(id, true) }
  const comeBack = () => { setShown(true); setPresent(true); keepAway(id, false); setNear(true); window.setTimeout(() => box.current?.focus(), 60) }
  const r = last?.reply, speaking = !!out.on && !out.busy
  const mood: Mood = hello && !busy ? 'greeting' : moodOf({ hearing: voice.state === 'hearing', working: busy || voice.state === 'writing' || out.busy, speaking, long: (r?.lines.length ?? 0) > 1, fresh: fresh && card ? { error: !!last?.error, unsure: !!r && (r.choices.length > 0 || UNSURE.has(r.tool)), bad: !!r?.lines.some((l) => l.tone === 'bad') } : null })
  const answer = card && last, offers = !answer && near && write, asking = !small || near || !!answer || voice.state !== 'idle', open = () => { setNear(true); setHello(false); window.setTimeout(() => box.current?.focus(), 60) }
  return (
    <section ref={root} className={small ? 'av is-small' : 'av'} aria-label={`${who.name}، دستیار فرین`} data-panel={panel || undefined} dir="rtl" onKeyDown={(e) => { if (e.key !== 'Escape') return; if (voice.state === 'hearing') deaf(true); else if (answer) { setCard(false); quiet() } else setNear(false) }}>
      {shown ? <>
        <Figure who={who} mood={mood} present={present} paused={panel} reading={out.reading} onGone={gone} />
        {small && present && <button type="button" className="av-call" aria-expanded={asking} aria-label={asking ? `بستن ${who.name}` : `پرسیدن از ${who.name}`} onClick={() => { if (!asking) return open(); setNear(false); setCard(false); quiet(); deaf(true) }} />}
        {present && <>
          {answer ? <div className="fa-panel av-card" role="region" aria-label={`پاسخ ${who.name}`}>
            <header><b>{who.name}</b>
              <button type="button" aria-label="ادامه در پنجرهٔ کامل گفت‌وگو" title="پنجرهٔ کامل گفت‌وگو" onClick={() => { setCard(false); setPanel(true) }}><Maximize2 size={16} aria-hidden /></button>
              <button type="button" aria-label="بستن پاسخ" onClick={() => { setCard(false); quiet() }}><X size={18} aria-hidden /></button></header>
            <div ref={list} className="av-body" aria-live="polite"><Answer key={last.id} t={last} out={out} silent={silent} voiceOk={speak} /></div>
          </div> : offers ? <div className="av-offers">{questions.slice(0, 3).map((q) => <button key={q} type="button" disabled={busy} onClick={() => { out.ready(); send(q) }}>{q}</button>)}</div>
            : hello ? <p className="av-hello" role="status">{greeting}</p> : null}
          {voice.error && <p className="av-err" role="alert">{voice.error}</p>}
          {asking && <form className="av-ask" data-on={voice.state} onSubmit={(e) => { e.preventDefault(); out.ready(); send(text) }}>
            {voice.state !== 'idle' ? <span role="status">{voice.state === 'hearing' ? 'می‌شنوم؛ پس از پایان دوباره بزنید' : 'در حال نوشتن گفتار'}</span>
              : write ? <input ref={box} value={text} maxLength={500} aria-label={`پرسش از ${who.name}`} placeholder={`از ${who.name} بپرسید`} autoComplete="off" onFocus={() => { setNear(true); setHello(false) }} onChange={(e) => setText(e.target.value)} /> : <span>برای پرسیدن، میکروفون را بزنید</span>}
            {speak && <button type="button" className="av-mic" style={{ ['--lv' as string]: voice.level }} disabled={busy || voice.state === 'writing'} aria-label={voice.state === 'hearing' ? 'پایان صحبت و پرسیدن' : 'پرسیدن با صدا'} onClick={() => { if (voice.state === 'hearing') return deaf(); setHello(false); out.ready(); quiet(); void voice.start() }}>{voice.state === 'writing' ? <Loader2 size={18} className="animate-spin" aria-hidden /> : voice.state === 'hearing' ? <Square size={16} aria-hidden /> : <Mic size={18} aria-hidden />}</button>}
            {write && voice.state === 'idle' && <button type="submit" className="av-send" disabled={busy || !text.trim()} aria-label="پرسیدن">{busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <ArrowUp size={18} aria-hidden />}</button>}
          </form>}
          <button type="button" className="av-away" aria-label={`کنار رفتن ${who.name}`} title={`کنار رفتن ${who.name}`} onClick={leave}><ChevronDown size={16} aria-hidden /></button>
        </>}
      </> : <button type="button" className="av-sign" aria-label={`باز کردن ${who.name}، دستیار فرین`} title={`${who.name}، دستیار فرین`} onClick={comeBack}>{emblem}</button>}
    </section>
  )
}
