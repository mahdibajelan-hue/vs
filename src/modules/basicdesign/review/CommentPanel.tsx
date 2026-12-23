import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, BookOpen, Check, ChevronDown, CornerDownLeft, EyeOff, GitMerge, History, Loader2, LocateFixed, Paperclip, Pencil, RotateCcw, Scale, Search, Send, ShieldCheck, SlidersHorizontal, Sparkles, Trash2, X } from 'lucide-react'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { supabase } from '../../../lib/supabaseClient'
import { useAuthStore } from '../../../store/useAuthStore'
import { DISC_NAMES } from '../../engineering/lib/disciplines'
import { fa } from '../../execution/components/common'
import { jalaliText } from '../../execution/lib/periods'
import type { BdComment, BdPlace } from '../bdFlow'
import { useOpenFile } from '../BdDocCycle'
import { useBdStore } from '../useBdStore'
import { askAi, NO_AI } from './ai'
import { answerGaps, vagueWhy } from './assist'
import { BankPicker } from './LibraryParts'
import { dirOf, keepTags, langOf } from './faText'
import { ANSWER, byPlace, DOC_ACT, filterComments, isDone, isLive, KIND, NO_FILTER, PRIORITY, SHAPE, STATUS, type Answer, type CFilter, type Geom, type Kind, type Priority, type Shape } from './reviewCore'
import { T, W, WT } from '../words'

export interface Pending { page: number; shape: Shape; geom: Geom; quote: string }
const clock = (iso: string) => new Date(iso).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' })
const when = (iso: string) => `${jalaliText(iso.slice(0, 10))} \u2067ساعت ${clock(iso)}\u2069`
/** a text in its own direction, whichever language it begins with */
export const Txt = ({ t, className }: { t: string; className?: string }) => <p dir={dirOf(t)} className={`rv-txt${className ? ` ${className}` : ''}`}>{keepTags(t)}</p>

