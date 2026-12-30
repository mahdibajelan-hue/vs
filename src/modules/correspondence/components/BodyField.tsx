import { VoiceSwap } from '../../missions/components/VoiceNote'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, CheckCheck, Files, Loader2, FilePen, Languages, MessageSquareText, Mic, Reply, Sparkles, SpellCheck, Square, Undo2, X } from 'lucide-react'
import { blanks, PHRASES } from '../lib/phrases'
import { useSpeech } from '../../missions/components/useSpeech'
import { useCorStore } from '../store/useCorStore'
import { jalaliText } from '../../execution/lib/periods'
import { alike, askEditor, learn, lessons, refusal, services, SIZES, TONES, type Alike, type Size, type Tone } from '../lib/corAi'
import { advice, apply, claims, factGap, holds, insert, KIND_FA, noMarks, NO_LESSONS, rules, safeChanges, tidy, touched, type Around, type Change } from '../lib/proof'

const fa = (n: number) => n.toLocaleString('fa-IR')
type Kind = 'write' | 'rewrite' | 'reply'
interface Draft { kind: Kind; of: string; /** a subject for a letter written from nothing */ subject: string; text: string; open: string[]; lost: string[]; added: string[]; /** a failure of the other party that the writer did not speak of */ claims: string[] }
export interface Check { projectId: string; subject: string; /** the position and the company of the recipient, without his name */ to?: string; around: Around; /** the received letter this one answers */ answers?: { id: string; subject: string } | null; onEnglish: () => void; onSubject: (s: string) => void }
interface Review { auto: number; changes: Change[]; tips: string[]; loading: boolean; asked: 'yes' | 'no' | 'failed' }

/** how the letter speaks; choosing another one writes the text again */
const Tones = ({ value, onPick }: { value: Tone; onPick: (t: Tone) => void }) => <div className="im-seg" role="group" aria-label="لحن نامه">{TONES.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} className={value === k ? 'on' : ''} onClick={() => { if (k !== value) onPick(k) }}>{l}</button>)}</div>

