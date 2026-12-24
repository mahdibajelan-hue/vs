import { useEffect, useState } from 'react'
import { Check, CheckCircle2, CircleDashed, Copy, FileCog, FileText, GitMerge, Loader2, Sparkles, Trash2, UserPlus } from 'lucide-react'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { supabase } from '../../../lib/supabaseClient'
import { useAuthStore } from '../../../store/useAuthStore'
import { DISC_NAMES } from '../../engineering/lib/disciplines'
import { fa } from '../../execution/components/common'
import { RESULT_COLOR, RESULT_FA, type EngCycleRow, type EngDocRow } from '../../execution/epcTypes'
import { jalaliText } from '../../execution/lib/periods'
import { RESULT_CHOICES, type BdComment, type BdTransmittal } from '../bdFlow'
import { RESULT_ADVICE, STAGES, stageOf, unmanned } from '../routeCore'
import { useOpenFile } from '../BdDocCycle'
import { useBdStore } from '../useBdStore'
import { Attach, Warn } from './CommentPanel'
import { askAi, NO_AI } from './ai'
import { roundSummary, similarPairs } from './assist'
import { ChecklistPanel } from './LibraryParts'
import { countOf, isOfficial, STATUS } from './reviewCore'
import { T, W } from '../words'
import { useStamps } from '../stamp/stampStore'