// ── writing a comment
export interface ComposerProps { projectId: string; cycleId: string; discipline: string; pending: Pending | null; edit: BdComment | null; /** words to begin with (a checklist item) */ start?: string; docType: string; onDropPlace: () => void; onDone: (id: string | null) => void }
const last: { kind: Kind; mandatory: boolean } = { kind: 'error', mandatory: true }
export function Composer({ projectId, cycleId, discipline, pending, edit, start, docType, onDropPlace, onDone }: ComposerProps) {
  const { cstep, upload } = useBdStore()
  const [f, setF] = useState(() => ({ body: edit?.body ?? start ?? '', kind: edit?.kind ?? last.kind, mandatory: edit?.mandatory ?? last.mandatory, discipline: edit?.discipline || discipline, topic: edit?.topic ?? '', priority: edit?.priority ?? 'normal' as Priority, stdRef: edit?.stdRef ?? '', ownerName: edit?.ownerName ?? '', dueOn: edit?.dueOn ?? '' }))
  const [file, setFile] = useState<File | null>(null), [keep, setKeep] = useState(!!edit?.filePath)
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { box.current?.focus() }, [])
  const put = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const [bankOpen, setBankOpen] = useState(false), [ai, setAi] = useState<'busy' | 'none' | { fa: string; en: string; kind: Kind | null; discipline: string; standard: string; issues: string[] } | null>(null)
  const polish = async () => { setAi('busy'); setAi(await askAi<Exclude<typeof ai, string | null>>('polish', { body: f.body, quote: (pending ?? edit)?.quote ?? '', discipline: f.discipline, standards: [f.stdRef] }) ?? 'none') }
  const place = pending ?? (edit?.page && edit.shape && edit.geom ? { page: edit.page, shape: edit.shape, geom: edit.geom, quote: edit.quote } : null)
  const save = async () => {
    if (!f.body.trim() || busy) return
    setBusy(true); setErr('')
    let path = keep ? edit?.filePath ?? null : null, name = keep ? edit?.fileName ?? null : null
    if (file) { const u = await upload(projectId, file); if ('error' in u) { setErr(u.error); setBusy(false); return } path = u.path; name = file.name }
    const r = await cstep('ex_bd_comment_save', { p_cycle: cycleId, p_id: edit?.id ?? null, p: { body: f.body, page: place?.page ?? null, shape: place?.shape ?? null, geom: place?.geom ?? null, quote: place?.quote ?? '', topic: f.topic, discipline: f.discipline, kind: f.kind, mandatory: f.mandatory, priority: f.priority, lang: langOf(f.body), std_ref: f.stdRef, owner_name: f.ownerName, due_on: f.dueOn || null, file_path: path, file_name: name } })
    setBusy(false)
    if ('error' in r) { setErr(r.error); return }
    last.kind = f.kind; last.mandatory = f.mandatory
    onDone(r.data as string)
  }
  const more = !!(f.topic || f.stdRef || f.ownerName || f.dueOn || f.priority !== 'normal')
  return (
    <form className="rv-compose" aria-label={edit ? 'ویرایش کامنت' : 'کامنت تازه'} onSubmit={(e) => { e.preventDefault(); void save() }} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void save() } }}>
      <header><b>{edit ? 'ویرایش کامنت' : 'کامنت تازه'}</b>
        {place ? <span className="rv-place"><LocateFixed size={12} aria-hidden /> صفحهٔ {fa(place.page)} · {SHAPE[place.shape].fa}<button type="button" onClick={onDropPlace} title="بدون محل (دربارهٔ کل مدرک)" aria-label="برداشتن محل کامنت"><X size={12} /></button></span> : <span className="rv-place is-none">دربارهٔ کل مدرک؛ برای تعیین محل، با ابزارها روی صفحه بکشید</span>}</header>
      {place?.quote && <blockquote dir={dirOf(place.quote)}>{place.quote}</blockquote>}
      <textarea ref={box} rows={4} dir={f.body ? dirOf(f.body) : 'rtl'} value={f.body} placeholder="متن کامنت، فارسی یا انگلیسی…" aria-label="متن کامنت" onChange={(e) => put({ body: e.target.value })} />
      {!bankOpen && vagueWhy(f.body, !!place) && f.body.trim().length > 6 && <p className="rv-hint">{vagueWhy(f.body, !!place)}</p>}
      <div className="rv-line"><button type="button" className="rv-link" onClick={() => setBankOpen(!bankOpen)}><BookOpen size={13} aria-hidden /> بانک کامنت</button><button type="button" className="rv-link" disabled={!f.body.trim() || ai === 'busy'} onClick={() => void polish()}>{ai === 'busy' ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} aria-hidden />} بهبود متن با دستیار</button></div>
      {bankOpen && <BankPicker projectId={projectId} discipline={f.discipline} docType={docType} onClose={() => setBankOpen(false)} onPick={(b, l) => { put({ body: l === 'fa' ? b.bodyFa : b.bodyEn, kind: b.kind, mandatory: b.mandatory, topic: b.topic, stdRef: b.stdRef, discipline: f.discipline || b.discipline }); setBankOpen(false); box.current?.focus() }} />}
      {ai === 'none' && <p className="rv-hint">{NO_AI}</p>}
      {ai && typeof ai === 'object' && <div className="rv-ai"><b>پیشنهاد دستیار</b>{ai.issues.map((x) => <p key={x}>⚠ {x}</p>)}{ai.fa && <><Txt t={ai.fa} /><button type="button" className="rv-link" onClick={() => { put({ body: ai.fa }); setAi(null) }}>استفاده از متن فارسی</button></>}{ai.en && <><Txt t={ai.en} /><button type="button" className="rv-link" onClick={() => { put({ body: ai.en }); setAi(null) }}>استفاده از متن انگلیسی</button></>}
        {(ai.kind || ai.discipline || ai.standard) && <button type="button" className="rv-link" onClick={() => put({ ...(ai.kind ? { kind: ai.kind } : {}), ...(DISC_NAMES.includes(ai.discipline) ? { discipline: ai.discipline } : {}), ...(ai.standard ? { stdRef: ai.standard } : {}) })}>اعمال دسته‌بندی: {[ai.kind && KIND[ai.kind].fa, ai.discipline, ai.standard].filter(Boolean).join(' · ')}</button>}<button type="button" className="rv-link" onClick={() => setAi(null)}>نادیده گرفتن</button></div>}
      <div className="rv-two">
        <div className="rv-seg" role="radiogroup" aria-label="درجهٔ الزام">{([true, false] as const).map((v) => <button key={String(v)} type="button" role="radio" aria-checked={f.mandatory === v} onClick={() => put({ mandatory: v })}>{v ? 'الزامی' : 'توصیه‌ای'}</button>)}</div>
        <select value={f.discipline} aria-label="تخصص" onChange={(e) => put({ discipline: e.target.value })}><option value="">تخصص…</option>{[...new Set([f.discipline, ...DISC_NAMES])].filter(Boolean).map((d) => <option key={d}>{d}</option>)}</select>
      </div>
      <select value={f.kind} aria-label="نوع نظر" onChange={(e) => put({ kind: e.target.value as Kind })}>{(Object.keys(KIND) as Kind[]).map((k) => <option key={k} value={k}>{KIND[k].fa}</option>)}</select>
      <details open={more || undefined}><summary><ChevronDown size={13} aria-hidden /> موضوع، استاندارد، اولویت، مسئول و مهلت</summary>
        <div className="rv-grid">
          <label>موضوع<input dir="auto" value={f.topic} onChange={(e) => put({ topic: e.target.value })} /></label>
          <label>استاندارد یا مرجع<input dir="auto" value={f.stdRef} placeholder="مثلاً API 520 §5.2" onChange={(e) => put({ stdRef: e.target.value })} /></label>
          <label>اولویت<select value={f.priority} onChange={(e) => put({ priority: e.target.value as Priority })}>{(Object.keys(PRIORITY) as Priority[]).map((k) => <option key={k} value={k}>{PRIORITY[k].fa}</option>)}</select></label>
          <label>مسئول پاسخ<input dir="auto" value={f.ownerName} onChange={(e) => put({ ownerName: e.target.value })} /></label>
          <label>مهلت پاسخ<JalaliDateInput value={f.dueOn} onChange={(v) => put({ dueOn: v ?? '' })} /></label>
        </div></details>
      <div className="rv-line">
        {keep && edit?.fileName ? <span className="rv-file">{edit.fileName}<button type="button" aria-label="برداشتن پیوست" onClick={() => setKeep(false)}><X size={12} /></button></span> : <Attach file={file} onPick={setFile} />}
        <span style={{ flex: 1 }} />
        <button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => onDone(null)}>انصراف</button>
        <button type="submit" className="im-btn im-btn-sm rv-main" disabled={busy || !f.body.trim()}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} ثبت</button>
      </div>
      {err && <p className="rv-err" role="alert">{err}</p>}
    </form>
  )
}
export function Attach({ file, onPick, label = 'پیوست', accept }: { file: File | null; onPick: (f: File | null) => void; label?: string; accept?: string }) {
  return file ? <span className="rv-file">{file.name}<button type="button" aria-label="برداشتن پیوست" onClick={() => onPick(null)}><X size={12} /></button></span>
    : <label className="rv-attach"><Paperclip size={13} aria-hidden /> {label}<input type="file" accept={accept} aria-label={label} onChange={(e) => { onPick(e.target.files?.[0] ?? null); e.target.value = '' }} /></label>
}

