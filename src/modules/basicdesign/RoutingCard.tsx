import { useMemo, useState } from 'react'
import { Loader2, Plus, RotateCcw, Save, Star, X } from 'lucide-react'
import { DISC_NAMES } from '../engineering/lib/disciplines'
import { fa } from '../execution/components/common'
import { Fragment } from 'react'
import { useBdStore } from './useBdStore'
import { TYPES } from './review/library'
import type { Expert, RouteSide } from './routeCore'
import './basicdesign.css'
import { W, WT } from './words'

type Row = Pick<Expert, 'discipline' | 'userId' | 'name' | 'lead' | 'ok'>
const TITLE: Record<RouteSide, string> = WT({ employer: 'کارشناسان کارفرما (بررسی مدارک)', designer: 'کارشناسان مشاور طراح (تهیهٔ مدرک و رفع کامنت)' })
const HINT: Record<RouteSide, string> = { employer: 'با تأیید دریافت ترانسمیتال، هر مدرک خودکار به کارشناسان همین رشته‌ها سپرده می‌شود. سرگروهِ رشتهٔ اصلی نظرها را تجمیع می‌کند.', designer: 'سرگروه هر رشته مسئول مدارک همان رشته است، مگر برای مدرکی شخص دیگری تعیین شود. کامنت‌ها نیز با رشتهٔ خود به کارشناس می‌رسند.' }

