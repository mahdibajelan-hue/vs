import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowDown, AudioLines, ArrowUp, Check, ChevronLeft, ChevronRight, Copy, FileText, Gavel, Loader2, Paperclip, Plus, Send, Trash2, UserPlus, Users, X } from 'lucide-react'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { supabase } from '../../../lib/supabaseClient'
import { formatJalaliFa } from '../../../lib/jalali'
import { useVoice, voiceBusy } from '../voice/useVoice'
import { useSources } from '../voice/useSources'
import { Field, Note, Toggle } from '../components/ui'
import { ATTEND, MODE, MTYPE, P_ROLE, R_PRIORITY, R_TYPE } from './labels'
import { ProjectsPick, UserPick, UsersPick } from './pickers'
import { MicButton, appendText } from './Dictation'
import { newId, useMinutesStore, type Attach, type Draft, type MPerson, type MRes, type MTopic } from './useMinutesStore'

const STEPS = [
  { key: 'info', label: 'اطلاعات جلسه', icon: FileText },
  { key: 'people', label: 'شرکت‌کنندگان', icon: Users },
  { key: 'topics', label: 'دستور جلسه و مذاکرات', icon: FileText },
  { key: 'res', label: 'مصوبات', icon: Gavel },
  { key: 'review', label: 'بررسی نهایی و ارسال', icon: Check },
] as const
const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const VoicePanel = lazy(() => import('../voice/VoicePanel').then((m) => ({ default: m.VoicePanel })))
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const backupKey = (id: string) => `ofc-mn-draft:${id}`

export function blankPerson(minutesId: string, p: Partial<MPerson> = {}): MPerson {
  return { id: newId(), minutes_id: minutesId, user_id: null, name: '', position: null, org: null, phone: null, role: 'member', attendance: 'present',
    absence_reason: null, must_sign: true, sign_state: 'none', sign_note: null, signed_at: null, signed_version: null, sort: 0, ...p }
}
function blankRes(minutesId: string, p: Partial<MRes> = {}): MRes {
  return { id: newId(), minutes_id: minutesId, topic_id: null, seq: 0, code: '', title: '', body: null, rtype: 'executive_action', project_id: null, priority: 'medium',
    needs_followup: true, owner_id: null, owner_name: null, collaborators: [], follow_up_id: null, approver_id: null, org_unit: null, start_date: null, due_date: null,
    notes: null, attachments: [], status: 'draft', cancel_reason: null, issue_id: null, task_id: null, sort: 0, created_by: null, created_at: '', updated_at: '', ...p }
}

/** what keeps a draft from going to the chair (the database checks the same) */
export function draftProblems(d: Draft): string[] {
  const out: string[] = []
  if ((d.m.title ?? '').trim().length < 3) out.push('عنوان جلسه را بنویسید')
  if (!d.m.held_on) out.push('تاریخ برگزاری را انتخاب کنید')
  if (d.m.starts_at && d.m.ends_at && d.m.ends_at <= d.m.starts_at) out.push('ساعت پایان باید بعد از ساعت شروع باشد')
  if (!d.m.chair_id) out.push('رئیس جلسه را از کاربران سامانه انتخاب کنید (برای تأیید الکترونیکی)')
  if (!d.m.secretary_id && !(d.m.secretary_name ?? '').trim()) out.push('دبیر جلسه را تعیین کنید')
  if (d.m.scope !== 'general' && !d.projects.length) out.push('دست‌کم یک پروژه انتخاب کنید یا جلسه را «عمومی / ستادی» ثبت کنید')
  if (!d.res.length) out.push('دست‌کم یک مصوبه ثبت کنید')
  d.res.forEach((r, i) => {
    const n = `مصوبهٔ ${fa(i + 1)}`
    if (r.title.trim().length < 3) out.push(`${n}: عنوان مصوبه لازم است`)
    if (r.needs_followup && !r.owner_id) out.push(`${n}: مسئول اصلی (کاربر سامانه) لازم است`)
    if (r.needs_followup && !r.due_date) out.push(`${n}: مهلت انجام لازم است`)
    if (r.start_date && r.due_date && r.due_date < r.start_date) out.push(`${n}: مهلت پیش از تاریخ شروع است`)
  })
  d.people.forEach((p, i) => { if (p.name.trim().length < 2) out.push(`شرکت‌کنندهٔ ${fa(i + 1)}: نام لازم است`) })
  d.topics.forEach((t, i) => { if (t.title.trim().length < 2) out.push(`موضوع ${fa(i + 1)}: عنوان لازم است`) })
  return out
}

/**
 * The minutes form in five steps (any step can be opened; nothing is lost moving between them). A draft is saved to the
 * database a moment after each change once it has a title and a date, and a copy is kept in the browser until then;
 * it goes to the chair from the last step.
 */