// ── the list
export interface PanelProps {
  projectId: string; cycleId: string; revOf: (cycleId: string) => string; roots: BdComment[]; replies: Map<string, BdComment[]>; names: Map<string, string>; active: string | null; today: string
  /** comments may be written on this submission now */ writing: boolean
  /** places confirmed for earlier comments in this revision; `onPlace` proposes one */
  placeHere: Map<string, BdPlace>; onPlace?: (c: BdComment) => void
  onPick: (c: BdComment | null) => void; onEdit: (c: BdComment) => void
  filter: CFilter; onFilter: (f: CFilter) => void
}
export function CommentList(p: PanelProps) {
  const { roots, replies, filter: f, onFilter } = p
  const uid = useAuthStore((s) => s.profile?.id)
  const canApprove = useBdStore((s) => s.canApprove)
  const list = useMemo(() => filterComments(roots, replies, f, uid).sort(byPlace), [roots, replies, f, uid])
  const discs = [...new Set(roots.map((c) => c.discipline).filter(Boolean))].sort()
  const here = list.filter((c) => c.cycleId === p.cycleId), old = list.filter((c) => c.cycleId !== p.cycleId)
  const more = !!(f.disc || f.kind || f.level || f.aside)
  const [wide, setWide] = useState(false)
  const put = (x: Partial<CFilter>) => onFilter({ ...f, ...x })
  const aside = roots.filter((c) => c.status === 'merged' || c.status === 'dropped').length
  const STATES: [CFilter['state'], string][] = [['', 'همه'], ['live', 'منتظر پاسخ'], ['answered', 'پاسخ داده'], ['done', 'بسته'], ...(roots.some((c) => c.status === 'draft' || c.status === 'internal') ? [['draft', 'پیش‌نویس'] as [CFilter['state'], string]] : []), ...(canApprove || p.writing ? [['mine', 'من'] as [CFilter['state'], string]] : [])]
  return (
    <>
      <div className="rv-filter">
        <div className="rv-search"><Search size={14} aria-hidden /><input value={f.q} dir="auto" placeholder="جست‌وجو در کامنت‌ها" aria-label="جست‌وجو در کامنت‌ها" onChange={(e) => put({ q: e.target.value })} /><button type="button" className={wide || more ? 'on' : ''} aria-expanded={wide} aria-label="فیلترهای بیشتر" title="فیلترهای بیشتر" onClick={() => setWide(!wide)}><SlidersHorizontal size={14} /></button></div>
        <div className="rv-chips">{STATES.map(([k, l]) => <button key={k} type="button" aria-pressed={f.state === k} onClick={() => put({ state: k })}>{l}</button>)}</div>
        {(wide || more) && <div className="rv-grid">
          <select value={f.disc} aria-label="تخصص" onChange={(e) => put({ disc: e.target.value })}><option value="">همهٔ تخصص‌ها</option>{discs.map((d) => <option key={d}>{d}</option>)}</select>
          <select value={f.level} aria-label="درجهٔ الزام" onChange={(e) => put({ level: e.target.value as CFilter['level'] })}><option value="">الزامی و توصیه‌ای</option><option value="mandatory">الزامی</option><option value="advisory">توصیه‌ای</option></select>
          <select value={f.kind} aria-label="نوع نظر" onChange={(e) => put({ kind: e.target.value as CFilter['kind'] })}><option value="">همهٔ انواع</option>{(Object.keys(KIND) as Kind[]).map((k) => <option key={k} value={k}>{KIND[k].fa}</option>)}</select>
          {aside > 0 && <label className="rv-check"><input type="checkbox" checked={f.aside} onChange={(e) => put({ aside: e.target.checked })} /> تجمیع‌شده و کنارگذاشته ({fa(aside)})</label>}
          {more && <button type="button" className="rv-link" onClick={() => onFilter({ ...NO_FILTER, q: f.q, state: f.state })}>پاک کردن فیلترها</button>}
        </div>}
      </div>
      <div className="rv-list">
        {here.map((c) => <Item key={c.id} c={c} {...p} />)}
        {old.length > 0 && <h3>از ویرایش‌های دیگر این مدرک</h3>}
        {old.map((c) => <Item key={c.id} c={c} {...p} />)}
        {!list.length && <p className="rv-none">{roots.length ? 'کامنتی با این فیلتر نیست.' : p.writing ? 'هنوز کامنتی ثبت نشده است. یکی از ابزارهای نوار بالا را بردارید و روی مدرک بکشید، یا متنی را انتخاب کنید.' : 'برای این مدرک کامنتی ثبت نشده است.'}</p>}
      </div>
    </>
  )
}

