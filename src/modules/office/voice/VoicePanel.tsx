import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Check, ChevronDown, FileAudio, Loader2, Lock, Mic, Pause, Pencil, Play, Plus, Search, Sparkles, Square, StickyNote, Trash2, Upload, UserCheck, Users, WandSparkles, X } from 'lucide-react'
import { formatJalaliFa } from '../../../lib/jalali'
import { supabase } from '../../../lib/supabaseClient'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { MicButton, appendText } from '../minutes/Dictation'
import { newId, useMinutesStore, type Draft, type MPerson, type MRes } from '../minutes/useMinutesStore'
import { byName, plain } from '../../../../supabase/functions/office-voice/mind'
import { sameVoice, useVoice, type VItem, type VSegment, type VSpeaker } from './useVoice'
import { panelShown } from './pill'
import './voice.css'

const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), p = (x: number) => String(x).padStart(2, '0'); return fa(`${h ? `${h}:` : ''}${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`) }
const KIND: Record<VItem['kind'], string> = { resolution: 'مصوبه', decision: 'تصمیم', commitment: 'تعهد', action: 'اقدام', followup: 'نیازمند پیگیری', disagreement: 'اختلاف‌نظر', open: 'موضوع باز' }
/** the order of the proposals, with what each kind means and where it goes */
const GROUPS: { k: VItem['kind']; t: string; say: string; put: string; rtype?: string }[] = [
  { k: 'resolution', t: 'مصوبه‌ها', say: 'جلسه رسماً تصویب کرد', put: 'ثبت مصوبه', rtype: 'resolution' },
  { k: 'commitment', t: 'تعهدها', say: 'کسی خودش انجام کاری را پذیرفت', put: 'ثبت تعهد', rtype: 'commitment' },
  { k: 'action', t: 'اقدام‌ها', say: 'کاری که به دیگری سپرده شد', put: 'ثبت اقدام', rtype: 'executive_action' },
  { k: 'decision', t: 'تصمیم‌ها', say: 'تصمیمی که کار تازه‌ای برای کسی ندارد', put: 'ثبت تصمیم', rtype: 'decision' },
  { k: 'followup', t: 'نیازمند پیگیری', say: 'باید دنبال شود، ولی به کسی سپرده نشد', put: 'ثبت برای پیگیری', rtype: 'review_request' },
  { k: 'disagreement', t: 'اختلاف‌نظرها', say: 'نظرها یکی نشد', put: 'ثبت در توضیحات موضوع' },
  { k: 'open', t: 'موضوع‌های باز', say: 'مطرح شد و تصمیمی گرفته نشد', put: 'ثبت در توضیحات موضوع' },
]
const TRUST = { sure: { t: 'صریح در مذاکرات', c: 'var(--ofc-green)' }, check: { t: 'نیازمند تأیید دبیر', c: 'var(--ofc-amber)' }, open: { t: 'نیازمند تعیین تکلیف', c: 'var(--ofc-rose)' } }
const TINT = ['var(--ofc-blue)', 'var(--ofc-teal)', 'var(--ofc-amber)', 'var(--ofc-violet)', 'var(--ofc-sky)', 'var(--ofc-rose)', 'var(--ofc-green)', 'var(--ofc-slate)']
const CONSENT = 'رضایت می‌دهم ویژگی‌های صدای من (نه خود صدا) در سامانهٔ فرین نگه داشته شود تا در جلسات بعدی گویندهٔ بخش‌های من پیشنهاد شود. هر زمان بخواهم آن را حذف می‌کنم.'
type Side = 'people' | 'items' | 'talk' | 'sound'

export interface VoicePanelProps {
  minutesId: string; people: MPerson[]; topics: { id: string; title: string }[]
  /** the draft that accepted proposals go into; without it the panel only shows */ change?: (fn: (x: Draft) => Draft) => void
  /** the minutes must be in the database before a recording can hang on them */ ensureSaved?: () => Promise<boolean>
  blankRes?: (minutesId: string, p: Partial<MRes>) => MRes; /** the resolutions that are in the draft now */ resIds?: string[]; /** recording is allowed by the settings */ on?: boolean; /** where the talk is only shown: opens the draft with the assistant */ onWork?: () => void; /** a turn to show first */ focus?: string | null; boss?: boolean
}

/** the voices that say something, or were given a name by hand; a voice left over from a split has nothing to show */
const heardOf = (v: { speakers: VSpeaker[]; segments: VSegment[] }) => v.speakers.filter((s) => s.person_id || s.name || v.segments.some((x) => x.speaker_id === s.id))

/**
 * «دستیار جلسه» — records the meeting, shows the talk as one text with its speakers and times, and proposes resolutions from it. It stands beside
 * the five steps of the form and changes nothing in them by itself: what the secretary accepts goes into the same topics and resolutions.
 */