export function MinutesEditor({ initial, startTalk = false, onClose, onSaved }: { initial: Draft; /** opens on «دستیار جلسه» */ startTalk?: boolean; onClose: () => void; onSaved: (id: string) => void }) {
  const st = useMinutesStore()
  const [d, setD] = useState<Draft>(() => {
    try { const raw = localStorage.getItem(backupKey(initial.m.id)); if (raw) { const b = JSON.parse(raw) as { at: number; d: Draft }; if (Date.now() - b.at < 7 * 86400000 && !st.minutes.some((m) => m.id === initial.m.id && m.updated_at > new Date(b.at).toISOString())) return b.d } } catch { /* no backup */ }
    return initial
  })
  const saved = useRef<Draft | null>(st.minutes.some((m) => m.id === initial.m.id) ? initial : null)
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const dirty = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const id = d.m.id

  const change = (fn: (x: Draft) => Draft) => { setD((x) => fn(x)); dirty.current = true }
  const setM = <K extends keyof Draft['m']>(k: K, v: Draft['m'][K]) => change((x) => ({ ...x, m: { ...x.m, [k]: v } }))

  // saves run one after another (an automatic save and a click must not write the same rows at once)
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  const save = useCallback(async (quiet = true): Promise<boolean> => {
    if ((d.m.title ?? '').trim().length < 3 || !d.m.held_on) { if (!quiet) setErr('برای ذخیره، عنوان و تاریخ جلسه لازم است'); return false }
    if (timer.current) clearTimeout(timer.current)
    const prev = chain.current
    let release: () => void = () => undefined
    chain.current = new Promise<void>((r) => { release = r })
    await prev
    setBusy(true); if (!quiet) setErr(null)
    try {
      saved.current = await st.saveDraft(d, saved.current)
      dirty.current = false
      setErr(null)   // an earlier failed save is no longer true
      try { localStorage.removeItem(backupKey(id)) } catch { /* private mode */ }
      setSavedAt(new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }))
      return true
    } catch (e) { setErr((e as Error).message); return false } finally { setBusy(false); release() }
  }, [d, id, st])

  // a copy in the browser on every change; the database a moment later
  useEffect(() => {
    if (!dirty.current) return
    try { localStorage.setItem(backupKey(id), JSON.stringify({ at: Date.now(), d })) } catch { /* full or private */ }
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { void save(true) }, 2500)
    return () => { if (timer.current) clearTimeout(timer.current) }
  }, [d, id, save])
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  const problems = useMemo(() => draftProblems(d), [d])
  // «دستیار جلسه» stands in the place of the steps while it is open; it writes into this same draft, only what the secretary accepts
  const [talk, setTalk] = useState<{ focus: string | null } | null>(startTalk ? { focus: null } : null)
  const recording = useVoice((s) => s.live?.minutes === id)
  const voice = st.settings?.voice_on !== false
  const openTalk = (focus: string | null) => { if (dirty.current) void save(true).then(() => setTalk({ focus })); else setTalk({ focus }) }
  const close = async () => {
    if (recording && !window.confirm('ضبط جلسه در جریان است و پس از بستن این صفحه ادامه می‌یابد؛ نوار قرمز پایین صفحه برای پایان دادن به آن است. بسته شود؟')) return
 if (dirty.current) await save(true); onClose() }
  const submit = async () => {
    if (voiceBusy() && useVoice.getState().minutes === id) { setErr('ضبط یا بارگذاری صدای جلسه هنوز تمام نشده است؛ پس از پایان آن بفرستید'); return }
    if (problems.length) { setStep(4); setErr('پیش از ارسال، موارد فهرست‌شده را کامل کنید'); return }
    if (!(await save(false))) return
    setBusy(true); setErr(null)
    try { await st.rpc('ofc_mn_submit', { p_minutes: id }); setOk('برای رئیس جلسه فرستاده شد'); await st.load(); setTimeout(() => onSaved(id), 400) }
    catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  const multi = d.projects.length > 1
  const projOpts = d.projects.map((p) => st.projectNames[p]).filter(Boolean)
  return (
    <section className="mn-editor ofc-card" aria-label="ثبت و ویرایش صورت‌جلسه">
      <header className="mn-ed-head">
        <div><b>{(d.m.title ?? '').trim() || 'صورت‌جلسهٔ تازه'}</b><small>{d.m.code && d.m.code !== '-' ? `${fa(d.m.code)} · ` : ''}{savedAt ? `ذخیرهٔ خودکار، ساعت ${savedAt}` : saved.current ? 'پیش‌نویس ذخیره‌شده' : 'هنوز ذخیره نشده (پس از عنوان و تاریخ خودکار ذخیره می‌شود)'}{busy && ' · در حال ذخیره…'}</small></div>
        <div className="ofc-row is-wrap">
          <button type="button" className={`ofc-btn${talk ? ' is-primary' : ''}`} aria-pressed={!!talk} onClick={() => (talk ? setTalk(null) : openTalk(null))}>{recording ? <span className="vc-dot" aria-hidden /> : <AudioLines size={15} />} {talk ? 'بازگشت به فرم' : recording ? 'دستیار جلسه، در حال ضبط' : 'دستیار جلسه'}</button>
          <button type="button" className="ofc-btn" disabled={busy} onClick={() => void save(false)}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} ذخیرهٔ پیش‌نویس</button>
          <button type="button" className="ofc-btn is-ghost" onClick={() => void close()}><X size={15} /> بستن</button>
        </div>
      </header>
      <ol className="mn-steps" role="tablist" aria-label="مراحل ثبت صورت‌جلسه">
        {STEPS.map((s, i) => (
          <li key={s.key}><button type="button" role="tab" aria-selected={!talk && step === i} className={`${!talk && step === i ? 'is-on' : ''} ${i < step ? 'is-done' : ''}`} onClick={() => { setTalk(null); setStep(i) }}>
            <span className="mn-step-n">{i < step ? <Check size={13} /> : fa(i + 1)}</span><span>{s.label}</span>
            {s.key === 'people' && d.people.length > 0 && <em>{fa(d.people.length)}</em>}
            {s.key === 'topics' && d.topics.length > 0 && <em>{fa(d.topics.length)}</em>}
            {s.key === 'res' && d.res.length > 0 && <em>{fa(d.res.length)}</em>}
          </button></li>
        ))}
      </ol>
      <Note ok={ok} err={err} />

      {talk ? <Suspense fallback={<p className="ofc-hint"><Loader2 size={15} className="animate-spin" /> …</p>}>
        <VoicePanel minutesId={id} people={d.people.filter((p) => p.name.trim())} topics={d.topics.filter((t) => t.title.trim()).map((t) => ({ id: t.id, title: t.title }))} change={change} ensureSaved={async () => (dirty.current || !saved.current ? save(false) : true)} blankRes={blankRes} resIds={d.res.map((r) => r.id)} on={voice} focus={talk.focus} boss={st.boss} />
      </Suspense> : <>
      <div className="mn-step-body" key={step}>
        {step === 0 && <InfoStep d={d} setM={setM} change={change} />}
        {step === 1 && <PeopleStep d={d} change={change} />}
        {step === 2 && <TopicsStep d={d} change={change} multi={multi} projOpts={projOpts} ensureSaved={() => save(false)} />}
        {step === 3 && <ResStep d={d} change={change} multi={multi} projOpts={projOpts} openTalk={openTalk} />}
        {step === 4 && <ReviewStep d={d} problems={problems} goTo={setStep} />}
      </div>

      <footer className="mn-ed-foot">
        <button type="button" className="ofc-btn is-ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}><ChevronRight size={15} /> مرحلهٔ قبل</button>
        {step < 4
          ? <button type="button" className="ofc-btn is-primary" onClick={() => { void save(true); setStep((s) => s + 1) }}>مرحلهٔ بعد <ChevronLeft size={15} /></button>
          : <button type="button" className="ofc-btn is-primary" disabled={busy} onClick={() => void submit()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} ارسال برای تأیید رئیس جلسه</button>}
      </footer></>}
    </section>
  )
}