/** one round of review: who looks at it, how far it is, and the employer's decision that sends the comments to the designer */
export function RoundPanel({ projectId, doc, cycle, t, roots, replies, names, today, onPick, onIssue }: { projectId: string; doc: EngDocRow; cycle: EngCycleRow; t: BdTransmittal | undefined; roots: BdComment[]; replies: Map<string, BdComment[]>; names: Map<string, string>; today: string; onPick: (c: BdComment) => void; onIssue: (text: string) => void }) {
  const { step, cstep, upload, canApprove, canWrite, reviewers, routing } = useBdStore()
  const uid = useAuthStore((s) => s.profile?.id), openFile = useOpenFile()
  const team = reviewers.filter((r) => r.cycleId === cycle.id), me = team.find((r) => r.userId === uid)
  const [busy, setBusy] = useState(''), [err, setErr] = useState('')
  const lead = team.find((r) => r.lead), coord = canApprove || !!me?.lead, bare = canApprove ? unmanned(doc, routing) : []
  const [picked, setResult] = useState<string | null>(null), result = picked ?? (lead?.doneAt ? lead.advice ?? '' : ''), [due, setDue] = useState(''), [advice, setAdvice] = useState('')
  const stage = stageOf({ result: cycle.result, received: t?.status === 'received' || !!cycle.receivedOn, team, today }), at = STAGES.findIndex((s) => s.k === stage)
  const k = countOf(roots, today), pending = cycle.result === 'pending', open = pending && (t?.status === 'issued' || t?.status === 'received')
  const drafts = roots.filter((c) => c.cycleId === cycle.id && c.status === 'draft'), waiting = team.filter((r) => !r.doneAt)
  const run = async (key: string, f: () => Promise<{ error: string } | { data: unknown }>) => { setBusy(key); setErr(''); const r = await f(); setBusy(''); if ('error' in r) setErr(r.error); return !('error' in r) }
  const decide = async () => {
    const l = RESULT_CHOICES.find((x) => x.k === result)?.label ?? ''
    if (!window.confirm(`${l}\n${drafts.length ? W`${fa(drafts.length)} کامنت شماره می‌گیرد و همراه این وضعیت برای مشاور ارسال می‌شود.` : 'کامنت تازه‌ای ارسال نمی‌شود.'}${waiting.length ? `\n${fa(waiting.length)} کارشناس هنوز پایان بررسی را اعلام نکرده‌اند.` : ''}\nپیشرفت و صورت‌وضعیت با این وضعیت حساب می‌شود. ثبت شود؟`)) return
    if (await run('decide', () => step('ex_bd_review', { p_id: t!.id, p_items: [{ cycle_id: cycle.id, result, on: today, due: due || null }], p_final: true }))) { setResult(''); if (result === 'approved' && cycle.filePath?.toLowerCase().endsWith('.pdf')) useStamps.getState().show([doc.id]) }
  }
  return (
    <div className="rv-round">
      {t && (canApprove || !!me) && <ol className="rv-steps" aria-label="گردش بررسی">{STAGES.map((s, i) => <li key={s.k} className={i < at || stage === 'done' ? 'is-ok' : i === at ? 'is-now' : undefined} aria-current={i === at ? 'step' : undefined}>{s.fa}</li>)}</ol>}
      <section>
        <h3>وضعیت این ارسال</h3>
        <dl><div><dt>ترانسمیتال</dt><dd dir="ltr">{t?.code ?? '—'}</dd></div><div><dt>ویرایش</dt><dd dir="ltr">Rev {cycle.rev}</dd></div><div><dt>صدور</dt><dd>{jalaliText(cycle.submittedOn)}</dd></div><div><dt>نتیجه</dt><dd style={{ color: RESULT_COLOR[cycle.result], fontWeight: 800 }}>{pending ? W('در بررسی کارفرما') : RESULT_FA[cycle.result]}</dd></div></dl>
        <h3>کامنت‌های مدرک (همهٔ ویرایش‌ها)</h3>
        <ul className="rv-meter">
          <li><b>{fa(k.live)}</b>منتظر پاسخ</li><li><b>{fa(k.answered)}</b>پاسخ داده</li><li><b>{fa(k.done)}</b>بسته</li><li className={k.mandatoryOpen ? 'is-bad' : 'is-good'}><b>{fa(k.mandatoryOpen)}</b>الزامی باز</li>
        </ul>
        {k.mandatoryOpen > 0 ? <Warn>تا بستن {fa(k.mandatoryOpen)} کامنت الزامی، این مدرک Approved نمی‌شود؛ مگر با مجوز و ثبت دلیل مسئول مجاز.</Warn> : roots.length > 0 && <p className="rv-good"><CheckCircle2 size={14} aria-hidden /> کامنت الزامی بازی نمانده است.</p>}
      </section>
      <section>
        <h3>فایل‌ها</h3>
        <div className="rv-files">
          {cycle.filePath && <button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => void openFile(cycle.filePath!)}>PDF اصلی</button>}
          {cycle.nativePath ? <button type="button" className="im-btn im-btn-sm im-btn-ghost" title={cycle.nativeName ?? ''} onClick={() => void openFile(cycle.nativePath!)}><FileCog size={13} aria-hidden /> Native: <span dir="ltr">{cycle.nativeName}</span></button>
            : canWrite && cycle.result !== 'withdrawn' ? <Attach file={null} label={busy === 'native' ? 'در حال بارگذاری…' : 'پیوست فایل Native (Word، Excel، DWG…)'} onPick={(f) => { if (f) void run('native', async () => { const u = await upload(projectId, f); return 'error' in u ? u : step('ex_bd_cycle_native', { p_cycle: cycle.id, p_path: u.path, p_name: f.name }) }) }} />
              : <span className="rv-mute">فایل Native همراه این ارسال نیست.</span>}
        </div>
      </section>
      {t && (canApprove || team.length > 0) && <section>
        <h3>کارشناسان بررسی</h3>
        {team.length > 0 && <ul className="rv-team">{team.map((r) => <li key={r.id}>{r.doneAt ? <CheckCircle2 size={15} className="ok" aria-label="تمام شد" /> : <CircleDashed size={15} aria-label="در حال بررسی" />}<span><b>{r.userName}{r.lead && <em> سرگروه</em>}</b><small>{[r.discipline, `${fa(roots.filter((c) => c.cycleId === cycle.id && c.author === r.userId).length)} نظر`, r.advice && `پیشنهاد: ${RESULT_ADVICE[r.advice]}`, r.doneAt ? `پایان ${jalaliText(r.doneAt.slice(0, 10))}` : r.dueOn && `مهلت ${jalaliText(r.dueOn)}`].filter(Boolean).join(' · ')}</small></span>
          {open && canApprove && !r.lead && <button type="button" className="rv-link" title="تجمیع نظرها به این شخص سپرده شود" disabled={!!busy} onClick={() => void run('team', () => cstep('ex_bd_reviewer_set', { p_cycle: cycle.id, p_user: r.userId, p_act: 'lead' }))}>سرگروه شود</button>}
          {open && canApprove && <button type="button" className="rv-x" aria-label={`حذف ${r.userName}`} disabled={!!busy} onClick={() => void run('team', () => cstep('ex_bd_reviewer_set', { p_cycle: cycle.id, p_user: r.userId, p_act: 'remove' }))}><Trash2 size={13} /></button>}</li>)}</ul>}
        {!team.length && <p className="rv-mute">{W('بدون تعیین کارشناس، هر عضو کارفرما با حق تأیید می‌تواند نظر ثبت کند.')}</p>}
        {bare.length > 0 && open && <Warn>برای این رشته‌ها کارشناسی در «تنظیمات» تعریف نشده است: {bare.join('، ')}</Warn>}
        {open && canApprove && t.status === 'received' && routing.experts.some((e) => e.side === 'employer') && <button type="button" className="im-btn im-btn-sm im-btn-ghost" disabled={!!busy} onClick={() => void run('team', () => cstep('ex_bd_route_again', { p_cycle: cycle.id }))}>ارجاع دوباره طبق جدول کارشناسان</button>}
        {me?.lead && open && !me.doneAt && <div className="rv-form"><b>{W('تحویل به رئیس مهندسی')}</b><p>نظرهای تکراری را تجمیع و موارد نادرست را با دلیل کنار بگذارید؛ سپس وضعیت پیشنهادی را انتخاب کنید.</p><label>وضعیت پیشنهادی<select value={advice} onChange={(e) => setAdvice(e.target.value)}><option value="">انتخاب…</option>{RESULT_CHOICES.map((x) => <option key={x.k} value={x.k}>{x.label}</option>)}</select></label><button type="button" className="im-btn im-btn-sm rv-main" disabled={!!busy || !advice} onClick={() => void run('me', () => cstep('ex_bd_reviewer_set', { p_cycle: cycle.id, p_user: null, p_act: 'done', p_advice: advice }))}><Check size={13} aria-hidden /> تجمیع تمام شد</button></div>}
        {me && open && (!me.lead || me.doneAt) && <button type="button" className="im-btn im-btn-sm rv-main" disabled={!!busy} onClick={() => void run('me', () => cstep('ex_bd_reviewer_set', { p_cycle: cycle.id, p_user: null, p_act: me.doneAt ? 'undone' : 'done' }))}><Check size={13} aria-hidden /> {me.doneAt ? 'بررسی من ادامه دارد' : 'بررسی من تمام شد'}</button>}
        {open && canApprove && <AddExpert projectId={projectId} taken={team.map((r) => r.userId)} discipline={doc.discipline} busy={!!busy} onAdd={(u, d, on) => run('team', () => cstep('ex_bd_reviewer_set', { p_cycle: cycle.id, p_user: u, p_act: 'add', p_discipline: d, p_due: on || null }))} />}
      </section>}
      {t && <ChecklistPanel projectId={projectId} doc={doc} cycle={cycle} can={open && (canApprove || !!me)} onIssue={onIssue} />}
      {open && coord && drafts.length > 1 && <Alike drafts={drafts} names={names} onPick={onPick} busy={!!busy} onJoin={(from, to) => run('join', () => cstep('ex_bd_comment_act', { p_id: from, p_act: 'merge', p: { with: to } }))} onClash={(a, b) => run('join', () => cstep('ex_bd_comment_act', { p_id: a, p_act: 'conflict', p: { with: b } }))} />}
      {roots.length > 0 && <Summary doc={doc} cycle={cycle} roots={roots} replies={replies} today={today} />}
      {open && canApprove && t && <section className="rv-decide">
        <h3>{W('تعیین وضعیت و ارسال به مشاور')}</h3>
        {k.conflicts > 0 && <Warn>دو نظر متناقض هنوز تعیین تکلیف نشده‌اند.</Warn>}
        {waiting.length > 0 && <Warn>بررسی {fa(waiting.length)} کارشناس هنوز تمام نشده است: {waiting.map((r) => r.userName).join('، ')}</Warn>}
        <label>وضعیت مدرک<select value={result} onChange={(e) => setResult(e.target.value)}><option value="">انتخاب…</option>{RESULT_CHOICES.map((x) => <option key={x.k} value={x.k} disabled={x.k === 'approved' && k.mandatoryOpen > 0}>{x.label}</option>)}</select></label>
        {result === 'approved' && cycle.filePath && <p className="rv-mute">{W('پس از ثبت، پنجرهٔ درج مهر AFD باز می‌شود.')}</p>}
        {drafts.length > 0 && <label>مهلت پاسخ (برای کامنت‌های بی‌مهلت)<JalaliDateInput value={due} onChange={(v) => setDue(v ?? '')} /></label>}
        <button type="button" className="im-btn rv-main" disabled={!result || !!busy} onClick={() => void decide()}>{busy === 'decide' && <Loader2 size={14} className="animate-spin" />}{drafts.length ? `ثبت وضعیت و ارسال ${fa(drafts.length)} کامنت` : 'ثبت وضعیت'}</button>
      </section>}
      {err && <p className="rv-err" role="alert">{err}</p>}
    </div>
  )
}
/** comments of the experts that seem to say the same thing, or the opposite */
function Alike({ drafts, names, busy, onPick, onJoin, onClash }: { drafts: BdComment[]; names: Map<string, string>; busy: boolean; onPick: (c: BdComment) => void; onJoin: (from: string, to: string) => Promise<boolean>; onClash: (a: string, b: string) => Promise<boolean> }) {
  const local = similarPairs(drafts).map((p) => ({ ids: [p.a.id, p.b.id], kind: 'same', why: `شباهت ${fa(Math.round(p.score * 100))}٪` }))
  const [ai, setAi] = useState<'busy' | 'none' | { ids: string[]; kind: string; why: string }[] | null>(null), groups = (Array.isArray(ai) ? ai : local).map((g) => ({ ...g, ids: g.ids.filter((id) => drafts.some((c) => c.id === id)) })).filter((g) => g.ids.length > 1)
  const ask = async () => { setAi('busy'); setAi((await askAi<{ groups: { ids: string[]; kind: string; why: string }[] }>('similar', { comments: drafts.map((c) => ({ id: c.id, page: c.page, discipline: c.discipline, body: c.body })) }))?.groups ?? 'none') }
  return <section><h3>نظرهای مشابه یا متناقض</h3>{groups.map((g) => <div key={g.ids.join()} className="rv-ai"><p><b>{g.kind === 'conflict' ? 'متناقض' : 'مشابه'}</b> · {g.why}</p><div className="rv-line">{g.ids.map((id) => { const c = drafts.find((x) => x.id === id); return c && <button key={id} type="button" className="im-btn im-btn-sm im-btn-ghost" title={c.body} onClick={() => onPick(c)}>{names.get(id)}</button> })}</div>
      {g.ids.length === 2 && <div className="rv-line">{g.kind !== 'conflict' && g.ids.map((id, i) => <button key={id} type="button" className="rv-link" disabled={busy} title={W('نظر دیگر در این نظر تجمیع می‌شود و فقط همین برای مشاور می‌رود')} onClick={() => void onJoin(g.ids[1 - i], id)}><GitMerge size={13} aria-hidden /> {names.get(id)} بماند</button>)}<button type="button" className="rv-link" disabled={busy} onClick={() => void onClash(g.ids[0], g.ids[1])}>متناقض‌اند</button></div>}</div>)}
    {!groups.length && <p className="rv-mute">مورد مشابهی پیدا نشد.</p>}{ai === 'none' && <p className="rv-mute">{NO_AI}</p>}<p className="rv-mute">تجمیع با انتخاب شما انجام می‌شود؛ متن و نام نویسندهٔ نظر تجمیع‌شده در سوابق می‌ماند.</p><button type="button" className="rv-link" disabled={ai === 'busy'} onClick={() => void ask()}>{ai === 'busy' ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} aria-hidden />} بررسی دقیق‌تر با دستیار</button></section>
}
function Summary({ doc, cycle, roots, replies, today }: { doc: EngDocRow; cycle: EngCycleRow; roots: BdComment[]; replies: Map<string, BdComment[]>; today: string }) {
  const [open, setOpen] = useState(false), [ai, setAi] = useState<'busy' | 'none' | string | null>(null), plain = roundSummary({ docNo: doc.docNo, title: doc.title, rev: cycle.rev, result: cycle.result === 'pending' ? W('در بررسی کارفرما') : RESULT_FA[cycle.result], roots, replies, today, fa: (n) => fa(n) })
  const text = ai && ai !== 'busy' && ai !== 'none' ? ai : plain
  const ask = async () => { setAi('busy'); setAi((await askAi<{ text: string }>('summary', { facts: plain, comments: roots.filter((c) => isOfficial(c.status)).slice(0, 60).map((c) => ({ status: STATUS[c.status].en, mandatory: c.mandatory, discipline: c.discipline, body: c.body.slice(0, 400) })) }))?.text || 'none') }
  return <section><button type="button" className="rv-fold" aria-expanded={open} onClick={() => setOpen(!open)}><FileText size={15} aria-hidden /><b>خلاصهٔ مدیریتی</b></button>{open && <><p style={{ margin: 0, fontSize: 13, lineHeight: 2, whiteSpace: 'pre-line' }}>{text}</p>{ai === 'none' && <p className="rv-mute">{NO_AI}</p>}<div className="rv-line"><button type="button" className="rv-link" onClick={() => void navigator.clipboard?.writeText(text)}><Copy size={13} aria-hidden /> کپی متن</button><button type="button" className="rv-link" disabled={ai === 'busy'} onClick={() => void ask()}>{ai === 'busy' ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} aria-hidden />} بازنویسی با دستیار</button></div></>}</section>
}
function AddExpert({ projectId, taken, discipline, busy, onAdd }: { projectId: string; taken: string[]; discipline: string; busy: boolean; onAdd: (user: string, disc: string, due: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false), [people, setPeople] = useState<{ id: string; name: string }[] | null>(null)
  const [u, setU] = useState(''), [d, setD] = useState(discipline), [on, setOn] = useState('')
  useEffect(() => { if (open && !people) void supabase.rpc(T('ex_bd_people'), { p_project: projectId }).then(({ data }) => setPeople((data ?? []) as { id: string; name: string }[])) }, [open, people, projectId])
  if (!open) return <button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => setOpen(true)}><UserPlus size={13} aria-hidden /> افزودن کارشناس</button>
  const free = (people ?? []).filter((x) => !taken.includes(x.id))
  return (
    <div className="rv-form">
      {people && !free.length ? <p>شخص دیگری در تیم این پروژه نیست؛ اعضا در «مدیریت کاربران» به پروژه افزوده می‌شوند.</p> : <div className="rv-grid">
        <label>کارشناس<select value={u} onChange={(e) => setU(e.target.value)}><option value="">{people ? 'انتخاب…' : 'در حال خواندن…'}</option>{free.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label>تخصص<select value={d} onChange={(e) => setD(e.target.value)}><option value="">—</option>{[...new Set([discipline, ...DISC_NAMES])].filter(Boolean).map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>مهلت بررسی<JalaliDateInput value={on} onChange={(v) => setOn(v ?? '')} /></label></div>}
      <div className="rv-line"><span style={{ flex: 1 }} /><button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => setOpen(false)}>انصراف</button><button type="button" className="im-btn im-btn-sm rv-main" disabled={!u || busy} onClick={() => void onAdd(u, d, on).then((ok) => { if (ok) { setU(''); setOpen(false) } })}>افزودن</button></div>
    </div>
  )
}