export function VoicePanel({ minutesId, people, topics, change, ensureSaved, blankRes, resIds, on = true, focus, boss, onWork }: VoicePanelProps) {
  const v = useVoice(), edit = !!change
  const [side, setSide] = useState<Side>('people'), [q, setQ] = useState(''), [told, setTold] = useState(false), [inside, setInside] = useState(false), [busy, setBusy] = useState(''), [hot, setHot] = useState<string[]>([])
  const pick = useRef<HTMLInputElement>(null), rows = useRef(new Map<string, HTMLElement>())
  useEffect(() => { void useVoice.getState().open(minutesId, edit); return () => useVoice.getState().quiet() }, [minutesId, edit])
  useEffect(() => panelShown(), [])
  const go = (ids: string[]) => { setQ(''); setHot(ids); requestAnimationFrame(() => rows.current.get(ids[0])?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })) }
  const ready = v.segments.length > 0
  useEffect(() => { if (focus && ready) go([focus]) }, [focus, ready])

  const nameOf = (s: VSpeaker | undefined) => { if (!s) return 'نامشخص'; const p = people.find((x) => x.id === s.person_id); return p ? p.name : s.name || `گویندهٔ ناشناس ${fa(s.n)}` }
  const speaker = (id: string | null) => v.speakers.find((s) => s.id === id)
  const live = v.live?.minutes === minutesId ? v.live : null, fresh = v.segments.filter((s) => (s.state === 'new' && !v.records.find((r) => r.id === s.record_id)?.inside) || s.state === 'failed').length, onWay = v.segments.filter((s) => s.state === 'wait' || s.state === 'work').length, written = v.segments.filter((s) => s.state === 'done').length, none = v.segments.filter((s) => s.state === 'empty' && !v.records.find((r) => r.id === s.record_id)?.inside).length
  const stage = !v.segments.length ? 0 : !written ? 1 : v.runs[0]?.state !== 'done' ? 2 : 3
  const open = v.items.filter((i) => i.state === 'new').length, run = v.runs[0]
  const found = useMemo(() => { const t = plain(q); return t ? v.segments.filter((s) => plain(`${s.text} ${s.note} ${nameOf(speaker(s.speaker_id))}`).includes(t)) : v.segments }, [q, v.segments, v.speakers, people]) // eslint-disable-line react-hooks/exhaustive-deps
  const did = async (k: string, f: () => Promise<unknown>) => { setBusy(k); try { await f() } catch { /* the message is in the store */ } finally { setBusy('') } }
  const build = (again: boolean) => did('write', async () => { setSide('items'); await ensureSaved?.(); await v.build(again) })
  const begin = (f: () => Promise<void>) => did('start', async () => { if (ensureSaved && !(await ensureSaved())) { useVoice.setState({ error: 'اول در «اطلاعات جلسه» عنوان و تاریخ را بنویسید تا پیش‌نویس ذخیره شود.' }); return } await f(); setTold(false) })
  const elsewhere = v.live && !live, hush = !!live && !!v.records.find((r) => r.id === live.record)?.inside, along = !!live && v.follow && !hush

  return (
    <section className="vc" aria-label="دستیار جلسه">
      {edit && (on || live) && <div className={`vc-bar${live ? ' is-live' : ''}`}>
        {live ? <>
          <span className={`vc-dot${live.paused ? ' is-paused' : ''}`} aria-hidden />
          <b className="vc-clock" aria-label="زمان ضبط">{clock(live.ms)}</b>
          <span className="vc-level" aria-hidden><i style={{ transform: `scaleX(${live.level})` }} /></span>
          <span className="vc-say" role="status">{live.paused ? 'ضبط موقتاً متوقف است' : live.ms > 4000 && live.level < 0.03 ? 'صدایی شنیده نمی‌شود؛ میکروفون را نزدیک‌تر بگذارید' : 'در حال ضبط'}</span>
          {!hush && <button type="button" className={`ofc-btn${along ? ' vc-along' : ''}`} aria-pressed={along} disabled={!along && !v.engine?.voice} title={along ? 'با زدن دوباره، نوشتن هم‌زمان متوقف می‌شود؛ ضبط ادامه دارد' : undefined} onClick={() => v.along(!along)}>{along ? <Check size={15} /> : <WandSparkles size={15} />} {along ? 'نوشتن هم‌زمان روشن است' : 'نوشتن و تحلیل هم‌زمان'}</button>}
          <button type="button" className="ofc-btn" onClick={v.pause}>{live.paused ? <><Play size={15} /> ادامه</> : <><Pause size={15} /> توقف موقت</>}</button>
          <button type="button" className="ofc-btn is-primary" onClick={() => void v.stop()}><Square size={14} /> پایان ضبط</button>
        </> : <>
          <button type="button" className="vc-rec" disabled={!told || busy === 'start' || !!v.live || v.reading !== null} onClick={() => void begin(() => v.start(minutesId, { inside }))}>{busy === 'start' ? <Loader2 size={17} className="animate-spin" /> : <Mic size={17} />} شروع ضبط جلسه</button>
          <button type="button" className="vc-rec" disabled={!told || inside || !v.engine?.voice || busy === 'start' || !!v.live || v.reading !== null} onClick={() => void begin(() => v.start(minutesId, { inside, along: true }))}><WandSparkles size={17} /> ضبط با نوشتن و تحلیل هم‌زمان</button>
          <button type="button" className="ofc-btn" disabled={!told || busy === 'start' || !!v.live || v.reading !== null} onClick={() => pick.current?.click()}><Upload size={15} /> فایل صوتی</button>
          <input ref={pick} type="file" hidden accept="audio/*,video/mp4,video/webm,.m4a,.mp3,.wav,.ogg,.opus,.aac,.flac" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void begin(() => v.addFile(minutesId, f, { inside })) }} />
          <div className="vc-opts">
            <label className="mn-check"><input type="checkbox" checked={told} onChange={(e) => setTold(e.target.checked)} /> به حاضران گفته شد که صدای جلسه ضبط می‌شود</label>
            <label className="mn-check"><input type="checkbox" checked={inside} onChange={(e) => setInside(e.target.checked)} /> جلسهٔ محرمانه است؛ صدا و متن به هوش مصنوعی فرستاده نشود</label>
            {!told && <small>برای روشن شدن دکمه‌های ضبط، اول گزینهٔ «به حاضران گفته شد…» را بزنید.</small>}
            {told && inside && <small>در جلسهٔ محرمانه، نوشتن هم‌زمان خاموش است؛ چون صدا نباید به هوش مصنوعی فرستاده شود.</small>}
            {told && !inside && (v.engine?.voice ? <small>در «نوشتن هم‌زمان»، صدای جلسه همان هنگام ضبط، بخش‌بخش به «{v.engine.engine}» در {v.engine.host} فرستاده می‌شود.</small> : v.engine && <small>نوشتن هم‌زمان در دسترس نیست؛ مدل تبدیل صدا برای جلسات وصل یا روشن نیست.</small>)}
            {v.toolsReady && <small className="vc-ok"><Check size={12} aria-hidden /> ابزار تشخیص گوینده‌ها روی این دستگاه آماده است.</small>}
          </div>
        </>}
      </div>}
      {edit && live && live.ms < 60_000 && <p className="ofc-hint">بهتر است هر نفر در آغاز، نام و سمت خود را بگوید («بنده … هستم، …»)؛ دستیار از آن برای پیشنهاد نام گوینده‌ها استفاده می‌کند.</p>}
      {along && <p className="vc-note" role="status"><WandSparkles size={14} aria-hidden /> {written ? `تا اینجا ${fa(written)} بخش از گفتار نوشته شده است.` : 'نخستین بخش متن حدود یک دقیقه پس از آغاز گفتار نوشته می‌شود.'} با «پایان ضبط»، بقیهٔ متن نوشته می‌شود و مصوبات خودکار پیشنهاد می‌شود.</p>}
      {elsewhere && <p className="vc-note"><AlertTriangle size={14} aria-hidden /> ضبط یک صورت‌جلسهٔ دیگر در جریان است؛ اول آن را پایان دهید.</p>}
      {v.tools !== null && <p className="vc-note" role="status"><Loader2 size={14} className="animate-spin" aria-hidden /> دریافت ابزار تشخیص گوینده‌ها: {fa(Math.round(v.tools * 100))}٪؛ فقط بار اول روی این دستگاه لازم است. می‌توانید ضبط را شروع کنید.</p>}
      {(v.queue > 0 || v.reading !== null || v.stuck) && <p className={`vc-note${v.stuck ? ' is-warn' : ''}`} role="status">{v.stuck ? <AlertTriangle size={14} aria-hidden /> : <Loader2 size={14} className="animate-spin" aria-hidden />}
        {v.stuck || (v.reading !== null ? `خواندن فایل: ${fa(Math.round(v.reading * 100))}٪؛ صفحه را باز نگه دارید.` : `${fa(v.queue)} بخش صدا در حال جداسازی گوینده‌ها و بارگذاری است؛ می‌توانید به کار خود ادامه دهید.`)}
        {v.stuck && <button type="button" className="ofc-link" onClick={v.retry}>همین حالا امتحان کن</button>}{v.reading !== null && <button type="button" className="ofc-link" onClick={v.cancelFile}>توقف</button>}</p>}
      {v.error && <p className="vc-note is-bad" role="alert"><AlertTriangle size={14} aria-hidden /> {v.error}<button type="button" className="ofc-x" aria-label="بستن پیام" onClick={() => useVoice.setState({ error: '' })}><X size={13} /></button></p>}
      {v.note && <p className="vc-note" role="status">{v.note}<button type="button" className="ofc-x" aria-label="بستن پیام" onClick={() => useVoice.setState({ note: '' })}><X size={13} /></button></p>}

      {(edit || onWork) && v.segments.length > 0 && <ol className="vc-stages" aria-label="از صدا تا صورت‌جلسه">{['صدا و گوینده‌ها', 'نوشتن متن', 'استخراج مصوبات', 'تأیید شما و ورود به صورت‌جلسه'].map((t, i) => <li key={t} className={i < stage ? 'is-done' : i === stage ? 'is-now' : ''} aria-current={i === stage ? 'step' : undefined}><span>{i < stage ? <Check size={12} aria-hidden /> : fa(i + 1)}</span>{t}</li>)}</ol>}
      {onWork && v.segments.length > 0 && <div className="vc-next"><span>{stage === 1 ? `هنوز متنی از این ${fa(v.segments.length)} بخش نوشته نشده است.` : stage === 2 ? 'متن آماده است و هنوز مصوبه‌ای از آن استخراج نشده است.' : open > 0 ? `${fa(open)} پیشنهاد منتظر تأیید شماست.` : 'پیشنهادها بررسی شده است.'} این صفحه فقط نمایش است؛ ادامهٔ کار در پیش‌نویس انجام می‌شود.</span><button type="button" className="ofc-btn is-primary" onClick={onWork}><WandSparkles size={15} /> ادامه در پیش‌نویس</button></div>}

      <div className="vc-cols">
        <div className="vc-main">
          <header className="vc-h">
            <b>شرح مذاکرات یکپارچه</b>{v.segments.length > 0 && <small>{fa(v.segments.length)} بخش · {fa(heardOf(v).length)} صدا</small>}
            <label className="vc-search"><Search size={14} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجو در متن" aria-label="جستجو در متن مذاکرات" /></label>
          </header>
          {edit && (fresh > 0 || onWay > 0 || none > 0) && !(along && !onWay && !v.writing) && <div className="vc-write">
            {v.writing || onWay > 0 ? <span role="status"><Loader2 size={14} className="animate-spin" aria-hidden /> گفتار در حال نوشته شدن است: {fa(written)} از {fa(written + onWay + fresh)} بخش. بستن صفحه کار را متوقف نمی‌کند.</span>
              : <><button type="button" className="ofc-btn is-primary" disabled={!v.engine?.voice} onClick={() => void build(none > 0)}><WandSparkles size={15} /> {fresh > 0 ? 'نوشتن متن و استخراج مصوبات' : `نوشتن دوبارهٔ ${fa(none)} بخش بی‌متن`}</button>
                {none > 0 && <small>برای {fa(none)} بخش متنی نوشته نشده بود؛ صدای آن‌ها مانده است و دوباره نوشته می‌شود.</small>}
                <small>{v.engine === null ? '…' : v.engine.voice ? `صدای هر بخش برای نوشته شدن به «${v.engine.engine}» در ${v.engine.host} فرستاده می‌شود؛ نام گوینده‌ها فرستاده نمی‌شود، ولی نام‌های فهرست شرکت‌کنندگان برای املای درست همراه آن است.` : 'مدل تبدیل صدا برای جلسات وصل یا روشن نیست؛ متن را دستی بنویسید یا به مدیر سامانه خبر دهید.'}</small></>}
          </div>}
          {v.loading ? <p className="ofc-hint">…</p> : v.segments.length === 0 ? <div className="vc-empty"><Mic size={22} aria-hidden /><b>هنوز گفتاری ثبت نشده است</b><span>{edit ? 'جلسه را ضبط کنید، فایل صوتی آن را بدهید، یا مذاکرات را از پایین همین صفحه بنویسید.' : 'برای این صورت‌جلسه صدایی ضبط نشده است.'}</span></div>
            : <ol className="vc-turns">{found.map((s) => <Turn key={s.id} s={s} edit={edit} hot={hot.includes(s.id)} name={nameOf(speaker(s.speaker_id))} spk={speaker(s.speaker_id)} nameOf={nameOf} hold={(el) => { if (el) rows.current.set(s.id, el); else rows.current.delete(s.id) }} sound={!!s.part_id && !v.records.find((r) => r.id === s.record_id)?.sound_gone_at} />)}</ol>}
          {q && !found.length && <p className="ofc-hint">چیزی پیدا نشد.</p>}
          {edit && !live && <Typed people={people} nameOf={nameOf} />}
        </div>

        <aside className="vc-side">
          <div className="vc-tabs" role="tablist" aria-label="بخش‌های دستیار">
            {([['people', 'گوینده‌ها', heardOf(v).length], ['items', 'پیشنهادها', open], ['talk', 'متن رسمی', run?.talk.length ?? 0], ['sound', 'ضبط‌ها', v.records.length]] as const).map(([k, t, n]) => <button key={k} type="button" role="tab" aria-selected={side === k} className={side === k ? 'is-on' : ''} onClick={() => setSide(k)}>{t}{n > 0 && <em>{fa(n)}</em>}</button>)}
          </div>
          {side === 'people' && <Speakers people={people} edit={edit} nameOf={nameOf} go={go} />}
          {(side === 'items' || side === 'talk') && edit && <div className="vc-ask">
            <button type="button" className="ofc-btn is-primary" disabled={v.analysing || !written || v.writing} onClick={() => void did('mind', async () => { await ensureSaved?.(); await v.analyse() })}>{v.analysing ? <><Loader2 size={15} className="animate-spin" /> در حال تحلیل…</> : <><Sparkles size={15} /> {run ? 'تحلیل دوباره' : 'تحلیل مذاکرات و استخراج مصوبات'}</>}</button>
            <small>{v.analysing ? 'برای جلسهٔ بلند چند دقیقه طول می‌کشد.' : run?.state === 'done' ? `آخرین تحلیل: ${formatJalaliFa(run.at.slice(0, 10))}${run.error === 'inside' ? '؛ چون جلسه محرمانه است فقط با قواعد داخلی' : run.error === 'part' ? '؛ بخشی از متن پاسخ نگرفت، دوباره بزنید' : run.error ? '؛ هوش مصنوعی پاسخ نداد و قواعد داخلی به کار رفت' : ''}` : 'همهٔ نتیجه‌ها پیشنهاد است و فقط با تأیید شما وارد صورت‌جلسه می‌شود.'}</small>
          </div>}
          {side === 'items' && <Items edit={edit} people={people} topics={topics} change={change} blankRes={blankRes} resIds={resIds ?? []} go={go} minutesId={minutesId} />}
          {side === 'talk' && <Formal edit={edit} topics={topics} change={change} go={go} minutesId={minutesId} />}
          {side === 'sound' && <Sounds edit={edit} boss={!!boss} />}
        </aside>
      </div>
    </section>
  )
}