/** the experts of one side, a line per discipline; the star is the lead */
function Side({ projectId, side, can }: { projectId: string; side: RouteSide; can: boolean }) {
  const { routing, rstep } = useBdStore(), saved = useMemo(() => routing.experts.filter((e) => e.side === side), [routing.experts, side])
  const [draft, setDraft] = useState<Row[] | null>(null), rows = draft ?? saved, people = routing.people[side]
  const [disc, setDisc] = useState(''), [who, setWho] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  const discs = [...new Set(rows.map((r) => r.discipline))].sort()
  const add = () => { if (!disc || !who || rows.some((r) => r.discipline === disc && r.userId === who)) return; setDraft([...rows, { discipline: disc, userId: who, name: people.find((p) => p.id === who)?.name ?? '', lead: !rows.some((r) => r.discipline === disc), ok: true }]); setWho('') }
  const save = async () => { setBusy(true); const e = await rstep('ex_bd_experts_save', { p_project: projectId, p_side: side, p_rows: rows.filter((r) => r.ok).map((r) => ({ discipline: r.discipline, user_id: r.userId, lead: r.lead })) }); setBusy(false); setMsg(e ?? 'ذخیره شد.'); if (!e) setDraft(null) }
  return (
    <div className="bd-rt">
      <h3>{TITLE[side]}</h3><p className="im-helper">{HINT[side]}</p>
      {!discs.length ? <p className="bd-wl-none">کارشناسی تعریف نشده است.</p> : <dl>{discs.map((d) => <Fragment key={d}><dt dir="ltr">{d}</dt><dd>{rows.filter((r) => r.discipline === d).map((r) => (
        <span key={r.userId} className={r.ok ? undefined : 'is-bad'} title={r.ok ? undefined : 'دیگر عضو تیم این طرف نیست و با ذخیره حذف می‌شود'}>
          <button type="button" disabled={!can} className={r.lead ? 'on' : ''} aria-pressed={r.lead} aria-label={`سرگروه ${d}: ${r.name}`} title={r.lead ? 'سرگروه' : 'انتخاب به‌عنوان سرگروه'} onClick={() => setDraft(rows.map((x) => (x.discipline === d ? { ...x, lead: x.userId === r.userId && !x.lead } : x)))}><Star size={12} fill={r.lead ? 'currentColor' : 'none'} /></button>{r.name}
          {can && <button type="button" aria-label={`حذف ${r.name} از ${d}`} onClick={() => setDraft(rows.filter((x) => x !== r))}><X size={12} /></button>}</span>))}</dd></Fragment>)}</dl>}
      {can && <div className="bd-row">
        <label className="ex-lab">رشته<select value={disc} onChange={(e) => setDisc(e.target.value)}><option value="">انتخاب…</option>{DISC_NAMES.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="ex-lab">کارشناس<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">{people.length ? 'انتخاب…' : 'کسی در تیم این طرف نیست'}</option>{people.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <button type="button" className="im-btn im-btn-sm" disabled={!disc || !who} onClick={add}><Plus size={13} /> افزودن</button>
        <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={!draft || busy} onClick={() => void save()}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} ذخیره</button>
        {draft && <button type="button" className="im-btn im-btn-sm" onClick={() => setDraft(null)}>انصراف</button>}</div>}
      {can && !people.length && <p className="im-helper">{side === 'designer' ? W('اعضا در «مدیریت کاربران» با سمت «مشاور طراح» به پروژه افزوده می‌شوند.') : 'اعضا در «مدیریت کاربران» به تیم پروژه افزوده می‌شوند.'}</p>}
      {msg && <p className="im-helper" role="status">{msg}</p>}
    </div>
  )
}
/** which disciplines look at each kind of document */
function Matrix({ projectId, can }: { projectId: string; can: boolean }) {
  const { routing, rstep } = useBdStore(), [err, setErr] = useState(''), [busy, setBusy] = useState('')
  const manned = new Set(routing.experts.filter((e) => e.side === 'employer' && e.ok).map((e) => e.discipline))
  const save = async (t: string, d: string[] | null) => { setBusy(t); setErr(await rstep('ex_bd_route_save', { p_project: projectId, p_type: t, p_disciplines: d }) ?? ''); setBusy('') }
  return (
    <div className="bd-rt">
      <h3>مدارک چندواحدی</h3><p className="im-helper">هر مدرک همیشه به رشتهٔ خودش می‌رود. رشته‌های زیر هم‌زمان با آن همان مدرک را می‌بینند. نوع مدرک از شماره و عنوان آن تشخیص داده می‌شود.</p>
      <dl>{TYPES.map(({ k, fa: label }) => { const ds = routing.routes[k] ?? []; return <Fragment key={k}><dt>{label}</dt><dd>
        {ds.map((d) => <span key={d} className={manned.has(d) ? undefined : 'is-bad'} title={manned.has(d) ? undefined : 'برای این رشته کارشناسی تعریف نشده است'}><bdi>{d}</bdi>{can && <button type="button" disabled={!!busy} aria-label={`حذف ${d} از ${label}`} onClick={() => void save(k, ds.filter((x) => x !== d))}><X size={12} /></button>}</span>)}
        {!ds.length && <small>فقط رشتهٔ خود مدرک</small>}
        {can && <select value="" disabled={!!busy} aria-label={`افزودن رشته به ${label}`} onChange={(e) => { if (e.target.value) void save(k, [...ds, e.target.value]) }}><option value="">+ رشته</option>{DISC_NAMES.filter((x) => !ds.includes(x)).map((x) => <option key={x}>{x}</option>)}</select>}
        {can && <button type="button" className="bd-rt-x" disabled={!!busy} title="بازگشت به پیش‌فرض" aria-label={`پیش‌فرض ${label}`} onClick={() => void save(k, null)}><RotateCcw size={12} /></button>}</dd></Fragment> })}</dl>
      {err && <p className="ex-bad" role="alert">{err}</p>}
    </div>
  )
}
export function RoutingCard({ projectId }: { projectId: string }) {
  const { canApprove, routing } = useBdStore(), n = routing.experts.length
  return (
    <section className="im-card bd-days">
      <h2>کارشناسان و گردش مدارک {n > 0 && <small>({fa(new Set(routing.experts.map((e) => e.userId)).size)} نفر)</small>}</h2>
      <Side projectId={projectId} side="employer" can={canApprove} />
      <Matrix projectId={projectId} can={canApprove} />
      <Side projectId={projectId} side="designer" can={routing.mayIssue} />
    </section>
  )
}
