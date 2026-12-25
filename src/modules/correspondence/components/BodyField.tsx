import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, CheckCheck, Loader2, Mic, Sparkles, SpellCheck, Square, Undo2, X } from 'lucide-react'
import { useSpeech } from '../../missions/components/useSpeech'
import { askEditor, services } from '../lib/corAi'
import { advice, apply, factGap, holds, insert, KIND_FA, rules, safeChanges, tidy, touched, type Around, type Change } from '../lib/proof'

const fa = (n: number) => n.toLocaleString('fa-IR')
interface Review { auto: number; changes: Change[]; tips: string[]; loading: boolean; asked: 'yes' | 'no' | 'failed' }

/** The text of a letter: typed or spoken, and read over before it goes out. Without `check` it is only a field that can be spoken into. */
export function BodyField({ id, label, rows, value, onChange, secret, check, children }: { id: string; label: string; rows: number; value: string; onChange: (v: string) => void; secret: boolean; check?: { projectId: string; subject: string; around: Around }; children?: ReactNode }) {
  const box = useRef<HTMLTextAreaElement>(null), now = useRef(value), at = useRef(value.length), alive = useRef(true), run = useRef(0), seen = useRef(false)
  now.current = value
  const [svc, setSvc] = useState({ editor: false, voice: false })
  const [live, setLive] = useState(''), [help, setHelp] = useState(false)
  const [back, setBack] = useState<{ before: string; after: string } | null>(null)
  const [rev, setRev] = useState<Review | null>(null)
  const [draft, setDraft] = useState<{ of: string; text: string } | 'loading' | 'failed' | null>(null)
  useEffect(() => { alive.current = true; void services().then((s) => alive.current && setSvc(s)); return () => { alive.current = false } }, [])

  /** a change made by the program: it can be taken back until the person types again */
  const write = (after: string, keep = true) => {
    if (after === now.current) return
    if (keep) setBack({ before: now.current, after })
    now.current = after; onChange(after)
  }
  const mic = useSpeech((said, part) => {
    setLive(part)
    if (!said) return
    const r = insert(now.current, Math.min(at.current, now.current.length), said)
    write(r.text, false); at.current = r.at
    requestAnimationFrame(() => { const b = box.current; if (b) { b.setSelectionRange(r.at, r.at); if (r.at === b.value.length) b.scrollTop = b.scrollHeight } })
  }, svc.voice)
  const { listening, stop } = mic
  useEffect(() => { if (secret && listening) stop() }, [secret, listening, stop])
  useEffect(() => { if (!listening) setLive('') }, [listening])

  const ai = !!check && svc.editor && !secret
  const review = async () => {
    if (!check) return
    const n = ++run.current, was = now.current, clean = tidy(was)
    write(clean); setDraft(null)
    const own = rules(clean), base = { auto: touched(was, clean), changes: own, tips: advice(clean, check.around) }
    setRev({ ...base, loading: ai, asked: 'no' })
    if (!ai) return
    const r = await askEditor<{ changes: unknown; advice: string[] }>('proof', check.projectId, check.subject, clean)
    if (!alive.current || n !== run.current) return
    const found = r ? safeChanges(clean, r.changes) : []
    // a word of the built-in list that stands inside a sentence the editor already corrects is not shown twice
    setRev({ ...base, changes: [...found, ...own.filter((c) => !found.some((f) => holds(f.from, c)))], tips: [...new Set([...base.tips, ...(r?.advice ?? [])])], loading: false, asked: r ? 'yes' : 'failed' })
  }
  const rewrite = async () => {
    if (!check) return
    const n = ++run.current, of = now.current
    setRev(null); setDraft('loading')
    const r = await askEditor<{ text: string }>('rewrite', check.projectId, check.subject, of)
    if (alive.current && n === run.current) setDraft(r?.text ? { of, text: tidy(r.text) } : 'failed')
  }
  // what the person has changed by hand in the meantime is no longer proposed
  const open = useMemo(() => rev?.changes.filter((c) => holds(value, c)) ?? [], [rev, value])
  const drop = (c: Change) => setRev((r) => r && { ...r, changes: r.changes.filter((x) => x !== c) })
  const gap = draft && typeof draft === 'object' ? factGap(draft.of, draft.text) : null
  const busy = rev?.loading || draft === 'loading'

  return (
    <div className="im-field cor-body">
      <label htmlFor={id}>{label}</label>
      <div className={`cor-write${listening ? ' is-live' : ''}`}>
        <textarea ref={box} id={id} rows={rows} value={value} onFocus={() => { seen.current = true }} onChange={(e) => { at.current = e.target.selectionStart; onChange(e.target.value) }} onSelect={(e) => { if (document.activeElement === e.currentTarget) at.current = e.currentTarget.selectionStart }} />
        {listening && <p className="cor-hear" aria-live="polite"><i aria-hidden />{live || 'می‌شنوم؛ بفرمایید…'}</p>}
        <div className="cor-tools">
          <button type="button" className={`cor-mic${listening ? ' is-on' : ''}`} aria-pressed={listening} disabled={secret || mic.state === 'transcribing' || (!mic.supported && !listening)} onClick={() => { if (listening) return mic.stop(); at.current = seen.current && box.current ? box.current.selectionStart : value.length; mic.start() }}>
            {listening ? <Square size={13} aria-hidden /> : mic.state === 'transcribing' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Mic size={14} aria-hidden />}{listening ? 'پایان گفتار' : mic.state === 'transcribing' ? 'در حال نوشتن…' : 'تایپ صوتی'}
          </button>
          {check && <button type="button" disabled={!value.trim() || busy || listening} onClick={() => void review()}>{rev?.loading ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <SpellCheck size={14} aria-hidden />}بررسی نگارش</button>}
          {ai && <button type="button" disabled={!value.trim() || busy || listening} onClick={() => void rewrite()}>{draft === 'loading' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Sparkles size={14} aria-hidden />}بازنویسی رسمی</button>}
          {back?.after === value && !listening && <button type="button" onClick={() => { write(back.before, false); setBack(null); setRev(null) }}><Undo2 size={14} aria-hidden />برگرداندن</button>}
          <button type="button" className="cor-how" aria-expanded={help} onClick={() => setHelp((x) => !x)}>راهنما</button>
        </div>
      </div>
      {help && <div className="cor-note cor-guide">
        <p>مکان‌نما را هر جای متن بگذارید و «تایپ صوتی» را بزنید؛ گفته‌ها همان‌جا نوشته می‌شود. برای نشانه‌ها بگویید: «ویرگول»، «نقطه» (در پایان جمله)، «نقطه سر خط»، «پاراگراف جدید»، «علامت سؤال»، «پرانتز باز»، «پرانتز بسته».</p>
        <p>صدا را سرویس گفتارِ مرورگر (گوگل، اپل یا مایکروسافت) به متن تبدیل می‌کند.{check && svc.editor && ' «بررسی نگارش» و «بازنویسی رسمی» موضوع و متن نامه را، بدون ایمیل و شمارهٔ تلفن و کارت، به سرویس هوش مصنوعی سامانه می‌فرستد.'} برای نامهٔ محرمانه هیچ‌کدام انجام نمی‌شود.</p>
      </div>}
      {secret ? <span className="im-helper">نامه محرمانه است: صدا و متن آن بیرون فرستاده نمی‌شود{check && ' و بررسی نگارش فقط با قواعد داخلی سامانه است'}.</span> : !mic.supported && <span className="im-helper">{mic.unsupportedReason}</span>}
      {mic.error && <span className="im-err" role="alert">{mic.error}</span>}
      {children && <span className="im-helper">{children}</span>}

      {rev && <section className="cor-rev" aria-label="نتیجهٔ بررسی نگارش">
        <header><b>{rev.loading ? 'در حال خواندن جمله‌ها…' : open.length ? `${fa(open.length)} پیشنهاد` : 'پیشنهاد دیگری نیست'}</b>
          {open.length > 1 && !rev.loading && <button type="button" className="im-btn" onClick={() => write(open.reduce((t, c) => (holds(t, c) ? apply(t, c) : t), now.current))}><CheckCheck size={14} aria-hidden /> پذیرش همه</button>}
          <button type="button" className="cor-x" aria-label="بستن نتیجهٔ بررسی" onClick={() => { run.current++; setRev(null) }}><X size={15} aria-hidden /></button></header>
        {rev.auto > 0 && <p className="cor-auto"><Check size={13} aria-hidden /> فاصله‌ها، نیم‌فاصله‌ها و حروف در {fa(rev.auto)} جا خودکار مرتب شد.</p>}
        {open.length > 0 && <ul>{open.map((c) => <li key={c.from}>
          <div><del>{c.from}</del><ins>{c.to}</ins><small><em>{KIND_FA[c.kind]}</em>{c.why}</small></div>
          <span><button type="button" className="cor-yes" onClick={() => write(apply(now.current, c))}><Check size={14} aria-hidden /> بپذیر</button><button type="button" onClick={() => drop(c)}>نه</button></span></li>)}</ul>}
        {rev.tips.length > 0 && <div className="cor-tips"><b>پیش از امضا ببینید</b><ul>{rev.tips.map((t) => <li key={t}>{t}</li>)}</ul></div>}
        {!rev.loading && rev.asked !== 'yes' && <p className="im-helper">{rev.asked === 'failed' ? 'ویراستار هوشمند پاسخ نداد؛ این نتیجه فقط از قواعد داخلی است. دوباره «بررسی نگارش» را بزنید.' : secret ? '' : 'ترتیب فعل و فاعل و روانی جمله را ویراستار هوشمند می‌سنجد که روی این سرور روشن نیست؛ این نتیجه از قواعد داخلی است.'}</p>}
      </section>}

      {draft && <section className="cor-rev" aria-label="بازنویسی رسمی نامه">
        <header><b>{draft === 'loading' ? 'در حال بازنویسی…' : draft === 'failed' ? 'بازنویسی انجام نشد' : 'متن پیشنهادی'}</b><button type="button" className="cor-x" aria-label="بستن متن پیشنهادی" onClick={() => { run.current++; setDraft(null) }}><X size={15} aria-hidden /></button></header>
        {draft === 'failed' && <p className="im-helper">ویراستار هوشمند پاسخ نداد. کمی بعد دوباره امتحان کنید؛ متن شما دست نخورده است.</p>}
        {typeof draft === 'object' && gap && <>
          <div className="cor-redo">{draft.text}</div>
          {gap.lost.length + gap.added.length > 0
            ? <p className="cor-note is-warn">{gap.lost.length > 0 && <>در متن تازه نیست: <bdi dir="ltr">{gap.lost.join(' , ')}</bdi>. </>}{gap.added.length > 0 && <>در متن شما نبود: <bdi dir="ltr">{gap.added.join(' , ')}</bdi>. </>}پیش از جایگزینی بررسی کنید.</p>
            : <p className="cor-auto"><Check size={13} aria-hidden /> همهٔ عددها، تاریخ‌ها و شماره‌ها با متن شما یکی است. معنای جمله‌ها را خودتان هم بخوانید.</p>}
          {draft.of !== value && <p className="im-helper">پس از درخواست بازنویسی، متن خود را تغییر داده‌اید؛ آن تغییر در متن پیشنهادی نیست.</p>}
          <div className="cor-row"><button type="button" className="im-btn im-btn-primary" onClick={() => { write(draft.text); setDraft(null) }}>جایگزین متن من شود</button><button type="button" className="im-btn" onClick={() => setDraft(null)}>متن خودم بماند</button></div>
        </>}
      </section>}
    </div>
  )
}