function InfoStep({ d, setM, change }: { d: Draft; setM: <K extends keyof Draft['m']>(k: K, v: Draft['m'][K]) => void; change: (fn: (x: Draft) => Draft) => void }) {
  const st = useMinutesStore()
  const m = d.m
  const dur = m.starts_at && m.ends_at ? (() => { const a = +m.starts_at.slice(0, 2) * 60 + +m.starts_at.slice(3, 5), b = +m.ends_at.slice(0, 2) * 60 + +m.ends_at.slice(3, 5); return b > a ? b - a : 0 })() : 0
  return (
    <div className="ofc-form">
      <Field label="عنوان جلسه" required wide><input className="ofc-input" value={m.title ?? ''} maxLength={300} onChange={(e) => setM('title', e.target.value)} /></Field>
      <Field label="نوع جلسه"><select className="ofc-input" value={m.mtype ?? 'coordination'} onChange={(e) => setM('mtype', e.target.value)}>{Object.entries(MTYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="نوع برگزاری"><div className="ofc-seg" role="radiogroup" aria-label="نوع برگزاری">{Object.entries(MODE).map(([k, v]) => <button key={k} type="button" role="radio" aria-checked={m.mode === k} className={m.mode === k ? 'is-on' : ''} onClick={() => setM('mode', k)}>{v}</button>)}</div></Field>
      <Field label="تاریخ برگزاری" required><JalaliDateInput value={m.held_on ?? ''} onChange={(v) => setM('held_on', v)} /></Field>
      <Field label="ساعت شروع"><input className="ofc-input" type="time" dir="ltr" value={m.starts_at?.slice(0, 5) ?? ''} onChange={(e) => setM('starts_at', e.target.value || null)} /></Field>
      <Field label="ساعت پایان" hint={dur ? `مدت جلسه: ${fa(Math.floor(dur / 60))} ساعت${dur % 60 ? ` و ${fa(dur % 60)} دقیقه` : ''}` : undefined}><input className="ofc-input" type="time" dir="ltr" value={m.ends_at?.slice(0, 5) ?? ''} onChange={(e) => setM('ends_at', e.target.value || null)} /></Field>
      <Field label="محل برگزاری"><input className="ofc-input" value={m.location ?? ''} onChange={(e) => setM('location', e.target.value)} /></Field>
      <Field label="ارتباط با پروژه" wide>
        <div className="ofc-seg" role="radiogroup" aria-label="ارتباط با پروژه">
          <button type="button" role="radio" aria-checked={m.scope !== 'general'} className={m.scope !== 'general' ? 'is-on' : ''} onClick={() => setM('scope', 'project')}>مرتبط با یک یا چند پروژه</button>
          <button type="button" role="radio" aria-checked={m.scope === 'general'} className={m.scope === 'general' ? 'is-on' : ''} disabled={!st.office} title={st.office ? undefined : 'جلسهٔ عمومی را دفتر مجری طرح ثبت می‌کند'} onClick={() => change((x) => ({ ...x, projects: [], m: { ...x.m, scope: 'general' } }))}>عمومی / ستادی (بدون پروژه)</button>
        </div>
      </Field>
      {m.scope !== 'general' && <Field label="پروژه‌ها" wide hint="یک جلسه با چند پروژه یک صورت‌جلسه است؛ پروژهٔ هر موضوع و مصوبه را جدا می‌توانید تعیین کنید"><ProjectsPick all={st.projects} value={d.projects} onChange={(v) => change((x) => ({ ...x, projects: v }))} /></Field>}
      <Field label="رئیس جلسه" required hint="تأیید صورت‌جلسه با خود او است"><UserPick dir={st.directory} label="رئیس جلسه" value={m.chair_id ?? null} onChange={(v) => setM('chair_id', v)} /></Field>
      <Field label="دبیر جلسه" required><UserPick dir={st.directory} label="دبیر جلسه" value={m.secretary_id ?? null} onChange={(v) => setM('secretary_id', v)} /></Field>
      <Field label="دستور جلسه" wide hint="هر بند در یک سطر"><textarea className="ofc-input" rows={3} value={m.agenda ?? ''} onChange={(e) => setM('agenda', e.target.value)} /></Field>
      <Field label="توضیحات اولیه" wide><textarea className="ofc-input" rows={2} value={m.intro ?? ''} onChange={(e) => setM('intro', e.target.value)} /></Field>
    </div>
  )
}

function PeopleStep({ d, change }: { d: Draft; change: (fn: (x: Draft) => Draft) => void }) {
  const st = useMinutesStore()
  const [ext, setExt] = useState<{ name: string; position: string; org: string; phone: string } | null>(null)
  const [copyFrom, setCopyFrom] = useState('')
  const setP = (pid: string, patch: Partial<MPerson>) => change((x) => ({ ...x, people: x.people.map((p) => (p.id === pid ? { ...p, ...patch } : p)) }))
  const has = (uid: string) => d.people.some((p) => p.user_id === uid)
  const addUser = (uid: string | null) => {
    if (!uid) return
    const u = st.directory.find((p) => p.user_id === uid)
    if (!u) return
    // checked against the latest list (two quick additions, or an effect run twice, must not add the same person twice)
    change((x) => (x.people.some((p) => p.user_id === uid) ? x : { ...x, people: [...x.people, blankPerson(x.m.id, { user_id: uid, name: u.name, position: u.job, org: u.org, phone: u.phone, role: uid === x.m.chair_id ? 'chair' : uid === x.m.secretary_id ? 'secretary' : 'member' })] }))
  }
  // the chair and the secretary are listed first
  useEffect(() => {
    for (const uid of new Set([d.m.chair_id, d.m.secretary_id])) if (uid && !has(uid)) addUser(uid)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const previous = st.minutes.filter((m) => m.id !== d.m.id).slice(0, 40)
  const copyPeople = () => {
    const src = st.people.filter((p) => p.minutes_id === copyFrom)
    change((x) => ({ ...x, people: [...x.people, ...src.filter((p) => !(p.user_id && x.people.some((q) => q.user_id === p.user_id)) && !(!p.user_id && x.people.some((q) => q.name === p.name)))
      .map((p) => blankPerson(x.m.id, { user_id: p.user_id, name: p.name, position: p.position, org: p.org, phone: p.phone, role: p.role === 'chair' || p.role === 'secretary' ? 'member' : p.role, must_sign: p.must_sign }))] }))
    setCopyFrom('')
  }
  const move = (i: number, dir: -1 | 1) => change((x) => { const a = [...x.people]; const j = i + dir; if (j < 0 || j >= a.length) return x; [a[i], a[j]] = [a[j], a[i]]; return { ...x, people: a } })
  return (
    <div className="mn-people">
      <div className="mn-add-row">
        <div className="mn-add-user"><UserPlus size={16} aria-hidden /><UserPick dir={st.directory.filter((p) => !p.user_id || !has(p.user_id))} label="افزودن از کاربران سامانه" value={null} allowNone={false} onChange={addUser} placeholder="نام کاربر را بنویسید…" /></div>
        <button type="button" className="ofc-btn" onClick={() => setExt({ name: '', position: '', org: '', phone: '' })}><Plus size={15} /> شخص خارج از سامانه</button>
        {previous.length > 0 && <div className="ofc-row"><select className="ofc-input" aria-label="کپی از جلسهٔ قبلی" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}><option value="">کپی فهرست از جلسهٔ قبلی…</option>{previous.map((m) => <option key={m.id} value={m.id}>{fa(m.code)} — {m.title}</option>)}</select>
          <button type="button" className="ofc-btn" disabled={!copyFrom} onClick={copyPeople}><Copy size={14} /> کپی</button></div>}
      </div>
      {ext && (
        <div className="ofc-callout is-info">
          <b>شخص خارج از سامانه (مهمان، نمایندهٔ پیمانکار یا مشاور)</b>
          <small>این شخص با ثبت در صورت‌جلسه دسترسی به سامانه پیدا نمی‌کند؛ تأیید او روی کاغذ امضا می‌شود.</small>
          <div className="ofc-form">
            <Field label="نام و نام خانوادگی" required><input className="ofc-input" value={ext.name} onChange={(e) => setExt({ ...ext, name: e.target.value })} /></Field>
            <Field label="سمت"><input className="ofc-input" value={ext.position} onChange={(e) => setExt({ ...ext, position: e.target.value })} /></Field>
            <Field label="شرکت / سازمان"><input className="ofc-input" value={ext.org} onChange={(e) => setExt({ ...ext, org: e.target.value })} /></Field>
            <Field label="شمارهٔ تماس"><input className="ofc-input" dir="ltr" inputMode="tel" value={ext.phone} onChange={(e) => setExt({ ...ext, phone: e.target.value })} /></Field>
          </div>
          <div className="ofc-row">
            <button type="button" className="ofc-btn is-primary" disabled={ext.name.trim().length < 2} onClick={() => { change((x) => ({ ...x, people: [...x.people, blankPerson(x.m.id, { name: ext.name.trim(), position: ext.position.trim() || null, org: ext.org.trim() || null, phone: ext.phone.trim() || null, role: 'guest', must_sign: false })] })); setExt(null) }}><Plus size={14} /> افزودن</button>
            <button type="button" className="ofc-btn is-ghost" onClick={() => setExt(null)}>انصراف</button>
          </div>
        </div>
      )}
      {d.people.length === 0 ? <p className="ofc-hint">هنوز کسی اضافه نشده است. رئیس و دبیر جلسه هنگام ارسال خودکار به فهرست افزوده می‌شوند.</p> : (
        <div className="ofc-table-wrap">
          <table className="ofc-table mn-people-table">
            <thead><tr><th>نام</th><th className="ofc-hide-sm">سمت / سازمان</th><th>نقش</th><th>حضور</th><th className="ofc-hide-sm">تأیید الکترونیکی</th><th aria-label="جابه‌جایی و حذف" /></tr></thead>
            <tbody>{d.people.map((p, i) => (
              <tr key={p.id}>
                <td><b>{p.name}</b><small>{p.user_id ? 'کاربر سامانه' : 'خارج از سامانه'}</small></td>
                <td className="ofc-hide-sm"><small>{[p.position, p.org].filter(Boolean).join(' · ') || '—'}</small></td>
                <td><select className="ofc-input" aria-label={`نقش ${p.name}`} value={p.role} onChange={(e) => setP(p.id, { role: e.target.value })}>{Object.entries(P_ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
                <td>
                  <select className="ofc-input" aria-label={`حضور ${p.name}`} value={p.attendance} onChange={(e) => setP(p.id, { attendance: e.target.value })}>{Object.entries(ATTEND).map(([k, v]) => <option key={k} value={k}>{v.fa}</option>)}</select>
                  {(p.attendance === 'absent' || p.attendance === 'excused' || p.attendance === 'no_show') && <input className="ofc-input mn-mt" placeholder="دلیل غیبت" aria-label={`دلیل غیبت ${p.name}`} value={p.absence_reason ?? ''} onChange={(e) => setP(p.id, { absence_reason: e.target.value })} />}
                </td>
                <td className="ofc-hide-sm">{p.user_id ? <label className="mn-check"><input type="checkbox" checked={p.must_sign} onChange={(e) => setP(p.id, { must_sign: e.target.checked })} /> لازم است</label> : <small>امضای کاغذی</small>}</td>
                <td className="mn-row-acts">
                  <button type="button" className="ofc-x" aria-label="بالا" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} /></button>
                  <button type="button" className="ofc-x" aria-label="پایین" disabled={i === d.people.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} /></button>
                  <button type="button" className="ofc-x" aria-label={`حذف ${p.name}`} onClick={() => change((x) => ({ ...x, people: x.people.filter((q) => q.id !== p.id) }))}><Trash2 size={14} /></button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function Attachments({ minutesId, list, onChange, ensureSaved }: { minutesId: string; list: Attach[]; onChange: (a: Attach[]) => void; ensureSaved: () => Promise<boolean> }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const ref = useRef<HTMLInputElement>(null)
  const pick = async (f: File) => {
    if (f.size > 20 * 1024 * 1024) { setErr('حجم فایل بیش از ۲۰ مگابایت است'); return }
    setBusy(true); setErr(null)
    try {
      if (!(await ensureSaved())) throw new Error('ابتدا عنوان و تاریخ جلسه را بنویسید تا پیش‌نویس ذخیره شود')
      const path = `${minutesId}/${Date.now()}-${f.name.replace(/[^\p{L}\p{N}.\-_]+/gu, '_')}`
      const { error } = await supabase.storage.from('office-minutes').upload(path, f, { contentType: f.type || undefined })
      if (error) throw new Error(error.message)
      onChange([...list, { path, name: f.name }])
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false); if (ref.current) ref.current.value = '' }
  }
  const open = async (a: Attach) => { const { data } = await supabase.storage.from('office-minutes').createSignedUrl(a.path, 600); if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener') }
  return (
    <div className="mn-attach">
      {list.map((a) => <span key={a.path} className="mn-chip"><button type="button" className="ofc-link" onClick={() => void open(a)}><Paperclip size={12} aria-hidden />{a.name}</button><button type="button" aria-label={`حذف ${a.name}`} onClick={() => onChange(list.filter((x) => x.path !== a.path))}><X size={12} /></button></span>)}
      <button type="button" className="ofc-btn is-sm is-ghost" disabled={busy} onClick={() => ref.current?.click()}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Paperclip size={13} />} پیوست</button>
      <input ref={ref} type="file" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f) }} />
      {err && <span className="ofc-err">{err}</span>}
    </div>
  )
}

function TopicsStep({ d, change, multi, projOpts, ensureSaved }: { d: Draft; change: (fn: (x: Draft) => Draft) => void; multi: boolean; projOpts: { id: string; name: string }[]; ensureSaved: () => Promise<boolean> }) {
  const setT = (tid: string, patch: Partial<MTopic>) => change((x) => ({ ...x, topics: x.topics.map((t) => (t.id === tid ? { ...t, ...patch } : t)) }))
  // voice: added to the latest text of the field (the user may type and speak in turn)
  const sayT = (tid: string, k: 'discussion' | 'notes', txt: string) => change((x) => ({ ...x, topics: x.topics.map((t) => (t.id === tid ? { ...t, [k]: appendText(t[k], txt) } : t)) }))
  const add = () => change((x) => ({ ...x, topics: [...x.topics, { id: newId(), minutes_id: x.m.id, sort: x.topics.length + 1, title: '', discussion: '', notes: '', project_id: null, attachments: [] }] }))
  const move = (i: number, dir: -1 | 1) => change((x) => { const a = [...x.topics]; const j = i + dir; if (j < 0 || j >= a.length) return x; [a[i], a[j]] = [a[j], a[i]]; return { ...x, topics: a } })
  const fromAgenda = () => change((x) => ({ ...x, topics: [...x.topics, ...(x.m.agenda ?? '').split(/\n+/).map((l) => l.replace(/^[\s\d۰-۹.\-–•)]+/, '').trim()).filter((l) => l.length >= 2 && !x.topics.some((t) => t.title === l))
    .map((l, i) => ({ id: newId(), minutes_id: x.m.id, sort: x.topics.length + i + 1, title: l, discussion: '', notes: '', project_id: null, attachments: [] as Attach[] }))] }))
  return (
    <div className="mn-topics">
      <div className="ofc-row is-wrap">
        <button type="button" className="ofc-btn is-primary" onClick={add}><Plus size={15} /> موضوع تازه</button>
        {(d.m.agenda ?? '').trim() && <button type="button" className="ofc-btn" onClick={fromAgenda}><FileText size={15} /> ساخت موضوعات از دستور جلسه</button>}
      </div>
      {d.topics.length === 0 && <p className="ofc-hint">موضوعات جلسه و شرح مذاکرات هر یک را اینجا بنویسید.</p>}
      {d.topics.map((t, i) => (
        <article key={t.id} className="mn-topic">
          <header><span className="mn-badge">{fa(i + 1)}</span>
            <input className="ofc-input" aria-label={`عنوان موضوع ${fa(i + 1)}`} placeholder="عنوان موضوع" value={t.title} onChange={(e) => setT(t.id, { title: e.target.value })} />
            <span className="mn-row-acts">
              <button type="button" className="ofc-x" aria-label="بالا" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} /></button>
              <button type="button" className="ofc-x" aria-label="پایین" disabled={i === d.topics.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} /></button>
              <button type="button" className="ofc-x" aria-label="حذف موضوع" onClick={() => change((x) => ({ ...x, topics: x.topics.filter((y) => y.id !== t.id), res: x.res.map((r) => (r.topic_id === t.id ? { ...r, topic_id: null } : r)) }))}><Trash2 size={14} /></button>
            </span>
          </header>
          {multi && <Field label="پروژهٔ این موضوع"><select data-entry className="ofc-input" value={t.project_id ?? ''} onChange={(e) => setT(t.id, { project_id: e.target.value || null })}><option value="">همهٔ پروژه‌های جلسه</option>{projOpts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
          <Field label="شرح مذاکرات" wide><textarea className="ofc-input mn-discussion" dir="rtl" rows={5} value={t.discussion ?? ''} onChange={(e) => setT(t.id, { discussion: e.target.value })} placeholder="آنچه در جلسه دربارهٔ این موضوع گفته شد… (یا با دکمهٔ تایپ صوتی بگویید)" />
            <MicButton label="تایپ صوتی مذاکرات" onText={(txt) => sayT(t.id, 'discussion', txt)} /></Field>
          <Field label="توضیحات تکمیلی" wide><textarea className="ofc-input" rows={2} value={t.notes ?? ''} onChange={(e) => setT(t.id, { notes: e.target.value })} /></Field>
          <Attachments minutesId={d.m.id} list={t.attachments ?? []} onChange={(a) => setT(t.id, { attachments: a })} ensureSaved={ensureSaved} />
        </article>
      ))}
    </div>
  )
}

function IssuePick({ value, onChange, projectIds }: { value: string | null; onChange: (id: string | null) => void; projectIds: string[] }) {
  const [q, setQ] = useState('')
  const [list, setList] = useState<{ id: string; code: string | null; title: string }[]>([])
  const [cur, setCur] = useState<{ code: string | null; title: string } | null>(null)
  useEffect(() => { if (value) void supabase.from('im_issues').select('code, title').eq('id', value).maybeSingle().then(({ data }) => setCur(data as never)) }, [value])
  useEffect(() => {
    const t = setTimeout(async () => {
      let qy = supabase.from('im_issues').select('id, code, title').neq('source', 'meeting').order('created_at', { ascending: false }).limit(15)
      if (projectIds.length) qy = qy.in('project_id', projectIds)
      if (q.trim()) qy = qy.or(`title.ilike.%${q.trim().replace(/[%,()]/g, ' ')}%,code.ilike.%${q.trim().replace(/[%,()]/g, ' ')}%`)
      const { data } = await qy
      setList((data ?? []) as never)
    }, 300)
    return () => clearTimeout(t)
  }, [q, projectIds])
  if (value) return <span className="mn-chip">{cur ? `${cur.code ?? ''} — ${cur.title}` : '…'}<button type="button" aria-label="برداشتن پیوند مسئله" onClick={() => onChange(null)}><X size={12} /></button></span>
  return (
    <div className="mn-issue-pick">
      <input className="ofc-input" placeholder="جستجوی کد یا عنوان مسئله…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="جستجوی مسئله" />
      {list.length > 0 && <ul>{list.map((i) => <li key={i.id}><button type="button" onClick={() => onChange(i.id)}><b>{i.code}</b> {i.title}</button></li>)}</ul>}
    </div>
  )
}

function ResStep({ d, change, multi, projOpts, openTalk }: { openTalk: (focus: string | null) => void; d: Draft; change: (fn: (x: Draft) => Draft) => void; multi: boolean; projOpts: { id: string; name: string }[] }) {
  const st = useMinutesStore()
  const sources = useSources(d.m.id)
  const setR = (rid: string, patch: Partial<MRes>) => change((x) => ({ ...x, res: x.res.map((r) => (r.id === rid ? { ...r, ...patch } : r)) }))
  const sayR = (rid: string, k: 'title' | 'body', txt: string) => change((x) => ({ ...x, res: x.res.map((r) => (r.id === rid ? { ...r, [k]: k === 'title' ? `${r.title.trim()} ${txt}`.trim() : appendText(r.body, txt) } : r)) }))
  const add = () => change((x) => ({ ...x, res: [...x.res, blankRes(x.m.id, { project_id: x.projects.length === 1 ? x.projects[0] : null })] }))
  const dup = (r: MRes) => change((x) => ({ ...x, res: [...x.res, blankRes(x.m.id, { ...r, id: newId(), seq: 0, code: '', task_id: null, status: 'draft', title: `${r.title} (رونوشت)` })] }))
  const move = (i: number, dir: -1 | 1) => change((x) => { const a = [...x.res]; const j = i + dir; if (j < 0 || j >= a.length) return x; [a[i], a[j]] = [a[j], a[i]]; return { ...x, res: a } })
  return (
    <div className="mn-res">
      <div className="ofc-row is-wrap">
        <button type="button" className="ofc-btn is-primary" onClick={add}><Plus size={15} /> مصوبهٔ تازه</button>
        <span className="ofc-hint">فقط مصوباتی که «نیازمند پیگیری» باشند پس از ابلاغ به اقدام در «مدیریت موانع و اقدامات و اقدامات» تبدیل می‌شوند.</span>
      </div>
      {d.res.map((r, i) => {
        const src = sources.of.get(r.id)
        const warn = r.needs_followup && (!r.owner_id || !r.due_date)
        return (
          <article key={r.id} className={`mn-res-card ${warn ? 'is-warn' : ''}`}>
            <header>
              <span className="mn-badge">{fa(i + 1)}</span>
              <input className="ofc-input" aria-label={`عنوان مصوبهٔ ${fa(i + 1)}`} placeholder="عنوان مصوبه" value={r.title} onChange={(e) => setR(r.id, { title: e.target.value })} />
              <MicButton label="بگویید" onText={(txt) => sayR(r.id, 'title', txt)} />
              <span className="mn-row-acts">
                <button type="button" className="ofc-x" aria-label="بالا" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} /></button>
                <button type="button" className="ofc-x" aria-label="پایین" disabled={i === d.res.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} /></button>
                <button type="button" className="ofc-x" aria-label="رونوشت مصوبه" onClick={() => dup(r)}><Copy size={14} /></button>
                <button type="button" className="ofc-x" aria-label="حذف مصوبه" disabled={!!r.task_id} title={r.task_id ? 'این مصوبه اقدام دارد؛ پس از ابلاغ آن را لغو کنید' : undefined} onClick={() => change((x) => ({ ...x, res: x.res.filter((y) => y.id !== r.id) }))}><Trash2 size={14} /></button>
              </span>
            </header>
            {warn && <p className="mn-warn"><AlertTriangle size={14} aria-hidden /> {!r.owner_id ? 'مسئول اصلی' : ''}{!r.owner_id && !r.due_date ? ' و ' : ''}{!r.due_date ? 'مهلت انجام' : ''} تعیین نشده است</p>}
            {src && <button type="button" className="ofc-link ofc-hint vc-src" onClick={() => openTalk(src.segment)}><AudioLines size={13} aria-hidden /> منبع در مذاکرات: «{src.quote.slice(0, 90)}{src.quote.length > 90 ? '…' : ''}»</button>}
            <div className="ofc-form">
              <Field label="شرح کامل مصوبه" wide><textarea className="ofc-input" rows={3} value={r.body ?? ''} onChange={(e) => setR(r.id, { body: e.target.value })} />
                <MicButton label="تایپ صوتی شرح مصوبه" onText={(txt) => sayR(r.id, 'body', txt)} /></Field>
              <Field label="نوع مصوبه"><select className="ofc-input" value={r.rtype} onChange={(e) => setR(r.id, { rtype: e.target.value, needs_followup: e.target.value === 'decision' || e.target.value === 'agreement' ? false : r.needs_followup })}>{Object.entries(R_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <Field label="اولویت"><div className="ofc-seg" role="radiogroup" aria-label="اولویت">{Object.entries(R_PRIORITY).map(([k, v]) => <button key={k} type="button" role="radio" aria-checked={r.priority === k} className={r.priority === k ? 'is-on' : ''} style={{ ['--c' as string]: v.c }} onClick={() => setR(r.id, { priority: k })}>{v.fa}</button>)}</div></Field>
              {d.topics.length > 0 && <Field label="موضوع مرتبط"><select className="ofc-input" value={r.topic_id ?? ''} onChange={(e) => setR(r.id, { topic_id: e.target.value || null })}><option value="">—</option>{d.topics.map((t, j) => <option key={t.id} value={t.id}>{fa(j + 1)}. {t.title}</option>)}</select></Field>}
              {multi && <Field label="پروژهٔ مرتبط" hint="اقدام زیر همین پروژه ساخته می‌شود"><select className="ofc-input" value={r.project_id ?? ''} onChange={(e) => setR(r.id, { project_id: e.target.value || null })}><option value="">— پروژه را انتخاب کنید —</option>{projOpts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
              <Toggle label="نیازمند پیگیری" hint="پس از ابلاغ، یک اقدام برای مسئول اصلی ساخته می‌شود" checked={r.needs_followup} onChange={(v) => setR(r.id, { needs_followup: v })} />
              <Field label="مسئول اصلی" required={r.needs_followup}><UserPick dir={st.directory} label="مسئول اصلی" value={r.owner_id} onChange={(v) => setR(r.id, { owner_id: v, collaborators: r.collaborators.filter((c) => c !== v) })} /></Field>
              {!r.owner_id && (!r.needs_followup || !!r.owner_name) && <Field label="مسئول (خارج از سامانه)"><input className="ofc-input" value={r.owner_name ?? ''} onChange={(e) => setR(r.id, { owner_name: e.target.value })} /></Field>}
              <Field label="همکاران" wide><UsersPick dir={st.directory} label="افزودن همکار" value={r.collaborators} exclude={[r.owner_id]} onChange={(v) => setR(r.id, { collaborators: v })} /></Field>
              <Field label="مسئول پیگیری"><UserPick dir={st.directory} label="مسئول پیگیری" value={r.follow_up_id} onChange={(v) => setR(r.id, { follow_up_id: v })} /></Field>
              <Field label="تأییدکنندهٔ انجام"><UserPick dir={st.directory} label="تأییدکنندهٔ انجام" value={r.approver_id} onChange={(v) => setR(r.id, { approver_id: v })} /></Field>
              <Field label="شرکت یا واحد مسئول"><input className="ofc-input" value={r.org_unit ?? ''} onChange={(e) => setR(r.id, { org_unit: e.target.value })} /></Field>
              <Field label="تاریخ شروع"><JalaliDateInput value={r.start_date ?? ''} onChange={(v) => setR(r.id, { start_date: v || null })} /></Field>
              <Field label="مهلت انجام" required={r.needs_followup}><JalaliDateInput value={r.due_date ?? ''} onChange={(v) => setR(r.id, { due_date: v || null })} /></Field>
              {(r.rtype === 'issue_fix' || r.issue_id) && <Field label="مسئلهٔ مرتبط (مدیریت موانع و اقدامات)" wide hint="اقدام زیر همین مسئله ساخته می‌شود و مسئلهٔ تازه‌ای ساخته نمی‌شود"><IssuePick value={r.issue_id} onChange={(v) => setR(r.id, { issue_id: v })} projectIds={d.projects} /></Field>}
              <Field label="توضیحات تکمیلی" wide><textarea className="ofc-input" rows={2} value={r.notes ?? ''} onChange={(e) => setR(r.id, { notes: e.target.value })} /></Field>
            </div>
          </article>
        )
      })}
      {d.res.length > 0 && <button type="button" className="ofc-btn" onClick={add}><Plus size={15} /> مصوبهٔ دیگر</button>}
    </div>
  )
}

function ReviewStep({ d, problems, goTo }: { d: Draft; problems: string[]; goTo: (s: number) => void }) {
  const st = useMinutesStore()
  const name = (id: string | null | undefined) => (id ? st.directory.find((p) => p.user_id === id)?.name : null) ?? '—'
  const follow = d.res.filter((r) => r.needs_followup).length
  return (
    <div className="mn-review">
      {problems.length > 0 ? (
        <div className="ofc-callout is-warn"><b><AlertTriangle size={15} aria-hidden /> پیش از ارسال این موارد را کامل کنید</b><ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul></div>
      ) : <div className="ofc-calm"><Check size={20} aria-hidden /><span><b>صورت‌جلسه آمادهٔ ارسال است</b><small>پس از ارسال، رئیس جلسه آن را تأیید یا برگشت می‌دهد؛ سپس تأیید الکترونیکی شرکت‌کنندگان خواسته می‌شود.</small></span></div>}
      <dl className="mn-summary">
        <div><dt>عنوان</dt><dd>{d.m.title || '—'}</dd></div>
        <div><dt>تاریخ</dt><dd>{d.m.held_on ? formatJalaliFa(d.m.held_on) : '—'}</dd></div>
        <div><dt>پروژه‌ها</dt><dd>{d.m.scope === 'general' ? 'عمومی / ستادی' : d.projects.map((p) => st.projectNames[p]?.name).join('، ') || '—'}</dd></div>
        <div><dt>رئیس / دبیر</dt><dd>{name(d.m.chair_id)} / {name(d.m.secretary_id)}</dd></div>
        <div><dt>شرکت‌کنندگان</dt><dd>{fa(d.people.length)} نفر ({fa(d.people.filter((p) => p.attendance === 'present' || p.attendance === 'online').length)} حاضر)</dd></div>
        <div><dt>موضوعات</dt><dd>{fa(d.topics.length)}</dd></div>
        <div><dt>مصوبات</dt><dd>{fa(d.res.length)} مصوبه، {fa(follow)} نیازمند پیگیری (اقدام)</dd></div>
      </dl>
      <div className="ofc-row is-wrap">{STEPS.slice(0, 4).map((s, i) => <button key={s.key} type="button" className="ofc-btn is-ghost is-sm" onClick={() => goTo(i)}>اصلاح {s.label}</button>)}</div>
    </div>
  )
}

/** a new, empty draft (today, the user as secretary) */
export function newDraft(me: string | null, from?: Partial<Draft['m']>): Draft {
  const id = newId()
  return { m: { id, code: '', title: '', mtype: 'coordination', held_on: todayIso(), mode: 'in_person', scope: 'project', secretary_id: me, ...from }, projects: [], people: [], topics: [], res: [] }
}