function Turn({ s, name, spk, nameOf, edit, hot, hold, sound }: { s: VSegment; name: string; spk?: VSpeaker; nameOf: (s?: VSpeaker) => string; edit: boolean; hot: boolean; hold: (el: HTMLElement | null) => void; sound: boolean }) {
  const v = useVoice(), [text, setText] = useState<string | null>(null), [note, setNote] = useState<string | null>(null), [raw, setRaw] = useState(false), on = v.playing === s.id
  const guess = !!spk?.person_id && !spk.confirmed_at, changed = s.raw !== null && s.raw !== s.text
  // a word the company writes otherwise is only offered; what is unclear is never corrected by itself
  const hints = edit && s.text ? v.terms.flatMap((t) => t.wrong.filter((w) => w.length > 2 && new RegExp(`(^|[^\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'u').test(s.text)).map((w) => [w, t.term] as const)).slice(0, 3) : []
  const save = () => { if (text !== null && text.trim() !== s.text) void v.setText(s.id, text).catch(() => undefined); setText(null) }
  return (
    <li ref={hold} className={`vc-turn${hot ? ' is-hot' : ''}${on ? ' is-on' : ''}`} style={{ ['--t' as string]: spk ? TINT[(spk.n - 1) % TINT.length] : 'var(--ofc-slate)' }}>
      <div className="vc-turn-h">
        {sound ? <button type="button" className="vc-play" aria-label={on ? 'توقف پخش' : `پخش از ${clock(s.ord)}`} onClick={() => void v.play(s.id, true).catch(() => undefined)}>{on ? <Pause size={13} /> : <Play size={13} />}</button> : <span className="vc-play is-none" aria-hidden>{s.typed ? <Pencil size={12} /> : <Mic size={12} />}</span>}
        {edit ? <span className="vc-who"><select aria-label="گویندهٔ این بخش" value={s.speaker_id ?? ''} onChange={(e) => { if (e.target.value) void v.moveTurn(s.id, e.target.value as 'new').catch(() => undefined) }}>
          {!s.speaker_id && <option value="">نامشخص</option>}{heardOf(v).map((x) => <option key={x.id} value={x.id}>{nameOf(x)}</option>)}<option value="new">+ گویندهٔ تازه</option></select><ChevronDown size={12} aria-hidden /></span> : <b className="vc-who">{name}</b>}
        {guess && <i className="vc-tag" title={spk?.why || 'پیشنهاد دستیار است'}>نیازمند تأیید</i>}
        {!spk?.person_id && !spk?.name && !s.typed && <i className="vc-tag is-dim">ناشناس</i>}
        <time>{clock(s.ord)}</time>
        {edit && (s.state === 'done' || s.state === 'empty' || s.state === 'failed') && text === null && <span className="vc-acts"><button type="button" className="ofc-x" aria-label="اصلاح متن" onClick={() => setText(s.text)}><Pencil size={13} /></button><button type="button" className="ofc-x" aria-label="یادداشت" onClick={() => setNote(s.note)}><StickyNote size={13} /></button>
          {s.typed && <button type="button" className="ofc-x" aria-label="حذف این نوشته" onClick={() => void v.removeTyped(s.id).catch(() => undefined)}><Trash2 size={13} /></button>}</span>}
      </div>
      {text !== null ? <div className="vc-edit"><textarea className="ofc-input" rows={Math.min(9, 2 + Math.ceil(text.length / 70))} value={text} autoFocus aria-label="متن این بخش" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setText(null); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save() }} /><span><button type="button" className="ofc-btn is-sm is-primary" onClick={save}><Check size={13} /> ثبت</button><button type="button" className="ofc-btn is-sm is-ghost" onClick={() => setText(null)}>انصراف</button></span></div>
        : s.state === 'done' ? <p dir="auto">{s.text}</p>
        : <p className="vc-dim">{s.state === 'empty' ? `مدل صدا برای این بخش (${fa(Math.max(1, Math.round((s.to_ms - s.from_ms) / 1000)))} ثانیه) متنی ننوشت.${edit ? ' «نوشتن دوباره» را بزنید یا با مداد بنویسید.' : ''}` : s.state === 'failed' ? 'این بخش نوشته نشد؛ «تبدیل به متن» را دوباره بزنید.' : s.state === 'new' ? `${fa(Math.max(1, Math.round((s.to_ms - s.from_ms) / 1000)))} ثانیه گفتار، هنوز نوشته نشده` : 'در نوبت نوشتن…'}</p>}
      {hints.map(([w, t]) => <button key={w} type="button" className="vc-fix" onClick={() => void v.setText(s.id, s.text.split(w).join(t)).catch(() => undefined)}>«{w}» به «{t}» اصلاح شود؟</button>)}
      {changed && s.state === 'done' && <button type="button" className="ofc-link vc-raw" aria-expanded={raw} onClick={() => setRaw((x) => !x)}>اصلاح‌شده؛ {raw ? 'بستن متن اصلی' : 'دیدن متن اصلی'}</button>}
      {raw && changed && <p className="vc-dim">{s.raw}</p>}
      {note !== null ? <div className="vc-edit"><input className="ofc-input" value={note} autoFocus maxLength={500} aria-label="یادداشت این بخش" onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { void v.setNote(s.id, note).catch(() => undefined); setNote(null) } if (e.key === 'Escape') setNote(null) }} /><span><button type="button" className="ofc-btn is-sm is-primary" onClick={() => { void v.setNote(s.id, note).catch(() => undefined); setNote(null) }}><Check size={13} /> ثبت یادداشت</button></span></div> : s.note && <p className="vc-memo"><StickyNote size={12} aria-hidden /> {s.note}</p>}
    </li>
  )
}

function Typed({ people, nameOf }: { people: MPerson[]; nameOf: (s?: VSpeaker) => string }) {
  const v = useVoice(), [text, setText] = useState(''), [who, setWho] = useState(''), [busy, setBusy] = useState(false)
  const add = async () => {
    setBusy(true)
    try {
      let id: string | null = who || null
      if (who.startsWith('p:')) { const pid = who.slice(2), had = v.speakers.find((s) => s.person_id === pid); id = had?.id ?? null; if (!id) { const { supabase } = await import('../../../lib/supabaseClient'); id = newId(); const { error } = await supabase.from('ofc_vc_speakers').insert({ id, minutes_id: v.minutes, n: Math.max(0, ...v.speakers.map((s) => s.n)) + 1, person_id: pid, how: 'hand', sure: 1 }); if (error) throw error } }
      await v.addTyped(v.segments[v.segments.length - 1]?.ord ?? 0, text, id); setText('')
    } catch { /* shown by the store */ } finally { setBusy(false) }
  }
  const free = people.filter((p) => !v.speakers.some((s) => s.person_id === p.id))
  return (
    <div className="vc-typed">
      <select className="ofc-input" aria-label="گوینده" value={who} onChange={(e) => setWho(e.target.value)}><option value="">گوینده…</option>{heardOf(v).map((s) => <option key={s.id} value={s.id}>{nameOf(s)}</option>)}{free.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.name}</option>)}</select>
      <textarea className="ofc-input" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="افزودن دستی به مذاکرات" aria-label="افزودن دستی به مذاکرات" />
      <span><MicButton label="تایپ صوتی" onText={(t) => setText((x) => appendText(x, t))} /><button type="button" className="ofc-btn" disabled={busy || text.trim().length < 2} onClick={() => void add()}><Plus size={14} /> افزودن</button></span>
    </div>
  )
}

function Speakers({ people, edit, nameOf, go }: { people: MPerson[]; edit: boolean; nameOf: (s?: VSpeaker) => string; go: (ids: string[]) => void }) {
  const v = useVoice(), [custom, setCustom] = useState<{ id: string; text: string } | null>(null), [agree, setAgree] = useState(false), [left, setLeft] = useState<number | null>(null)
  const time = new Map<string, number>(); for (const s of v.segments) if (s.speaker_id) time.set(s.speaker_id, (time.get(s.speaker_id) ?? 0) + s.to_ms - s.from_ms)
  const all = [...time.values()].reduce((a, b) => a + b, 0) || 1, pairs = edit ? sameVoice(v.speakers, v.voices).slice(0, 3) : []
  const quiet = (f: () => Promise<unknown>) => void f().catch(() => undefined)
  return (
    <div className="vc-list">
      {pairs.map(([a, b, s]) => { const x = v.speakers.find((k) => k.id === a), y = v.speakers.find((k) => k.id === b); return x && y && !(x.person_id && y.person_id) && <div key={a + b} className="vc-same"><span>«{nameOf(x)}» و «{nameOf(y)}» صدای نزدیکی دارند ({fa(Math.round(s * 100))}٪). یک نفرند؟</span><button type="button" className="ofc-btn is-sm" onClick={() => quiet(() => v.merge(y.person_id ? a : b, y.person_id ? b : a))}>یکی کن</button></div> })}
      {heardOf(v).length === 0 && <p className="ofc-hint">گوینده‌ها پس از ضبط یا دادن فایل صوتی اینجا می‌آیند.</p>}
      {heardOf(v).map((s) => {
        const first = v.segments.find((x) => x.speaker_id === s.id && x.part_id), t = time.get(s.id) ?? 0
        return <article key={s.id} className="vc-spk" style={{ ['--t' as string]: TINT[(s.n - 1) % TINT.length] }}>
          <header><span className="vc-num" aria-hidden>{fa(s.n)}</span><b>{nameOf(s)}</b><small>{t ? `${clock(t)} · ${fa(Math.round((t / all) * 100))}٪` : ''}</small>
            {first && <button type="button" className="ofc-x" aria-label={`شنیدن صدای ${nameOf(s)}`} onClick={() => { go([first.id]); quiet(() => v.play(first.id)) }}><Play size={13} /></button>}</header>
          {s.person_id && !s.confirmed_at && <p className="vc-guess">پیشنهاد دستیار است{s.why ? `؛ ${s.why}` : ''}{edit && <button type="button" className="ofc-btn is-sm" onClick={() => quiet(() => v.confirm(s.id))}><UserCheck size={13} /> خودش است</button>}</p>}
          {edit && (custom?.id === s.id ? <span className="vc-edit"><input className="ofc-input" autoFocus value={custom.text} maxLength={120} placeholder="نام و سمت" aria-label="نام گوینده" onChange={(e) => setCustom({ id: s.id, text: e.target.value })} /><span><button type="button" className="ofc-btn is-sm is-primary" disabled={custom.text.trim().length < 2} onClick={() => { quiet(() => v.setPerson(s.id, null, custom.text)); setCustom(null) }}><Check size={13} /> ثبت</button><button type="button" className="ofc-btn is-sm is-ghost" onClick={() => setCustom(null)}>انصراف</button></span></span>
            : <div className="vc-set"><select className="ofc-input" aria-label={`${nameOf(s)} کیست؟`} value={s.person_id ?? ''} onChange={(e) => { if (e.target.value === '+') setCustom({ id: s.id, text: s.name }); else quiet(() => v.setPerson(s.id, e.target.value || null)) }}><option value="">این صدا کیست؟</option>{people.map((p) => <option key={p.id} value={p.id}>{[p.name, p.position].filter(Boolean).join('، ')}</option>)}<option value="+">نام دیگری…</option></select>
              {heardOf(v).length > 1 && <select className="ofc-input" aria-label="یکی کردن با گویندهٔ دیگر" value="" onChange={(e) => { if (e.target.value) quiet(() => v.merge(s.id, e.target.value)) }}><option value="">یکی با…</option>{heardOf(v).filter((x) => x.id !== s.id).map((x) => <option key={x.id} value={x.id}>{nameOf(x)}</option>)}</select>}</div>)}
        </article>
      })}
      {edit && <details className="vc-print"><summary><Users size={14} aria-hidden /> نمونهٔ صدای من (اختیاری)</summary>
        {v.print ? <p>نمونهٔ شما از {formatJalaliFa(v.print.slice(0, 10))} نگه داشته شده است.<button type="button" className="ofc-btn is-sm" onClick={() => quiet(v.dropPrint)}><Trash2 size={13} /> حذف نمونه</button></p>
          : left !== null && left > 0 ? <p role="status"><span className="vc-dot" aria-hidden /> عادی حرف بزنید؛ {fa(left)} ثانیه مانده است.</p>
          : <><label className="mn-check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> {CONSENT}</label><button type="button" className="ofc-btn is-sm" disabled={!agree || left === 0 || !!v.live} onClick={() => { void v.savePrint(CONSENT, setLeft).catch(() => undefined).finally(() => setLeft(null)) }}>{left === 0 ? <Loader2 size={13} className="animate-spin" /> : <Mic size={13} />} ثبت ۲۰ ثانیه</button></>}
      </details>}
    </div>
  )
}

function Items({ edit, people, topics, change, blankRes, resIds, go, minutesId }: { edit: boolean; people: MPerson[]; topics: { id: string; title: string }[]; change?: VoicePanelProps['change']; blankRes?: VoicePanelProps['blankRes']; resIds: string[]; go: (ids: string[]) => void; minutesId: string }) {
  const v = useVoice(), dir = useMinutesStore((s) => s.directory), [form, setForm] = useState<{ id: string; title: string; body: string; topic: string; owner: string; approver: string; begin: string; due: string } | null>(null), [done, setDone] = useState(false)
  // somebody who was named but did not attend is looked up among the users of the system, here on the page: that list is not sent to the engine
  const users = useMemo(() => dir.filter((d) => d.user_id), [dir]), found = (id: string | null, person: string | null, name: string) => { if (id) return id; const k = byName(people.find((x) => x.id === person)?.name || name, users); return k >= 0 ? users[k].user_id! : '' }
  const who = (id: string, person: string | null, name: string) => people.find((x) => x.id === person)?.name || (id ? personOf(dir, id) : name)
  const pick = (label: string, none: string, value: string, set: (v: string) => void, not = '') => { const here = people.filter((x) => x.user_id && x.user_id !== not), rest = users.filter((x) => x.user_id !== not && !here.some((h) => h.user_id === x.user_id)); return <label className="vc-f"><span>{label}</span><select className="ofc-input" value={value} onChange={(e) => set(e.target.value)}><option value="">{none}</option><optgroup label="حاضران و مدعوان">{here.map((x) => <option key={x.id} value={x.user_id!}>{x.name}</option>)}</optgroup><optgroup label="سایر کاربران سامانه">{rest.map((x) => <option key={x.user_id} value={x.user_id!}>{x.name}</option>)}</optgroup></select></label> }
  const start = (i: VItem) => ({ id: i.id, title: i.final_title ?? i.title, body: i.final_body ?? i.body, topic: i.topic_id && topics.some((t) => t.id === i.topic_id) ? i.topic_id : i.topic_title ? 'new' : topics.length === 1 ? topics[0].id : '', owner: found(i.owner_id, i.person_id, i.owner_name), approver: found(i.approver_id, i.approver_person, i.approver_name), begin: i.start_date ?? '', due: i.due_date ?? '' })
  const take = async (i: VItem, f: NonNullable<typeof form>) => {
    if (!change || !blankRes) return
    // several proposals may belong to one new matter: the first one accepted makes its topic, the others go to it
    let topic: string | null = f.topic === 'new' ? topics.find((t) => plain(t.title) === plain(i.topic_title))?.id ?? 'new' : f.topic || null; const made = topic === 'new' ? newId() : null; if (made) topic = made
    const asNote = i.kind === 'disagreement' || i.kind === 'open', res = asNote ? null : newId(), line = `${KIND[i.kind]}: ${f.title}${f.body ? ` — ${f.body}` : ''}`
    if (asNote && !topic) { useVoice.setState({ error: 'برای این مورد، موضوع مرتبط را انتخاب کنید تا در توضیحات همان موضوع ثبت شود.' }); setForm(f); return }
    try { await v.judge(i.id, { state: 'accepted', final_title: f.title.trim(), final_body: f.body.trim(), resolution_id: res, ...(made ? {} : { topic_id: topic }) }) } catch { return }
    change((x) => {
      const ts = made ? [...x.topics, { id: made, minutes_id: minutesId, sort: x.topics.length + 1, title: i.topic_title, discussion: '', notes: '', project_id: null, attachments: [] }] : x.topics
      if (asNote) return { ...x, topics: ts.map((t) => (t.id === topic ? { ...t, notes: appendText(t.notes, line) } : t)) }
      const task = i.kind !== 'decision'
      return { ...x, topics: ts, res: [...x.res, blankRes(minutesId, { id: res!, title: f.title.trim(), body: f.body.trim() || null, topic_id: topic, rtype: GROUPS.find((g) => g.k === i.kind)?.rtype ?? 'executive_action', needs_followup: task, owner_id: f.owner || null, owner_name: f.owner ? null : i.owner_name || null, approver_id: f.approver && f.approver !== f.owner ? f.approver : null, start_date: f.begin || null, due_date: f.due || null,
        // the form has no place for an approver from outside the system: the name is kept in the remarks
        notes: !f.approver && i.approver_name ? `تأییدکنندهٔ انجام: ${i.approver_name}` : null, project_id: x.projects.length === 1 ? x.projects[0] : null })] }
    })
    setForm(null)
  }
  const shown = v.items.filter((i) => done || i.state === 'new'), judged = v.items.length - v.items.filter((i) => i.state === 'new').length
  return (
    <div className="vc-list">
      {v.items.length === 0 && <p className="ofc-hint">هنوز پیشنهادی نیست.</p>}
      {GROUPS.map((g) => ({ ...g, all: shown.filter((i) => i.kind === g.k) })).filter((g) => g.all.length > 0).map((g) => <section key={g.k} className="vc-group" aria-label={g.t}><h4>{g.t}<em>{fa(g.all.length)}</em><small>{g.say}</small></h4>{g.all.map((i) => {
        const f = form?.id === i.id ? form : null, s0 = start(i), p = people.find((x) => x.id === i.person_id), asNote = i.kind === 'disagreement' || i.kind === 'open', seg = v.segments.find((s) => s.id === i.segments[0])
        return <article key={i.id} className={`vc-item is-${i.state}`}>
          <header><span className="vc-kind" data-k={i.kind}>{KIND[i.kind]}</span><span className="vc-trust" style={{ ['--c' as string]: TRUST[i.trust].c }}>{i.state === 'accepted' ? 'پذیرفته شد' : i.state === 'rejected' ? 'رد شد' : TRUST[i.trust].t}</span></header>
          {f ? <div className="vc-form">
            <input className="ofc-input" value={f.title} aria-label="عنوان" onChange={(e) => setForm({ ...f, title: e.target.value })} /><textarea className="ofc-input" rows={3} value={f.body} aria-label="شرح" onChange={(e) => setForm({ ...f, body: e.target.value })} />
            <select className="ofc-input" aria-label="موضوع مرتبط" value={f.topic} onChange={(e) => setForm({ ...f, topic: e.target.value })}><option value="">بدون موضوع</option>{topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}{i.topic_title && <option value="new">موضوع تازه: {i.topic_title}</option>}</select>
            {!asNote && i.kind !== 'decision' && <div className="vc-fs">{pick('مسئول اقدام', 'تعیین نشده', f.owner, (owner) => setForm({ ...f, owner, approver: f.approver === owner ? '' : f.approver }))}{pick('تأییدکنندهٔ انجام', 'تعیین نشده', f.approver, (approver) => setForm({ ...f, approver }), f.owner)}
              <label className="vc-f"><span>شروع</span><JalaliDateInput value={f.begin} onChange={(d) => setForm({ ...f, begin: d || '' })} /></label><label className="vc-f"><span>مهلت</span><JalaliDateInput value={f.due} onChange={(d) => setForm({ ...f, due: d || '' })} /></label></div>}
          </div> : <><b>{i.final_title ?? i.title}</b>{(i.final_body ?? i.body) && <p>{i.final_body ?? i.body}</p>}
            <dl>{(i.topic_id || i.topic_title) && <div><dt>موضوع</dt><dd>{topics.find((t) => t.id === i.topic_id)?.title ?? `${i.topic_title} (تازه)`}{!i.topic_sure && i.state === 'new' && ' — پیشنهادی'}</dd></div>}{!asNote && i.kind !== 'decision' && <><div><dt>مسئول اقدام</dt><dd className={s0.owner || i.owner_name ? '' : 'is-none'}>{who(s0.owner, i.person_id, i.owner_name) || 'گفته نشده'}{(p || i.owner_name) && !s0.owner && ' (خارج از سامانه)'}</dd></div><div><dt>تأییدکننده</dt><dd className={s0.approver || i.approver_name ? '' : 'is-none'}>{who(s0.approver, i.approver_person, i.approver_name) || 'گفته نشده'}{i.approver_name && !s0.approver && ' (خارج از سامانه)'}</dd></div>{i.start_date && <div><dt>شروع</dt><dd>{formatJalaliFa(i.start_date)}</dd></div>}<div><dt>مهلت</dt><dd className={i.due_date || i.due_quote ? '' : 'is-none'}>{i.due_date ? `${formatJalaliFa(i.due_date)} («${i.due_quote}»)` : i.due_quote || 'گفته نشده'}</dd></div></>}</dl></>}
          <button type="button" className="vc-quote" onClick={() => { go(i.segments); if (seg?.part_id) void v.play(seg.id).catch(() => undefined) }}><span>«{i.quote}»</span><small>{i.at_ms !== null && clock(i.at_ms)} · {[...new Set(i.segments.map((id) => { const s = v.speakers.find((k) => k.id === v.segments.find((x) => x.id === id)?.speaker_id); return s ? people.find((x) => x.id === s.person_id)?.name ?? (s.name || `گویندهٔ ${fa(s.n)}`) : '' }).filter(Boolean))].join('، ')} · دیدن و شنیدن</small></button>
          {i.state === 'new' && i.why && <ul className="vc-why">{i.why.split(' · ').map((w) => <li key={w}>{w}</li>)}</ul>}
          {i.state !== 'new' && i.decided_at && <small className="vc-dim">{personOf(dir, i.decided_by)}، {formatJalaliFa(i.decided_at.slice(0, 10))}</small>}
          {edit && i.state === 'new' && <footer>
            <button type="button" className="ofc-btn is-sm is-primary" disabled={!!f && f.title.trim().length < 3} onClick={() => void take(i, f ?? start(i))}><Check size={13} /> {g.put}</button>
            {f ? <button type="button" className="ofc-btn is-sm is-ghost" onClick={() => setForm(null)}>انصراف</button> : <button type="button" className="ofc-btn is-sm" onClick={() => setForm(start(i))}><Pencil size={13} /> ویرایش</button>}
            <button type="button" className="ofc-btn is-sm is-ghost" onClick={() => void v.judge(i.id, { state: 'rejected' }).catch(() => undefined)}><X size={13} /> رد</button></footer>}
          {edit && (i.state === 'rejected' || (i.state === 'accepted' && i.resolution_id && !resIds.includes(i.resolution_id))) && <footer>{i.state === 'accepted' && <small className="vc-dim">این مصوبه از پیش‌نویس حذف شده است.</small>}<button type="button" className="ofc-btn is-sm is-ghost" onClick={() => void v.judge(i.id, { state: 'new', resolution_id: null }).catch(() => undefined)}>برگرداندن</button></footer>}
        </article>
      })}</section>)}
      {judged > 0 && <button type="button" className="ofc-link" onClick={() => setDone((x) => !x)}>{done ? 'پنهان کردن بررسی‌شده‌ها' : `دیدن ${fa(judged)} مورد بررسی‌شده`}</button>}
      {edit && v.items.some((i) => i.state === 'accepted' && i.resolution_id) && <p className="ofc-hint">مصوبه‌های پذیرفته‌شده در مرحلهٔ «مصوبات» هستند. مثل همیشه، پس از امضا و ابلاغ، هر مصوبهٔ نیازمند پیگیری به اقدام در «مدیریت موانع و اقدامات» تبدیل می‌شود.</p>}
    </div>
  )
}
const personOf = (dir: { user_id: string | null; name: string }[], id: string | null) => dir.find((p) => p.user_id === id)?.name ?? '—'

function Formal({ edit, topics, change, go, minutesId }: { edit: boolean; topics: { id: string; title: string }[]; change?: VoicePanelProps['change']; go: (ids: string[]) => void; minutesId: string }) {
  const talk = useVoice((s) => s.runs[0]?.talk) ?? [], [put, setPut] = useState<string[]>([])
  const take = (t: (typeof talk)[number]) => { change?.((x) => { const old = x.topics.find((y) => y.id === t.topic_id) ?? x.topics.find((y) => y.title === t.title); return old ? { ...x, topics: x.topics.map((y) => (y.id === old.id ? { ...y, discussion: appendText(y.discussion, t.text) } : y)) } : { ...x, topics: [...x.topics, { id: newId(), minutes_id: minutesId, sort: x.topics.length + 1, title: t.title, discussion: t.text, notes: '', project_id: null, attachments: [] }] } }); setPut((p) => [...p, t.title]) }
  return (
    <div className="vc-list">
      {talk.length === 0 && <p className="ofc-hint">پس از تحلیل، شرح رسمی مذاکرات هر موضوع اینجا می‌آید تا در همان موضوع از «دستور جلسه و مذاکرات» قرار گیرد.</p>}
      {edit && talk.length > 1 && talk.some((t) => !put.includes(t.title)) && <button type="button" className="ofc-btn is-sm is-primary" onClick={() => talk.filter((t) => !put.includes(t.title)).forEach(take)}><Check size={13} /> گذاشتن همه در شرح مذاکرات</button>}
      {talk.map((t) => <article key={t.title} className="vc-item"><header><b>{t.title}</b>{!topics.some((x) => x.id === t.topic_id || x.title === t.title) && <span className="vc-kind">موضوع تازه</span>}</header><p className="vc-formal">{t.text}</p>
        <footer>{edit && <button type="button" className="ofc-btn is-sm is-primary" disabled={put.includes(t.title)} onClick={() => take(t)}><Check size={13} /> {put.includes(t.title) ? 'در شرح مذاکرات گذاشته شد' : 'گذاشتن در شرح مذاکرات'}</button>}<button type="button" className="ofc-btn is-sm is-ghost" onClick={() => go(t.segments)}>دیدن گفت‌وگوها</button></footer></article>)}
    </div>
  )
}

function Sounds({ edit, boss }: { edit: boolean; boss: boolean }) {
  const v = useVoice(), [ask, setAsk] = useState<{ id: string; sound: boolean; why: string } | null>(null)
  return (
    <div className="vc-list">
      {v.records.length === 0 && <p className="ofc-hint">ضبطی نیست.</p>}
      {v.records.map((r) => <article key={r.id} className="vc-item">
        <header><FileAudio size={15} aria-hidden /><b>{r.kind === 'live' ? 'ضبط جلسه' : r.name.split(' · ')[0]}</b><small>{formatJalaliFa(r.created_at.slice(0, 10))}{r.ms ? ` · ${clock(r.ms)}` : ''}</small></header>
        {r.inside && <p className="vc-dim"><Lock size={12} aria-hidden /> محرمانه: صدا به هوش مصنوعی فرستاده نمی‌شود</p>}
        {r.sound_gone_at ? <p className="vc-dim">فایل صوتی در {formatJalaliFa(r.sound_gone_at.slice(0, 10))} حذف شد ({r.sound_gone_why})؛ متن مانده است.</p> : <p className="vc-dim">رمزگذاری‌شده روی سرور سامانه</p>}
        {edit && <label className="mn-check"><input type="checkbox" checked={r.shared} onChange={(e) => void v.share(r.id, e.target.checked).catch(() => undefined)} /> حاضران جلسه هم بتوانند بشنوند و متن را ببینند</label>}
        {ask?.id === r.id ? <div className="vc-edit"><input className="ofc-input" autoFocus value={ask.why} placeholder="دلیل حذف" aria-label="دلیل حذف" onChange={(e) => setAsk({ ...ask, why: e.target.value })} /><span><button type="button" className="ofc-btn is-sm is-danger" disabled={ask.why.trim().length < 3} onClick={() => { void v.dropRecord(r.id, ask.sound, ask.why).catch(() => undefined); setAsk(null) }}><Trash2 size={13} /> {ask.sound ? 'حذف فایل صوتی' : 'حذف ضبط و متن آن'}</button><button type="button" className="ofc-btn is-sm is-ghost" onClick={() => setAsk(null)}>انصراف</button></span></div>
          : <footer>{edit && v.live?.record !== r.id && <button type="button" className="ofc-btn is-sm is-ghost" onClick={() => setAsk({ id: r.id, sound: false, why: '' })}>حذف کامل این ضبط</button>}{boss && !r.sound_gone_at && v.live?.record !== r.id && <button type="button" className="ofc-btn is-sm is-ghost" onClick={() => setAsk({ id: r.id, sound: true, why: '' })}>حذف فقط فایل صوتی</button>}</footer>}
      </article>)}
      <Times />
    </div>
  )
}

interface Step { step: 'split' | 'write' | 'ask' | 'analyse'; at: string; ms: number; n: number; note: { model?: string; mid?: number; max?: number; busy?: number; lanes?: number } }
/** what took how long, so that a slow meeting can be explained with numbers */
function Times() {
  const id = useVoice((s) => s.minutes), busy = useVoice((s) => s.writing || s.analysing || s.queue > 0), [rows, setRows] = useState<Step[]>([])
  useEffect(() => { let on = true; if (id && !busy) void supabase.from('ofc_vc_times').select('step, at, ms, n, note').eq('minutes_id', id).order('at', { ascending: false }).limit(300).then(({ data }) => { if (on) setRows((data ?? []) as Step[]) }); return () => { on = false } }, [id, busy])
  const of = (k: Step['step']) => rows.filter((r) => r.step === k), sum = (r: Step[], f: (x: Step) => number) => r.reduce((a, x) => a + f(x), 0), split = of('split'), write = of('write'), run = of('analyse')[0], asks = run ? of('ask').filter((a) => a.at >= run.at) : [], s = (ms: number) => `${fa(Math.round(ms / 1000))} ثانیه`
  if (!rows.length) return null
  return (
    <details className="vc-dim"><summary>زمان هر مرحله</summary>
      {split.length > 0 && <p>جداسازی گوینده‌ها روی این دستگاه: {s(sum(split, (x) => x.ms) / (split[0].note.lanes || 1))} برای {clock(sum(split, (x) => x.n) * 1000)} صدا</p>}
      {write.length > 0 && <p>نوشتن متن: {s(sum(write, (x) => x.ms))} برای {fa(sum(write, (x) => x.n))} بخش؛ کندترین بخش {s(Math.max(...write.map((x) => x.note.max ?? 0)))}{sum(write, (x) => x.note.busy ?? 0) > 0 ? `؛ سرویس ${fa(sum(write, (x) => x.note.busy ?? 0))} بار گفت شلوغ است` : ''}</p>}
      {run && <p>تحلیل: {s(run.ms)}{asks.length > 0 ? `؛ کندترین پاسخ مدل ${s(Math.max(...asks.map((x) => x.ms)))}` : ''}</p>}
    </details>
  )
}