/** The text of a letter: typed or spoken, and read over before it goes out. Without `check` it is only a field that can be spoken into. */
export function BodyField({ id, label, rows, value, onChange, secret, check, children }: { id: string; label: string; rows: number; value: string; onChange: (v: string) => void; secret: boolean; check?: Check; children?: ReactNode }) {
  const box = useRef<HTMLTextAreaElement>(null), now = useRef(value), at = useRef(value.length), alive = useRef(true), run = useRef(0), seen = useRef(false)
  now.current = value
  const [svc, setSvc] = useState({ editor: false, voice: false })
  const [live, setLive] = useState(''), [help, setHelp] = useState(false)
  const [back, setBack] = useState<{ before: string; after: string } | null>(null)
  const [rev, setRev] = useState<Review | null>(null)
  const [draft, setDraft] = useState<Draft | 'loading' | 'failed' | null>(null), [tone, setTone] = useState<Tone>('polite'), [size, setSize] = useState<Size>('normal'), last = useRef<Kind>('rewrite')
  /** the panel of «نوشتن نامه»: what the writer wants to say, in his own words; null: closed */
  const [brief, setBrief] = useState<string | null>(null)
  const [plan, setPlan] = useState<{ points: string; /** the text of the received letter; null: not read yet */ incoming: string | null } | null>(null)
  /** letters of the company like this one; null: closed */
  const [kin, setKin] = useState<Alike[] | 'loading' | 'failed' | null>(null)
  const [known, setKnown] = useState(NO_LESSONS), [ready, setReady] = useState(false)
  const forLetter = !!check
  useEffect(() => { let on = true; if (forLetter) void lessons().then((x) => { if (on) setKnown(x) }); return () => { on = false } }, [forLetter])
  useEffect(() => { alive.current = true; void services().then((s) => alive.current && setSvc(s)); return () => { alive.current = false } }, [])

  /** a change made by the program: it can be taken back until the person types again */
  const write = (after: string, keep = true) => {
    if (after === now.current) return
    if (keep) setBack({ before: now.current, after })
    now.current = after; onChange(after)
  }
  const terms = useCorStore((s) => s.terms) ?? [], openLetter = useCorStore((s) => s.open)
  const mic = useSpeech((said, part) => {
    setLive(part)
    if (!said) return
    const r = insert(now.current, Math.min(at.current, now.current.length), said)
    write(r.text, false); at.current = r.at
    requestAnimationFrame(() => { const b = box.current; if (b) { b.setSelectionRange(r.at, r.at); if (r.at === b.value.length) b.scrollTop = b.scrollHeight } })
  }, svc.voice, { place: 'letters', hint: () => [check?.subject && `موضوع: ${check.subject}`, terms.length > 0 && `نام‌ها: ${terms.slice(0, 40).map((t) => t.term).join('، ')}`, now.current.trim() && `پیش از این: ${now.current.trim().slice(-250)}`].filter(Boolean).join('\n') })
  const { listening, stop } = mic
  useEffect(() => { if (secret && listening) stop() }, [secret, listening, stop])
  useEffect(() => { if (!listening) setLive('') }, [listening])

  const ai = !!check && svc.editor && !secret
  const review = async () => {
    if (!check) return
    const n = ++run.current, was = now.current, clean = tidy(was)
    write(clean); setDraft(null)
    const own = rules(clean, terms, known), base = { auto: touched(was, clean), changes: own, tips: advice(clean, check.around) }
    setRev({ ...base, loading: ai, asked: 'no' })
    if (!ai) return
    const r = await askEditor<{ changes: unknown; advice: string[] }>('proof', check.projectId, { subject: check.subject, body: clean, terms })
    if (!alive.current || n !== run.current) return
    const found = r ? safeChanges(clean, r.changes) : []
    // a word of the built-in list that stands inside a sentence the editor already corrects is not shown twice
    setRev({ ...base, changes: [...found, ...own.filter((c) => !found.some((f) => holds(f.from, c)))], tips: [...new Set([...base.tips, ...(r?.advice ?? [])])], loading: false, asked: r ? 'yes' : 'failed' })
  }
  const compose = async (kind: Kind, t: Tone) => {
    if (!check || (kind === 'reply' && !plan)) return
    const n = ++run.current, of = now.current, points = kind === 'write' ? brief ?? '' : plan?.points ?? '', incoming = { subject: check.answers?.subject ?? '', body: plan?.incoming ?? '' }
    last.current = kind; setTone(t); setRev(null); setDraft('loading')
    const r = await askEditor<{ text: string; open: string[]; subject?: string }>(kind, check.projectId, { subject: check.subject, body: of, terms, tone: t, to: check.to, ...(kind === 'reply' ? { points, incoming } : kind === 'write' ? { points, size } : {}) })
    if (!alive.current || n !== run.current) return
    if (!r?.text) { setDraft('failed'); return }
    const text = tidy(r.text), mine = noMarks(kind === 'write' ? points : `${of}\n${points}`), out = noMarks(text)
    // what the writer gave has to be there; a figure may come from him or from the letter that is answered
    setDraft({ kind, of, text, subject: r.subject?.trim() ?? '', open: r.open ?? [], lost: factGap(mine, out).lost, added: factGap(`${mine}\n${check.subject}\n${incoming.subject}\n${incoming.body}`, out).added, claims: claims(`${mine}\n${check.subject}\n${incoming.body}`, out) })
  }
  const findKin = async () => {
    if (!check) return
    setBrief(null); setPlan(null); setRev(null); setDraft(null); setKin('loading')
    const list = await alike(check.projectId, check.subject)
    if (alive.current) setKin((k) => (k === 'loading' ? list ?? 'failed' : k))
  }
  const answers = check?.answers ?? null
  const planReply = async () => {
    if (!answers) return
    mic.stop(); setRev(null); setDraft(null); setBrief(null); setPlan({ points: '', incoming: null })
    const o = await openLetter(answers.id)
    if (alive.current) setPlan((p) => p && { ...p, incoming: o?.text.body ?? '' })
  }
  // what the person has changed by hand in the meantime is no longer proposed
  const open = useMemo(() => rev?.changes.filter((c) => holds(value, c)) ?? [], [rev, value])
  const lesson = (list: Change[], ok: boolean) => learn(list.filter((c) => c.kind !== 'term').map((c) => ({ w: c.from, g: c.to, ok })))
  /** a ready sentence, on a line of its own where the cursor stands */
  const place = (t: string) => { const b = box.current, i = seen.current && b ? b.selectionStart : now.current.length, before = now.current.slice(0, i).replace(/[ \t]+$/, ''), after = now.current.slice(i).replace(/^[ \t]+/, ''), head = before + (before && !before.endsWith('\n') ? '\n' : '') + t; write(head + (after && !after.startsWith('\n') ? '\n' : '') + after); at.current = head.length }
  const drop = (c: Change) => { lesson([c], false); setRev((r) => r && { ...r, changes: r.changes.filter((x) => x !== c) }) }
  const gap = draft && typeof draft === 'object' ? draft : null
  const busy = rev?.loading || draft === 'loading'

  return (
    <div className="im-field cor-body">
      <label htmlFor={id}>{label}</label>
      <div className={`cor-write${listening ? ' is-live' : ''}`}>
        <textarea ref={box} id={id} rows={rows} value={value} onFocus={() => { seen.current = true }} onChange={(e) => { at.current = e.target.selectionStart; onChange(e.target.value) }} onSelect={(e) => { if (document.activeElement === e.currentTarget) at.current = e.currentTarget.selectionStart }} />
        {listening && <p className="cor-hear" aria-live="polite"><i aria-hidden />{live || (mic.pending ? 'می‌شنوم؛ گفتهٔ قبلی در حال نوشته شدن است…' : mic.engine === 'server' ? 'می‌شنوم؛ با هر مکث کوتاه، متن نوشته می‌شود…' : 'می‌شنوم؛ بفرمایید…')}</p>}
        <div className="cor-tools">
          <button type="button" className={`cor-mic${listening ? ' is-on' : ''}`} aria-pressed={listening} disabled={secret || mic.state === 'transcribing' || (!mic.supported && !listening)} onClick={() => { if (listening) return mic.stop(); at.current = seen.current && box.current ? box.current.selectionStart : value.length; mic.start() }}>
            {listening ? <Square size={13} aria-hidden /> : mic.state === 'transcribing' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Mic size={14} aria-hidden />}{listening ? 'پایان گفتار' : mic.state === 'transcribing' ? 'در حال نوشتن…' : 'تایپ صوتی'}
          </button>
          {ai && <button type="button" className="cor-main-tool" aria-expanded={brief !== null} disabled={busy || listening} onClick={() => { if (brief !== null) return setBrief(null); setRev(null); setDraft(null); setPlan(null); setKin(null); setBrief(value) }}>{draft === 'loading' && last.current === 'write' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <FilePen size={14} aria-hidden />}نوشتن نامه</button>}
          {check && <button type="button" disabled={!value.trim() || busy || listening} onClick={() => void review()}>{rev?.loading ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <SpellCheck size={14} aria-hidden />}بررسی نگارش</button>}
          {check && <button type="button" aria-expanded={kin !== null} disabled={!check.subject.trim() || kin === 'loading' || busy || listening} title={check.subject.trim() ? undefined : 'اول موضوع نامه را بنویسید'} onClick={() => { if (kin) setKin(null); else void findKin() }}>{kin === 'loading' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Files size={14} aria-hidden />}نامه‌های مشابه</button>}
          {check && <button type="button" aria-expanded={ready} disabled={listening} onClick={() => setReady((x) => !x)}><MessageSquareText size={14} aria-hidden />جمله‌های آماده</button>}
          {ai && <button type="button" disabled={!value.trim() || busy || listening} onClick={() => void compose('rewrite', tone)}>{draft === 'loading' && last.current === 'rewrite' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Sparkles size={14} aria-hidden />}بازنویسی رسمی</button>}
          {ai && answers && <button type="button" aria-expanded={!!plan} disabled={busy || listening} onClick={() => { if (plan) setPlan(null); else void planReply() }}><Reply size={14} aria-hidden />پیش‌نویس پاسخ</button>}
          {ai && <button type="button" disabled={!value.trim() || listening} onClick={check?.onEnglish}><Languages size={14} aria-hidden />نسخهٔ انگلیسی</button>}
          {back?.after === value && !listening && <button type="button" onClick={() => { write(back.before, false); setBack(null); setRev(null) }}><Undo2 size={14} aria-hidden />برگرداندن</button>}
          <button type="button" className="cor-how" aria-expanded={help} onClick={() => setHelp((x) => !x)}>راهنما</button>
        </div>
      </div>
      {help && <div className="cor-note cor-guide">
        <p>مکان‌نما را هر جای متن بگذارید و «تایپ صوتی» را بزنید؛ گفته‌ها همان‌جا نوشته می‌شود. برای نشانه‌ها بگویید: «ویرگول»، «نقطه» (در پایان جمله)، «نقطه سر خط»، «پاراگراف جدید»، «علامت سؤال»، «پرانتز باز»، «پرانتز بسته».</p>
        <p>{svc.voice ? 'صدا در هر مکث به مدل هوش مصنوعیِ وصل به سرور فرستاده و نوشته می‌شود؛ خود صدا نگه داشته نمی‌شود.' : 'صدا را سرویس گفتار مرورگر به متن تبدیل می‌کند.'}{check && svc.editor && ' «نوشتن نامه»، «بررسی نگارش»، «بازنویسی رسمی»، «پیش‌نویس پاسخ» و «نسخهٔ انگلیسی» موضوع و متن نامه را، بدون ایمیل و شمارهٔ تلفن و کارت، به سرویس پردازش متنِ بیرون از این سامانه می‌فرستند؛ سمت و سازمان گیرنده هم فرستاده می‌شود؛ پیش‌نویس پاسخ، متن نامهٔ وارده و نسخهٔ انگلیسی، نام گیرنده را هم می‌فرستد.'} برای نامهٔ محرمانه هیچ‌چیز بیرون فرستاده نمی‌شود.</p>
      </div>}
      {!secret && mic.supported && <span className="im-helper"><VoiceSwap speech={mic} className="im-btn im-btn-sm cor-again" /></span>}
      {secret ? <span className="im-helper">نامه محرمانه است: صدا و متن آن بیرون فرستاده نمی‌شود.</span> : !mic.supported && <span className="im-helper">{mic.unsupportedReason}</span>}
      {mic.error && <span className="im-err" role="alert">{mic.error}{mic.again && <button type="button" className="im-btn im-btn-sm cor-again" onClick={mic.again}>دوباره بنویس</button>}</span>}
      {children && <span className="im-helper">{children}</span>}

      {ready && <section className="cor-rev" aria-label="جمله‌های آماده"><header><b>جمله‌های آماده</b><button type="button" className="cor-x" aria-label="بستن جمله‌های آماده" onClick={() => setReady(false)}><X size={15} aria-hidden /></button></header>
        <p className="im-helper">جمله در جای مکان‌نما نوشته می‌شود؛ جای «…» را خودتان پر کنید.</p>
        <div className="cor-ready">{known.phrases.length > 0 && <div><b>پرکاربرد در نامه‌های شما</b>{known.phrases.slice(0, 8).map((x) => <button key={x.text} type="button" onClick={() => place(x.text)}>{x.text}</button>)}</div>}{PHRASES.map(([k, list]) => <details key={k}><summary>{k}</summary><div>{list.map((t) => <button key={t} type="button" onClick={() => place(t)}>{t}</button>)}</div></details>)}</div></section>}

      {kin && kin !== 'loading' && <section className="cor-rev" aria-label="نامه‌های مشابه"><header><b>{kin === 'failed' ? 'جست‌وجو انجام نشد' : kin.length ? 'نامه‌های مشابه خودتان' : 'نامهٔ مشابهی نیست'}</b><button type="button" className="cor-x" aria-label="بستن نامه‌های مشابه" onClick={() => setKin(null)}><X size={15} aria-hidden /></button></header>
        <p className="im-helper">{kin === 'failed' ? 'کمی بعد دوباره امتحان کنید.' : kin.length ? 'از نامه‌های صادرشدهٔ شرکت و بدون هوش مصنوعی. به جای هر تاریخ، شماره و عدد، جای خالی مثل [تاریخ] می‌آید؛ نام‌ها را هم خودتان بررسی کنید.' : 'هنوز نامهٔ صادرشده‌ای با موضوع نزدیک به این ندارید. با هر نامه‌ای که صادر می‌شود، این فهرست کامل‌تر می‌شود.'}</p>
        {kin !== 'failed' && kin.length > 0 && <ul className="cor-kin">{kin.map((k) => <li key={k.id}><div><b>{k.subject}</b>{k.date && <small>{jalaliText(k.date)}</small>}<p>{k.body}</p></div><button type="button" className="im-btn im-btn-sm" onClick={() => { write(blanks(k.body)); setKin(null) }}>{value.trim() ? 'جایگزین متن من شود' : 'با این متن شروع کن'}</button></li>)}</ul>}</section>}

      {brief !== null && check && <section className="cor-rev" aria-label="نوشتن نامه">
        <header><b>{check.subject.trim() ? `نامه با موضوع «${check.subject.trim()}»` : 'نوشتن نامه'}</b><button type="button" className="cor-x" aria-label="بستن نوشتن نامه" onClick={() => setBrief(null)}><X size={15} aria-hidden /></button></header>
        <BodyField id={`${id}-brief`} label="چه می‌خواهید بگویید؟" rows={3} value={brief} secret={secret} onChange={setBrief}>{check.subject.trim() ? 'اختیاری؛ اگر خالی بماند، نامه از روی موضوع نوشته می‌شود. مهلت، عدد و خواسته را هر طور که راحتید بگویید.' : 'موضوع نامه خالی است؛ اینجا به زبان خودتان بگویید نامه دربارهٔ چیست.'}</BodyField>
        <div className="cor-row"><Tones value={tone} onPick={setTone} /><div className="im-seg" role="group" aria-label="اندازهٔ نامه">{SIZES.map(([k, l]) => <button key={k} type="button" aria-pressed={size === k} className={size === k ? 'on' : ''} onClick={() => setSize(k)}>{l}</button>)}</div>
          <button type="button" className="im-btn im-btn-primary" disabled={busy || (!brief.trim() && !check.subject.trim())} onClick={() => void compose('write', tone)}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} نامه را بنویس</button></div>
      </section>}

      {plan && answers && <section className="cor-rev" aria-label="پیش‌نویس پاسخ">
        <header><b>پاسخ به «{answers.subject}»</b><button type="button" className="cor-x" aria-label="بستن پیش‌نویس پاسخ" onClick={() => setPlan(null)}><X size={15} aria-hidden /></button></header>
        <BodyField id={`${id}-points`} label="نظر شما دربارهٔ این نامه" rows={3} value={plan.points} secret={secret} onChange={(points) => setPlan((p) => p && { ...p, points })}>چند جملهٔ کوتاه بس است؛ تصمیم، تاریخ و دلیل فقط از گفتهٔ شما می‌آید.</BodyField>
        {plan.incoming === '' && <p className="cor-note is-warn">خلاصهٔ این نامهٔ وارده ثبت نشده است؛ پاسخ فقط از روی موضوع آن و نظر شما نوشته می‌شود.</p>}
        <div className="cor-row"><Tones value={tone} onPick={setTone} /><button type="button" className="im-btn im-btn-primary" disabled={!plan.points.trim() || plan.incoming === null || busy} onClick={() => void compose('reply', tone)}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} نوشتن پاسخ</button></div>
      </section>}

      {rev && <section className="cor-rev" aria-label="نتیجهٔ بررسی نگارش">
        <header><b>{rev.loading ? 'در حال خواندن جمله‌ها…' : open.length ? `${fa(open.length)} پیشنهاد` : 'پیشنهاد دیگری نیست'}</b>
          {open.length > 1 && !rev.loading && <button type="button" className="im-btn" onClick={() => { lesson(open, true); write(open.reduce((t, c) => (holds(t, c) ? apply(t, c) : t), now.current)) }}><CheckCheck size={14} aria-hidden /> پذیرش همه</button>}
          <button type="button" className="cor-x" aria-label="بستن نتیجهٔ بررسی" onClick={() => { run.current++; setRev(null) }}><X size={15} aria-hidden /></button></header>
        {rev.auto > 0 && <p className="cor-auto"><Check size={13} aria-hidden /> فاصله‌ها، نیم‌فاصله‌ها و حروف در {fa(rev.auto)} جا خودکار مرتب شد.</p>}
        {open.length > 0 && <ul>{open.map((c) => <li key={c.from}>
          <div><del>{c.from}</del><ins>{c.to}</ins><small><em>{KIND_FA[c.kind]}</em>{c.why}</small></div>
          <span><button type="button" className="cor-yes" onClick={() => { lesson([c], true); write(apply(now.current, c)) }}><Check size={14} aria-hidden /> بپذیر</button><button type="button" onClick={() => drop(c)}>نه</button></span></li>)}</ul>}
        {rev.tips.length > 0 && <div className="cor-tips"><b>پیش از امضا ببینید</b><ul>{rev.tips.map((t) => <li key={t}>{t}</li>)}</ul></div>}
        {rev.asked === 'failed' && <p className="im-helper">{refusal || 'بررسی جمله‌ها کامل نشد؛ دوباره «بررسی نگارش» را بزنید.'}</p>}
      </section>}

      {draft && <section className="cor-rev" aria-label="متن پیشنهادی نامه">
        <header><b>{draft === 'loading' ? 'در حال نوشتن…' : draft === 'failed' ? 'نوشتن انجام نشد' : 'متن پیشنهادی'}</b><button type="button" className="cor-x" aria-label="بستن متن پیشنهادی" onClick={() => { run.current++; setDraft(null) }}><X size={15} aria-hidden /></button></header>
        {draft === 'failed' && <p className="im-helper">{refusal || 'کمی بعد دوباره امتحان کنید؛ متن شما دست نخورده است.'}</p>}
        {typeof draft === 'object' && gap && <>
          <Tones value={tone} onPick={(t) => void compose(draft.kind, t)} />
          {draft.kind === 'write' && draft.subject && draft.subject !== check?.subject.trim() && <p className="cor-note cor-row"><span>موضوع پیشنهادی: <b>{draft.subject}</b></span><button type="button" className="im-btn im-btn-sm" onClick={() => check?.onSubject(draft.subject)}>همین موضوع شود</button></p>}
          <div className="cor-redo">{draft.text}</div>
          {draft.claims.length > 0 && <p className="cor-note is-warn"><b>بررسی کنید:</b> متن می‌گوید طرف مقابل کاری را انجام نداده یا تخلف کرده است («{draft.claims.join('»، «')}»)، ولی شما چنین چیزی نگفته بودید. اگر درست نیست، این جمله را بردارید.</p>}
          {gap.lost.length + gap.added.length > 0
            ? <p className="cor-note is-warn">{gap.lost.length > 0 && <>در متن تازه نیست: <bdi dir="ltr">{gap.lost.join(' , ')}</bdi>. </>}{gap.added.length > 0 && <>در متن شما نبود: <bdi dir="ltr">{gap.added.join(' , ')}</bdi>. </>}پیش از جایگزینی بررسی کنید.</p>
            : <p className="cor-auto"><Check size={13} aria-hidden /> {draft.kind === 'write' ? 'عدد، تاریخ یا شماره‌ای از خود اضافه نکرده است. خواسته‌ها را پیشنهاد داده؛ پیش از امضا بخوانید و هر چه لازم نیست بردارید.' : 'همهٔ عددها، تاریخ‌ها و شماره‌ها با متن شما یکی است. معنای جمله‌ها را خودتان هم بخوانید.'}</p>}
          {draft.open.length > 0 && <div className="cor-tips"><b>هنوز در نامه نیست</b><ul>{draft.open.map((t) => <li key={t}>{t}</li>)}</ul></div>}
          {draft.of !== value && draft.kind !== 'write' && <p className="im-helper">پس از این درخواست، متن خود را تغییر داده‌اید؛ آن تغییر در متن پیشنهادی نیست.</p>}
          <div className="cor-row"><button type="button" className="im-btn im-btn-primary" onClick={() => { write(draft.text); if (draft.subject && !check?.subject.trim()) check?.onSubject(draft.subject); setDraft(null); setPlan(null); setBrief(null) }}>{value.trim() ? 'جایگزین متن من شود' : 'در نامه بگذار'}</button><button type="button" className="im-btn" onClick={() => setDraft(null)}>{value.trim() ? 'متن خودم بماند' : 'نه'}</button></div>
        </>}
      </section>}
    </div>
  )
}