function Item({ c, ...p }: PanelProps & { c: BdComment }) {
  const on = p.active === c.id, st = STATUS[c.status], ref = useRef<HTMLElement>(null)
  useEffect(() => { if (on) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [on])
  const rs = p.replies.get(c.id) ?? [], late = (c.status === 'open' || c.status === 'reopened') && c.dueOn && c.dueOn < p.today
  const moved = c.cycleId !== p.cycleId ? p.placeHere.get(c.id) : undefined
  const rival = c.conflictsWith && c.status === 'draft' ? p.names.get(c.conflictsWith) : null
  return (
    <article ref={ref} className={`rv-item${on ? ' on' : ''}${c.status === 'merged' || c.status === 'dropped' ? ' is-aside' : ''}`} style={{ ['--c' as string]: st.color }}>
      <button type="button" className="rv-item-h" aria-expanded={on} onClick={() => p.onPick(on ? null : c)}>
        <span className={`rv-num${c.mandatory ? '' : ' is-soft'}`}>{p.names.get(c.id)}</span>
        <span className="rv-item-b">
          <span className="rv-tags"><em>{st.fa}</em>{late && <em className="is-late">مهلت گذشته</em>}{rival && <em className="is-late">متناقض با {rival}</em>}{(c.priority === 'high' || c.priority === 'critical') && <i style={{ color: PRIORITY[c.priority].color }}>اولویت {PRIORITY[c.priority].fa}</i>}{moved && (moved.state === 'gone' ? <i>در این ویرایش نیست</i> : <i>اینجا ص {fa(moved.page!)}</i>)}<i>{c.page ? `ص ${fa(c.page)}` : 'کل مدرک'}{c.cycleId !== p.cycleId && ` · Rev ${p.revOf(c.cycleId)}`}</i></span>
          {c.topic && <b dir="auto">{c.topic}</b>}
          <Txt t={c.body} className={on ? '' : 'is-short'} />
          <small><bdi>{c.authorName || W('کارفرما')}</bdi>{c.discipline && <> · <bdi>{c.discipline}</bdi></>}{!on && rs.length > 0 && <> · <bdi>{fa(rs.length)} پاسخ</bdi></>}</small>
        </span>
      </button>
      {on && <Open c={c} rs={rs} {...p} />}
    </article>
  )
}

function Open({ c, rs, ...p }: PanelProps & { c: BdComment; rs: BdComment[] }) {
  const { cstep, canApprove: head, canWrite, canWaive, reviewers } = useBdStore()
  const uid = useAuthStore((s) => s.profile?.id), openFile = useOpenFile()
  const canApprove = head || reviewers.some((r) => r.cycleId === c.cycleId && r.userId === uid && r.lead) // the discipline's lead has the coordinator's desk
  const expert = canApprove || reviewers.some((r) => r.cycleId === c.cycleId && r.userId === uid), mine = c.author === uid
  const [form, setForm] = useState<'' | 'answer' | 'reopen' | 'waive' | 'remark' | 'close' | 'merge' | 'conflict'>('')
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const act = async (a: string, note = '', extra: Record<string, unknown> = {}) => { setBusy(true); setErr(''); const r = await cstep('ex_bd_comment_act', { p_id: c.id, p_act: a, p_note: note, p: extra }); setBusy(false); if ('error' in r) { setErr(r.error); return false } setForm(''); return true }
  const gaps = answerGaps(c, rs), [check, setCheck] = useState<'none' | { verdict: string; reasons: string[] } | null>(null)
  const weigh = async () => { const l = [...rs].reverse().find((r) => r.side === 'designer'); setBusy(true); setCheck(await askAi<{ verdict: string; reasons: string[] }>('check_reply', { comment: c.body, kind: KIND[c.kind].en, mandatory: c.mandatory, answer_type: l?.answerAct ? ANSWER[l.answerAct].en : '', reply: l?.body ?? '', has_attachment: !!l?.filePath }) ?? 'none'); setBusy(false) }
  const desk = !c.sentAt && p.writing, others = p.roots.filter((x) => x.id !== c.id && x.cycleId === c.cycleId && x.status === 'draft')
  const B = ({ i: I, t, a, danger, main }: { i: typeof Check; t: string; a: () => void; danger?: boolean; main?: boolean }) => <button type="button" className={`im-btn im-btn-sm ${main ? 'rv-main' : danger ? 'im-btn-danger' : 'im-btn-ghost'}`} disabled={busy} onClick={a}><I size={13} aria-hidden /> {t}</button>
  return (
    <div className="rv-open">
      <dl>
        <div><dt>نوع</dt><dd>{KIND[c.kind].fa}</dd></div><div><dt>درجه</dt><dd>{c.mandatory ? 'الزامی' : 'توصیه‌ای'}</dd></div>
        {c.stdRef && <div><dt>مرجع</dt><dd dir="auto">{c.stdRef}</dd></div>}{c.ownerName && <div><dt>مسئول پاسخ</dt><dd>{c.ownerName}</dd></div>}{c.dueOn && <div><dt>مهلت</dt><dd>{jalaliText(c.dueOn)}</dd></div>}
        <div><dt>ثبت</dt><dd>{when(c.createdAt)}</dd></div>{isDone(c.status) && c.closedAt && <div><dt>{c.status === 'waived' ? 'مجوز' : 'بستن'}</dt><dd>{c.closedByName} · {jalaliText(c.closedAt.slice(0, 10))}</dd></div>}
      </dl>
      {c.quote && <blockquote dir={dirOf(c.quote)}>{c.quote}</blockquote>}
      {c.filePath && <button type="button" className="rv-link" onClick={() => void openFile(c.filePath!)}><Paperclip size={12} aria-hidden /> {c.fileName || 'پیوست'}</button>}
      {rs.length > 0 && <ol className="rv-talk">{rs.map((r) => (
        <li key={r.id} className={`is-${r.side}`}><header><b>{r.side === 'employer' ? W('کارفرما') : W('مشاور طراح')}</b> {r.authorName}<time>{when(r.createdAt)}</time></header>
          {r.answerAct && <em>{ANSWER[r.answerAct].fa}</em>}{r.body && <Txt t={r.body} />}{r.filePath && <button type="button" className="rv-link" onClick={() => void openFile(r.filePath!)}><Paperclip size={12} aria-hidden /> {r.fileName || 'پیوست'}</button>}</li>))}</ol>}
      {c.status === 'waived' && <p className="rv-note"><ShieldCheck size={13} aria-hidden /> عبور با مجوز: {c.waiveReason}</p>}
      {expert && c.status === 'answered' && (gaps.length > 0 || check) && <div className="rv-ai"><b>{check === 'none' ? 'راهنما' : check ? 'نظر دستیار دربارهٔ پاسخ' : 'پیش از بستن بررسی کنید'}</b>{check && typeof check === 'object' ? <><p>{check.verdict === 'enough' ? 'پاسخ همهٔ بخش‌های کامنت را پوشش می‌دهد. درستی فنی آن با شماست.' : 'پاسخ به بررسی بیشتر نیاز دارد.'}</p>{check.reasons.map((x) => <p key={x}>• {x}</p>)}</> : <>{check === 'none' && <p>{NO_AI}</p>}{gaps.map((x) => <p key={x}>• {x}</p>)}</>}</div>}
      {!form && <div className="rv-acts">
        {desk && (c.status === 'draft' || c.status === 'internal') && (canApprove || mine) && <><B i={Pencil} t="ویرایش" a={() => p.onEdit(c)} /><B i={Trash2} t="کنار گذاشتن" danger a={() => { const why = mine ? '' : window.prompt('دلیل کنار گذاشتن این نظر:'); if (why === null || (!mine && !why.trim())) return; void act('drop', why) }} /></>}
        {desk && canApprove && c.status === 'draft' && <><B i={EyeOff} t="داخلی بماند" a={() => void act('internal')} />{others.length > 0 && <B i={GitMerge} t="تجمیع با…" a={() => setForm('merge')} />}{c.conflictsWith && p.names.has(c.conflictsWith) ? <B i={Scale} t="رفع تناقض" a={() => void act('conflict')} /> : others.length > 0 && <B i={Scale} t="تناقض با…" a={() => setForm('conflict')} />}</>}
        {desk && canApprove && c.status === 'internal' && <B i={Send} t="در فهرست ارسال" a={() => void act('restore')} />}
        {desk && (c.status === 'merged' || c.status === 'dropped') && (canApprove || mine) && <B i={RotateCcw} t="بازگرداندن" a={() => void act('restore')} />}
        {canWrite && isLive(c.status) && <B i={CornerDownLeft} t={c.status === 'answered' ? 'پاسخ تکمیلی' : W('ثبت پاسخ مشاور')} main={!canApprove || c.status !== 'answered'} a={() => setForm('answer')} />}
        {(canApprove || (expert && mine)) && c.status === 'answered' && <><B i={Check} t="تأیید و بستن" main a={() => void act('close')} /><B i={RotateCcw} t="برگشت برای اصلاح" danger a={() => setForm('reopen')} /></>}
        {expert && c.status === 'answered' && !check && <B i={Sparkles} t="سنجش پاسخ" a={() => void weigh()} />}
        {(canApprove || (expert && mine)) && !c.mandatory && (c.status === 'open' || c.status === 'reopened') && <B i={Check} t="بستن بدون پاسخ" a={() => setForm('close')} />}
        {(canApprove || (expert && mine)) && isDone(c.status) && <B i={RotateCcw} t="باز کردن دوباره" a={() => setForm('reopen')} />}
        {canWaive && c.mandatory && isLive(c.status) && <B i={ShieldCheck} t="عبور با مجوز" a={() => setForm('waive')} />}
        {p.onPlace && c.cycleId !== p.cycleId && c.page && c.sentAt && <B i={LocateFixed} t={p.placeHere.has(c.id) ? 'محل دیگر در این ویرایش' : 'محل در این ویرایش'} a={() => p.onPlace!(c)} />}
        {(c.sentAt ? expert || canWrite : expert) && <B i={CornerDownLeft} t="یادداشت" a={() => setForm('remark')} />}
      </div>}
      {(form === 'merge' || form === 'conflict') && <div className="rv-form"><b>{form === 'merge' ? 'این نظر در کدام نظر تجمیع شود؟' : 'با کدام نظر متناقض است؟'}</b><p>{form === 'merge' ? W('متن و نام ثبت‌کنندهٔ این نظر محفوظ می‌ماند و فقط نظر مقصد برای مشاور ارسال می‌شود.') : W('تا رفع تناقض، مجموعهٔ کامنت‌ها برای مشاور ارسال نمی‌شود.')}</p>{others.map((o) => <button key={o.id} type="button" className="rv-pick" disabled={busy} onClick={() => void act(form, '', { with: o.id })}><span className="rv-num" style={{ ['--c' as string]: STATUS.draft.color }}>{p.names.get(o.id)}</span><span dir={dirOf(o.body)}>{o.body}</span></button>)}<button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => setForm('')}>انصراف</button></div>}
      {form && form !== 'merge' && form !== 'conflict' && <Say key={form} kind={form} projectId={p.projectId} busy={busy} onSend={(note, extra) => act(form, note, extra)} onCancel={() => setForm('')} />}
      {err && <p className="rv-err" role="alert">{err}</p>}
      <Trail id={c.id} stamp={`${c.status}${rs.length}${c.body.length}`} names={p.names} />
    </div>
  )
}
const SAY: Record<'answer' | 'reopen' | 'waive' | 'remark' | 'close', { title: string; hint: string; go: string }> = WT({
  answer: { title: 'پاسخ مشاور طراح', hint: 'توضیح فنی، فارسی یا انگلیسی…', go: 'ثبت پاسخ' }, reopen: { title: 'چه چیزی باید اصلاح شود؟', hint: 'دلیل برگشت…', go: 'برگشت برای اصلاح' },
  waive: { title: 'عبور از کامنت الزامی با مجوز', hint: 'دلیل فنی و مستند تصمیم (صورت‌جلسه، نامه…)', go: 'ثبت مجوز' }, remark: { title: 'یادداشت', hint: 'یادداشت…', go: 'ثبت' }, close: { title: 'بستن بدون پاسخ مشاور', hint: 'دلیل بستن…', go: 'بستن کامنت' },
})
function Say({ kind, projectId, busy, onSend, onCancel }: { kind: keyof typeof SAY; projectId: string; busy: boolean; onSend: (note: string, extra: Record<string, unknown>) => Promise<boolean>; onCancel: () => void }) {
  const upload = useBdStore((s) => s.upload)
  const [t, setT] = useState(''), [ans, setAns] = useState<Answer | ''>(''), [file, setFile] = useState<File | null>(null), [err, setErr] = useState(''), [up, setUp] = useState(false)
  const ok = kind === 'answer' ? !!ans && (ans === 'fixed' || !!t.trim()) : kind === 'remark' ? !!t.trim() || !!file : t.trim().length >= (kind === 'waive' ? 10 : 1)
  const send = async () => {
    const x: Record<string, unknown> = { lang: langOf(t) }
    if (kind === 'answer') x.answer = ans
    if (file) { setUp(true); const u = await upload(projectId, file); setUp(false); if ('error' in u) { setErr(u.error); return } x.file_path = u.path; x.file_name = file.name }
    await onSend(t, x)
  }
  return (
    <div className="rv-form">
      <b>{SAY[kind].title}</b>
      {kind === 'answer' && <div className="rv-answers" role="radiogroup" aria-label="نوع پاسخ">{(Object.keys(ANSWER) as Answer[]).map((k) => <button key={k} type="button" role="radio" aria-checked={ans === k} onClick={() => setAns(k)}>{ANSWER[k].fa}</button>)}</div>}
      <textarea autoFocus rows={3} dir={t ? dirOf(t) : 'rtl'} value={t} placeholder={SAY[kind].hint} aria-label={SAY[kind].title} onChange={(e) => setT(e.target.value)} />
      <div className="rv-line"><Attach file={file} onPick={setFile} /><span style={{ flex: 1 }} /><button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={onCancel}>انصراف</button><button type="button" className="im-btn im-btn-sm rv-main" disabled={busy || up || !ok} onClick={() => void send()}>{(busy || up) && <Loader2 size={13} className="animate-spin" />}{SAY[kind].go}</button></div>
      {err && <p className="rv-err" role="alert">{err}</p>}
    </div>
  )
}
/** the steps of one comment, read when it is opened */
function Trail({ id, stamp, names }: { id: string; stamp: string; names: Map<string, string> }) {
  const [open, setOpen] = useState(false), [rows, setRows] = useState<{ id: number; at: string; name: string; act: string; note: string; was: { body?: string } | null }[] | null>(null)
  useEffect(() => { if (open) void supabase.from(T('ex_bd_comment_log')).select('id,at,name,act,note,was').eq('comment_id', id).order('id', { ascending: false }).then(({ data }) => setRows((data ?? []) as typeof rows)) }, [open, id, stamp])
  return (
    <details className="rv-trail" onToggle={(e) => setOpen(e.currentTarget.open)}><summary><History size={12} aria-hidden /> تاریخچه</summary>
      {!rows ? <p>در حال خواندن…</p> : !rows.length ? <p>این کامنت پیش از راه‌اندازی تاریخچه ثبت شده است.</p> : <ul>{rows.map((r) => <li key={r.id}><b>{DOC_ACT[r.act] ?? r.act}</b> {r.name} <time>{when(r.at)}</time>{r.act === 'merge' ? <span>در نظر {names.get(r.note) ?? '—'}</span> : r.note && r.act === 'plan' ? <span>{r.note}</span> : null}{r.was?.body && <span dir={dirOf(r.was.body)}>متن پیشین: {r.was.body}</span>}</li>)}</ul>}
    </details>
  )
}
export const Warn = ({ children }: { children: React.ReactNode }) => <p className="rv-warn"><AlertTriangle size={14} aria-hidden /><span>{children}</span></p>
