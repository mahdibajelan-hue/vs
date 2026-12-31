import { minutesParties } from './minutesParties'
import { useEffect, useMemo, useState } from 'react'
import { Archive, BarChart3, Check, ClipboardCheck, Copy, Eye, FileLock2, FilePlus2, FileText, Filter, Gavel, Hourglass, LayoutDashboard, ListChecks, Loader2, Printer, Search, Settings2, Trash2, Users } from 'lucide-react'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { formatJalaliFa } from '../../../lib/jalali'
import { useRemembered } from '../../../lib/navMemory'
import { supabase } from '../../../lib/supabaseClient'
import { Chip, CountUp, EmptyArt, Field, Note, Toggle } from '../components/ui'
import { M_STATUS, MTYPE, OPEN_R, POLICY, R_STATUS, effStatus, onTime } from './labels'
import { MinutesEditor, blankPerson, newDraft } from './MinutesEditor'
import { draftFromMeeting } from './fromMeeting'
import { FinalPdfViewer } from './FinalPdf'
import { useOfficeStore } from '../store/useOfficeStore'
import { MinutesView } from './MinutesView'
import { DEFAULT_PAPER, downloadMinutesWord, printMinutes } from './minutesPaper'
import { ProjectsPick, UserPick } from './pickers'
import { useMinutesStore, type Draft, type MRes, type Minutes, type PaperText } from './useMinutesStore'
import './minutes.css'

type Sub = 'dash' | 'list' | 'resolutions' | 'pending' | 'archive' | 'settings'
const SUBS: Sub[] = ['dash', 'list', 'resolutions', 'pending', 'archive', 'settings']
const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
/** Jalali year-month of an ISO date, e.g. «۱۴۰۵/۰۹» */
const jm = (iso: string) => formatJalaliFa(iso).slice(0, 7)

/**
 * «مرکز مدیریت جلسات و مصوبات» inside the office module (address /office/minutes/<page>, also /meetings).
 * Pages: dashboard, minutes, resolutions and actions, waiting for me, archive and reports, settings (system admin).
 */
export function MinutesCenter({ openId, onOpened, fromMeeting, onFromMeeting }: { openId?: string | null; onOpened?: () => void; fromMeeting?: string | null; onFromMeeting?: () => void }) {
  const st = useMinutesStore()
  const [sub, setSub] = useRemembered<Sub>('mn', 'dash', (v) => typeof v === 'string' && SUBS.includes(v as Sub), 'sub')
  const [view, setView] = useState<string | null>(null)
  const [edit, setEdit] = useState<Draft | null>(null)
  const [onTalk, setOnTalk] = useState<Draft | null>(null)   // the draft that was opened to go on with its talk
  // a final minutes opens as its fixed PDF; office, chair and secretary can still reach its resolutions from there
  const [pdf, setPdf] = useState<string | null>(null)
  const pdfOf = pdf ? st.minutes.find((m) => m.id === pdf) : undefined
  const isFinal = (id: string) => st.minutes.find((m) => m.id === id)?.status === 'final'
  const canManage = (m: Minutes) => st.office || m.chair_id === st.me || m.secretary_id === st.me || m.created_by === st.me
  const loaded = st.loaded, load = st.load
  useEffect(() => { if (!loaded) void load() }, [loaded, load])
  useEffect(() => {
    if (!openId || !st.loaded) return
    setEdit(null)
    if (useMinutesStore.getState().minutes.find((m) => m.id === openId)?.status === 'final') setPdf(openId); else setView(openId)
    onOpened?.()
  }, [openId, st.loaded, onOpened])
  // «صورت‌جلسه» on an office meeting: its minutes if they exist, otherwise a draft prepared from the meeting
  useEffect(() => {
    if (!fromMeeting || !st.loaded) return
    onFromMeeting?.()
    const had = st.minutes.find((m) => m.office_meeting_id === fromMeeting && !m.deleted_at && m.status !== 'cancelled')
    if (had) { setEdit(null); if (had.status === 'final') setPdf(had.id); else setView(had.id); return }
    const ofc = useOfficeStore.getState()
    const mt = ofc.meetings.find((x) => x.id === fromMeeting) ?? ofc.mine.find((x) => x.id === fromMeeting)
    if (!mt) return
    setView(null)
    setEdit(draftFromMeeting(mt, ofc.invites, st.directory, st.projects, st.me, blankPerson))
  }, [fromMeeting, st.loaded, st.minutes, st.directory, st.projects, st.me, onFromMeeting])

  const pendingForMe = useMemo(() => {
    const me = st.me
    return st.minutes.filter((m) => !m.deleted_at && (
      (m.status === 'chair_review' && m.chair_id === me)
      || (m.status === 'signing' && st.people.some((p) => p.minutes_id === m.id && p.user_id === me && p.sign_state === 'pending'))
      || ((m.status === 'draft' || m.status === 'chair_returned') && (m.secretary_id === me || m.created_by === me))
      || (m.status === 'signing' && (m.secretary_id === me || m.created_by === me) && !st.people.some((p) => p.minutes_id === m.id && p.sign_state === 'pending'))))
  }, [st.minutes, st.people, st.me])

  const nav: { key: Sub; label: string; icon: typeof FileText; badge?: number; hide?: boolean }[] = [
    { key: 'dash', label: 'داشبورد جلسات و مصوبات', icon: LayoutDashboard },
    { key: 'list', label: 'فهرست صورت‌جلسات', icon: FileText },
    { key: 'resolutions', label: 'مصوبات و اقدامات', icon: Gavel },
    { key: 'pending', label: 'در انتظار من', icon: Hourglass, badge: pendingForMe.length },
    { key: 'archive', label: 'آرشیو و گزارش‌ها', icon: Archive },
    { key: 'settings', label: 'تنظیمات و الگو', icon: Settings2, hide: !st.boss },
  ]
  const open = (id: string) => { setEdit(null); if (isFinal(id)) setPdf(id); else setView(id) }
  const startNew = () => { setView(null); setEdit(newDraft(st.me)) }

  if (st.error) return <div className="ofc-empty"><b>اطلاعات صورت‌جلسات خوانده نشد</b><p>{st.error}</p><button type="button" className="ofc-btn" onClick={() => void st.load()}>تلاش دوباره</button></div>
  if (!st.loaded) return <div className="ofc-empty"><Loader2 className="animate-spin" aria-hidden /><b>در حال خواندن صورت‌جلسات…</b></div>
  return (
    <div className="mn">
      <nav className="mn-subnav" aria-label="بخش‌های مرکز جلسات و مصوبات">
        {nav.filter((n) => !n.hide).map(({ key, label, icon: I, badge }) => (
          <button key={key} type="button" className={sub === key && !edit && !view ? 'is-on' : ''} aria-current={sub === key && !edit && !view ? 'page' : undefined} onClick={() => { setEdit(null); setView(null); setSub(key) }}>
            <I size={15} aria-hidden />{label}{badge ? <span className="ofc-count">{fa(badge)}</span> : null}
          </button>
        ))}
        {st.canCreate && <button type="button" className={`mn-new ${edit && !edit.m.code ? 'is-on' : ''}`} onClick={startNew}><FilePlus2 size={15} aria-hidden /> ثبت صورت‌جلسهٔ جدید</button>}
      </nav>
      {edit ? <MinutesEditor key={edit.m.id} initial={edit} startTalk={onTalk === edit} onClose={() => { setEdit(null); void st.load() }} onSaved={(id) => { setEdit(null); setView(id) }} />
        : view ? <MinutesView key={view} id={view} onEdit={(d, talk = false) => { setOnTalk(talk ? d : null); setEdit(d) }} onClose={() => setView(null)} onOpen={open} />
        : sub === 'dash' ? <Dashboard onOpen={open} onNew={startNew} />
        : sub === 'list' ? <MinutesList rows={st.minutes.filter((m) => !m.deleted_at)} onOpen={open} onEdit={setEdit} />
        : sub === 'resolutions' ? <Resolutions onOpen={open} />
        : sub === 'pending' ? <MinutesList rows={pendingForMe} onOpen={open} onEdit={setEdit} empty="کاری از صورت‌جلسات منتظر شما نیست." />
        : sub === 'archive' ? <ArchivePage onOpen={open} />
        : <SettingsPage />}
      {pdfOf && <FinalPdfViewer key={pdfOf.id} m={pdfOf} onClose={() => setPdf(null)} onManage={canManage(pdfOf) ? () => { setPdf(null); setView(pdfOf.id) } : undefined}
        onDeleted={st.boss ? () => { setPdf(null); void st.load() } : undefined} />}
    </div>
  )
}

// ── the list of minutes, with the columns of the brief and its operations
function MinutesList({ rows, onOpen, onEdit, empty }: { rows: Minutes[]; onOpen: (id: string) => void; onEdit: (d: Draft) => void; empty?: string }) {
  const st = useMinutesStore()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState<'date' | 'code'>('date')
  const [page, setPage] = useState(0)
  const [unit, setUnit] = useState('')
  const [proj, setProj] = useState('')
  // the system admin / executive: pick several (test minutes) and delete them at once, with one reason
  const [pick, setPick] = useState<Set<string> | null>(null)
  const [why, setWhy] = useState('')
  const [delBusy, setDelBusy] = useState(false)
  const [delErr, setDelErr] = useState<string | null>(null)
  const togglePick = (id: string) => setPick((p) => { const n = new Set(p ?? []); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const delMany = async () => {
    if (!pick?.size || !why.trim()) return
    setDelBusy(true); setDelErr(null)
    try { await st.rpc<number>('ofc_mn_delete_many', { p_ids: [...pick], p_reason: why.trim() }); setPick(null); setWhy(''); await st.load() }
    catch (e) { setDelErr(e instanceof Error ? e.message : String(e)) } finally { setDelBusy(false) }
  }
  // each minutes is filed under the unit of whoever wrote it (the unit heads the executive named, or the office)
  const [units, setUnits] = useState<Map<string, string>>(new Map())
  useEffect(() => { void supabase.rpc('ofc_unit_list').then(({ data }) => setUnits(new Map(((data ?? []) as { user_id: string; unit: string }[]).map((u) => [u.user_id, u.unit])))) }, [])
  const unitOf = (m: Minutes) => (m.created_by && units.get(m.created_by)) || 'سایر'
  const unitCounts = useMemo(() => {
    const c = new Map<string, number>()
    for (const m of rows) c.set(unitOf(m), (c.get(unitOf(m)) ?? 0) + 1)
    return [...c.entries()].sort((a, b) => (a[0] === 'دفتر مجری طرح' ? -1 : b[0] === 'دفتر مجری طرح' ? 1 : b[1] - a[1]))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, units])
  const projOpts = useMemo(() => [...new Set(st.mProjects.filter((x) => rows.some((m) => m.id === x.minutes_id)).map((x) => x.project_id))]
    .map((id) => ({ id, name: st.projectNames[id]?.name ?? '—' })).sort((a, b) => a.name.localeCompare(b.name, 'fa')), [st.mProjects, st.projectNames, rows])
  const PER = 25
  const name = (id: string | null, fb?: string | null) => (id ? st.directory.find((p) => p.user_id === id)?.name : null) ?? fb ?? '—'
  const projOf = (id: string) => st.mProjects.filter((x) => x.minutes_id === id).map((x) => st.projectNames[x.project_id]?.name).filter(Boolean)
  const list = rows.filter((m) => (!status || m.status === status) && (!unit || unitOf(m) === unit)
    && (!proj || (proj === '-' ? m.scope === 'general' : st.mProjects.some((x) => x.minutes_id === m.id && x.project_id === proj))) && (!q || `${m.code} ${m.title} ${projOf(m.id).join(' ')} ${name(m.chair_id)} ${name(m.secretary_id)}`.includes(q.trim())))
    .sort((a, b) => (sort === 'code' ? b.code.localeCompare(a.code) : b.held_on.localeCompare(a.held_on)))
  const shown = list.slice(page * PER, page * PER + PER)
  const copy = async (id: string) => { const nid = await st.rpc<string>('ofc_mn_copy', { p_minutes: id, p_with_open: false }); await st.load(); onOpen(nid) }
  const paperOf = async (m: Minutes) => {
    const [d, sg] = await Promise.all([st.loadDetail(m.id), supabase.rpc('ofc_mn_signatures', { p_minutes: m.id })])
    const signatures = Object.fromEntries(((sg.data ?? []) as { user_id: string; image: string }[]).map((x) => [x.user_id, x.image]))
    return { m, projects: st.mProjects.filter((x) => x.minutes_id === m.id).map((x) => st.projectNames[x.project_id]).filter(Boolean), people: st.people.filter((p) => p.minutes_id === m.id), topics: d.topics, res: st.res.filter((r) => r.minutes_id === m.id), dir: st.directory, settings: st.settings, logoUrl: null, signatures, parties: await minutesParties(st.mProjects, m.id) }
  }
  const draftOf = async (m: Minutes): Promise<Draft> => {
    const d = await st.loadDetail(m.id)
    return { m: { ...m }, projects: st.mProjects.filter((x) => x.minutes_id === m.id).map((x) => x.project_id), people: st.people.filter((p) => p.minutes_id === m.id), topics: d.topics, res: st.res.filter((r) => r.minutes_id === m.id) }
  }
  if (!rows.length) return <div className="ofc-empty"><EmptyArt icon={FileText} /><b>{empty ?? 'هنوز صورت‌جلسه‌ای ثبت نشده است'}</b><p>صورت‌جلسهٔ هر جلسه را با مصوبات آن ثبت کنید تا مصوبات نیازمند پیگیری، اقدام قابل پیگیری شوند.</p></div>
  return (
    <section className="ofc-stack">
      {unitCounts.length > 1 && (
        <div className="ofc-seg mn-units" role="tablist" aria-label="واحد ثبت‌کننده">
          <button type="button" role="tab" aria-selected={!unit} className={!unit ? 'is-on' : ''} onClick={() => { setUnit(''); setPage(0) }}>همهٔ واحدها <small>{fa(rows.length)}</small></button>
          {unitCounts.map(([u, n]) => <button key={u} type="button" role="tab" aria-selected={unit === u} className={unit === u ? 'is-on' : ''} onClick={() => { setUnit(u); setPage(0) }}>{u} <small>{fa(n)}</small></button>)}
        </div>
      )}
      <div className="ofc-toolbar">
        <div className="ofc-row is-wrap">
          <input className="ofc-input ofc-search" type="search" placeholder="جستجو: شماره، عنوان، پروژه، رئیس یا دبیر…" aria-label="جستجو" value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} />
          <select className="ofc-input" aria-label="وضعیت" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0) }}><option value="">همهٔ وضعیت‌ها</option>{Object.entries(M_STATUS).map(([k, v]) => <option key={k} value={k}>{v.fa}</option>)}</select>
          <select className="ofc-input" aria-label="پروژه" value={proj} onChange={(e) => { setProj(e.target.value); setPage(0) }}><option value="">همهٔ پروژه‌ها</option><option value="-">عمومی / ستادی</option>{projOpts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <select className="ofc-input" aria-label="مرتب‌سازی" value={sort} onChange={(e) => setSort(e.target.value as 'date' | 'code')}><option value="date">جدیدترین تاریخ</option><option value="code">شماره</option></select>
          {st.boss && <button type="button" className={`ofc-btn ${pick ? 'is-on' : 'is-ghost'}`} aria-pressed={!!pick} onClick={() => { setPick((p) => (p ? null : new Set())); setDelErr(null) }}><Trash2 size={15} aria-hidden /> {pick ? 'پایان انتخاب' : 'حذف گروهی'}</button>}
        </div>
      </div>
      {pick && (
        <form className="ofc-card mn-bulk" onSubmit={(e) => { e.preventDefault(); void delMany() }}>
          <span className="mn-bulk-n"><b className="ofc-num">{fa(pick.size)}</b> انتخاب‌شده</span>
          <button type="button" className="ofc-btn is-sm is-ghost" onClick={() => setPick(new Set(shown.map((m) => m.id)))}>انتخاب همهٔ این صفحه</button>
          <input className="ofc-input" aria-label="دلیل حذف" placeholder="دلیل حذف، مثلاً: صورت‌جلسهٔ آزمایشی" value={why} onChange={(e) => setWhy(e.target.value)} />
          <button type="submit" className="ofc-btn is-danger" disabled={delBusy || !pick.size || !why.trim()}>{delBusy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Trash2 size={15} aria-hidden />} حذف {fa(pick.size)} صورت‌جلسه</button>
          <small className="ofc-hint">از همهٔ فهرست‌ها برداشته می‌شوند، سابقه‌شان می‌ماند و سند نهایی‌ها در مرکز اعتبار «باطل‌شده» ثبت می‌شود.</small>
          {delErr && <p className="ofc-err" role="alert">{delErr}</p>}
        </form>
      )}
      <div className="ofc-table-wrap">
        <table className="ofc-table mn-list">
          <thead><tr>{pick && <th aria-label="انتخاب" />}<th>شماره</th><th>عنوان جلسه</th><th className="ofc-hide-sm">پروژه‌ها</th><th className="ofc-hide-sm">واحد</th><th>تاریخ</th><th className="ofc-hide-sm">رئیس / دبیر</th><th className="ofc-hide-sm">نفرات</th><th>مصوبات</th><th className="ofc-hide-sm">اقدام باز</th><th className="ofc-hide-sm">تأییدها</th><th>وضعیت</th><th aria-label="عملیات" /></tr></thead>
          <tbody>{shown.map((m) => {
            const pp = st.people.filter((p) => p.minutes_id === m.id), rr = st.res.filter((r) => r.minutes_id === m.id && r.status !== 'cancelled')
            const asked = pp.filter((p) => p.sign_state !== 'none' && p.sign_state !== 'exempt'), done = asked.filter((p) => p.sign_state === 'approved' || p.sign_state === 'rejected')
            const editable = (m.status === 'draft' || m.status === 'chair_returned') && (st.office || m.secretary_id === st.me || m.created_by === st.me)
            // a final minutes is closed: one line — its number and subject — that opens its fixed PDF
            if (m.status === 'final') return (
              <tr key={m.id} className="mn-row-final" tabIndex={0} onClick={() => onOpen(m.id)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(m.id) }}>
                {pick && <td className="mn-pick-td" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`انتخاب ${m.code}`} checked={pick.has(m.id)} onChange={() => togglePick(m.id)} /></td>}
                <td className="ofc-num">{fa(m.code)}</td>
                <td colSpan={2}><b>صورت‌جلسهٔ شمارهٔ {fa(m.code)} — {m.title}</b><small>{m.scope === 'general' ? 'عمومی / ستادی' : projOf(m.id).join('، ') || ''}</small></td>
                <td className="ofc-hide-sm"><small>{unitOf(m)}</small></td>
                <td className="ofc-num">{formatJalaliFa(m.held_on)}</td>
                <td colSpan={5} className="ofc-hide-sm"><small>امضا و ابلاغ شده{m.finalized_at ? ` · ${formatJalaliFa(m.finalized_at.slice(0, 10))}` : ''}</small></td>
                <td><Chip label={M_STATUS.final.fa} c={M_STATUS.final.c} /></td>
                <td className="mn-row-acts" onClick={(e) => e.stopPropagation()}>
                  <button type="button" className="ofc-x" aria-label="باز کردن PDF" title="نسخهٔ نهایی (PDF)" onClick={() => onOpen(m.id)}><FileLock2 size={15} /></button>
                </td>
              </tr>
            )
            return (
              <tr key={m.id} tabIndex={0} onClick={() => onOpen(m.id)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(m.id) }}>
                {pick && <td className="mn-pick-td" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`انتخاب ${m.code}`} checked={pick.has(m.id)} onChange={() => togglePick(m.id)} /></td>}
                <td className="ofc-num">{fa(m.code)}</td>
                <td><b>{m.title}</b><small>{MTYPE[m.mtype]}{m.version > 1 ? ` · نسخهٔ ${fa(m.version)}` : ''}</small></td>
                <td className="ofc-hide-sm"><small>{m.scope === 'general' ? 'عمومی / ستادی' : projOf(m.id).join('، ') || '—'}</small></td>
                <td className="ofc-hide-sm"><small>{unitOf(m)}</small></td>
                <td className="ofc-num">{formatJalaliFa(m.held_on)}</td>
                <td className="ofc-hide-sm">{name(m.chair_id, m.chair_name)}<small>{name(m.secretary_id, m.secretary_name)}</small></td>
                <td className="ofc-hide-sm ofc-num">{fa(pp.length)}</td>
                <td className="ofc-num">{fa(rr.length)}</td>
                <td className="ofc-hide-sm ofc-num">{fa(rr.filter((r) => r.needs_followup && OPEN_R.has(r.status)).length)}</td>
                <td className="ofc-hide-sm ofc-num">{asked.length ? `${fa(done.length)} از ${fa(asked.length)}` : '—'}</td>
                <td><Chip label={M_STATUS[m.status]?.fa} c={M_STATUS[m.status]?.c} /></td>
                <td className="mn-row-acts" onClick={(e) => e.stopPropagation()}>
                  <button type="button" className="ofc-x" aria-label="مشاهده" title="مشاهده و مصوبات" onClick={() => onOpen(m.id)}><Eye size={15} /></button>
                  {editable && <button type="button" className="ofc-x" aria-label="ویرایش" title="ویرایش" onClick={() => void draftOf(m).then(onEdit)}><FileText size={15} /></button>}
                  <button type="button" className="ofc-x" aria-label="PDF" title="دریافت PDF" onClick={() => void paperOf(m).then(printMinutes)}><Printer size={15} /></button>
                  <button type="button" className="ofc-x" aria-label="Word" title="دریافت Word" onClick={() => void paperOf(m).then(downloadMinutesWord)}><FileText size={15} /></button>
                  {st.canCreate && <button type="button" className="ofc-x" aria-label="کپی جلسه" title="کپی جلسه" onClick={() => void copy(m.id)}><Copy size={15} /></button>}
                </td>
              </tr>
            )
          })}</tbody>
        </table>
      </div>
      {list.length > PER && <div className="ofc-row mn-pager"><button type="button" className="ofc-btn is-sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>قبلی</button><span className="ofc-hint">صفحهٔ {fa(page + 1)} از {fa(Math.ceil(list.length / PER))} · {fa(list.length)} صورت‌جلسه</span><button type="button" className="ofc-btn is-sm" disabled={(page + 1) * PER >= list.length} onClick={() => setPage((p) => p + 1)}>بعدی</button></div>}
    </section>
  )
}

// ── filters shared by the dashboard and the resolutions page
interface Filt { from: string; to: string; projects: string[]; mtype: string; chair: string | null; secretary: string | null; owner: string | null; org: string; rstatus: string }
const EMPTY: Filt = { from: '', to: '', projects: [], mtype: '', chair: null, secretary: null, owner: null, org: '', rstatus: '' }
function useFiltered(f: Filt) {
  const st = useMinutesStore()
  return useMemo(() => {
    const today = todayIso()
    const mOk = (m: Minutes) => !m.deleted_at && m.status !== 'cancelled' && (!f.from || m.held_on >= f.from) && (!f.to || m.held_on <= f.to) && (!f.mtype || m.mtype === f.mtype)
      && (!f.chair || m.chair_id === f.chair) && (!f.secretary || m.secretary_id === f.secretary)
      && (!f.projects.length || st.mProjects.some((x) => x.minutes_id === m.id && f.projects.includes(x.project_id)) || st.res.some((r) => r.minutes_id === m.id && r.project_id && f.projects.includes(r.project_id)))
    const minutes = st.minutes.filter(mOk)
    const ids = new Set(minutes.map((m) => m.id))
    const orgOf = (r: MRes) => r.org_unit || (r.owner_id ? st.directory.find((p) => p.user_id === r.owner_id)?.org : null) || ''
    // each resolution once, even when its minutes touch several projects
    const res = st.res.filter((r) => ids.has(r.minutes_id) && r.status !== 'draft' && r.status !== 'pending_publish'
      && (!f.projects.length || !r.project_id || f.projects.includes(r.project_id))
      && (!f.owner || r.owner_id === f.owner) && (!f.org || orgOf(r).includes(f.org)) && (!f.rstatus || effStatus(r, today) === f.rstatus))
    return { minutes, res, today, orgOf }
  }, [st.minutes, st.res, st.mProjects, st.directory, f])
}
function Filters({ f, setF, extended }: { f: Filt; setF: (f: Filt) => void; extended?: boolean }) {
  const st = useMinutesStore()
  const [open, setOpen] = useState(false)
  const n = Object.entries(f).filter(([, v]) => (Array.isArray(v) ? v.length : v)).length
  return (
    <div className="ofc-card mn-filters">
      <div className="ofc-row is-wrap">
        <button type="button" className="ofc-btn is-sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}><Filter size={14} /> فیلترها{n ? ` (${fa(n)})` : ''}</button>
        <Field label="از تاریخ"><JalaliDateInput value={f.from} onChange={(v) => setF({ ...f, from: v })} /></Field>
        <Field label="تا تاریخ"><JalaliDateInput value={f.to} onChange={(v) => setF({ ...f, to: v })} /></Field>
        {n > 0 && <button type="button" className="ofc-btn is-sm is-ghost" onClick={() => setF(EMPTY)}>پاک کردن فیلترها</button>}
      </div>
      {open && <div className="ofc-form">
        <Field label="پروژه‌ها" wide><ProjectsPick all={Object.values(st.projectNames)} value={f.projects} onChange={(v) => setF({ ...f, projects: v })} /></Field>
        <Field label="نوع جلسه"><select className="ofc-input" value={f.mtype} onChange={(e) => setF({ ...f, mtype: e.target.value })}><option value="">همه</option>{Object.entries(MTYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="رئیس جلسه"><UserPick dir={st.directory} label="رئیس جلسه" value={f.chair} onChange={(v) => setF({ ...f, chair: v })} /></Field>
        <Field label="دبیر جلسه"><UserPick dir={st.directory} label="دبیر جلسه" value={f.secretary} onChange={(v) => setF({ ...f, secretary: v })} /></Field>
        <Field label="مسئول اقدام"><UserPick dir={st.directory} label="مسئول اقدام" value={f.owner} onChange={(v) => setF({ ...f, owner: v })} /></Field>
        <Field label="شرکت پیمانکار / مشاور" hint="بر پایهٔ واحد مسئول یا سازمان مسئول اقدام"><input className="ofc-input" value={f.org} onChange={(e) => setF({ ...f, org: e.target.value })} /></Field>
        {extended !== false && <Field label="وضعیت مصوبه"><select className="ofc-input" value={f.rstatus} onChange={(e) => setF({ ...f, rstatus: e.target.value })}><option value="">همه</option>{Object.entries(R_STATUS).filter(([k]) => !['draft', 'pending_publish'].includes(k)).map(([k, v]) => <option key={k} value={k}>{v.fa}</option>)}</select></Field>}
      </div>}
    </div>
  )
}

// ── dashboard: indicators and charts, all from the records
function Bars({ rows, max }: { rows: { label: string; value: number; c?: string; sub?: string }[]; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="mn-bars">{rows.map((r, i) => (
      <li key={r.label + i} style={{ ['--i' as string]: i }}><span className="mn-bar-l" title={r.label}>{r.label}</span>
        <span className="mn-bar-t"><i style={{ width: `${Math.max(r.value ? 3 : 0, (r.value / top) * 100)}%`, background: r.c ?? 'var(--h)' }} /></span>
        <b className="ofc-num">{fa(r.value)}{r.sub ? <small>{r.sub}</small> : null}</b></li>
    ))}{!rows.length && <li className="ofc-hint">داده‌ای در این بازه نیست.</li>}</ul>
  )
}
function Dashboard({ onOpen, onNew }: { onOpen: (id: string) => void; onNew: () => void }) {
  const st = useMinutesStore()
  const [f, setF] = useState<Filt>(EMPTY)
  const { minutes, res, today, orgOf } = useFiltered(f)
  const thisMonth = jm(today)
  const follow = res.filter((r) => r.needs_followup && r.status !== 'cancelled')
  const doneAt = (r: MRes) => st.actions.find((a) => a.resolution_id === r.id)?.verified_at ?? null
  const approved = follow.filter((r) => r.status === 'approved')
  const k = {
    total: minutes.length, month: minutes.filter((m) => jm(m.held_on) === thisMonth).length, res: res.filter((r) => r.status !== 'cancelled').length,
    open: follow.filter((r) => OPEN_R.has(r.status)).length, done: approved.length, late: follow.filter((r) => effStatus(r, today) === 'overdue').length,
    waiting: follow.filter((r) => r.status === 'done_pending').length, noOwner: res.filter((r) => r.needs_followup && r.status !== 'cancelled' && !r.owner_id).length,
    realized: pct(approved.length, follow.length), onTime: pct(approved.filter((r) => onTime(r.due_date, doneAt(r)) === true).length, approved.filter((r) => onTime(r.due_date, doneAt(r)) !== null).length),
  }
  /** a percentage with nothing under it is «—», not a zero that reads as a result */
  const hasFollow = follow.length > 0, hasTimed = approved.some((r) => onTime(r.due_date, doneAt(r)) !== null)
  // charts
  const months = [...new Set(minutes.map((m) => jm(m.held_on)))].sort().slice(-12)
  const byMonth = months.map((mo) => ({ label: fa(mo), value: minutes.filter((m) => jm(m.held_on) === mo).length }))
  const byStatus = Object.entries(R_STATUS).filter(([s]) => !['draft', 'pending_publish'].includes(s)).map(([s, v]) => ({ label: v.fa, value: res.filter((r) => effStatus(r, today) === s).length, c: v.c })).filter((x) => x.value)
  const projIds = [...new Set([...follow.map((r) => r.project_id).filter(Boolean) as string[]])]
  const byProject = projIds.map((p) => { const rs = follow.filter((r) => r.project_id === p); return { label: st.projectNames[p]?.name ?? '—', value: pct(rs.filter((r) => r.status === 'approved').length, rs.length), sub: ` (${fa(rs.length)})` } }).sort((a, b) => b.value - a.value)
  const owners = [...new Set(follow.map((r) => r.owner_id).filter(Boolean) as string[])].map((o) => {
    const rs = follow.filter((r) => r.owner_id === o)
    return { o, name: st.directory.find((p) => p.user_id === o)?.name ?? '—', n: rs.length, done: rs.filter((r) => r.status === 'approved').length, late: rs.filter((r) => effStatus(r, today) === 'overdue').length, open: rs.filter((r) => OPEN_R.has(r.status)).length }
  }).sort((a, b) => b.late - a.late || b.n - a.n)
  const orgs = [...new Set(follow.map(orgOf).filter(Boolean))].map((o) => { const rs = follow.filter((r) => orgOf(r) === o); return { label: o, value: pct(rs.filter((r) => r.status === 'approved').length, rs.length), sub: ` (${fa(rs.length)} مصوبه، ${fa(rs.filter((r) => effStatus(r, today) === 'overdue').length)} معوق)` } }).sort((a, b) => b.value - a.value).slice(0, 10)
  const dueMonths = [...new Set(follow.filter((r) => r.due_date && r.due_date <= today).map((r) => jm(r.due_date!)))].sort().slice(-12)
  const lateTrend = dueMonths.map((mo) => {
    const rs = follow.filter((r) => r.due_date && jm(r.due_date) === mo && r.due_date <= today)
    const late = rs.filter((r) => effStatus(r, today) === 'overdue' || (r.status === 'approved' && onTime(r.due_date, doneAt(r)) === false)).length
    return { label: fa(mo), value: pct(late, rs.length), sub: `٪ (${fa(late)} از ${fa(rs.length)})`, c: 'var(--ofc-rose)' }
  })
  const byType = Object.entries(MTYPE).map(([t, v]) => ({ label: v, value: minutes.filter((m) => m.mtype === t).length })).filter((x) => x.value)
  const ppl = st.people.filter((p) => minutes.some((m) => m.id === p.minutes_id))
  const present = ppl.filter((p) => p.attendance === 'present' || p.attendance === 'online').length
  const asked = ppl.filter((p) => ['approved', 'rejected', 'no_response', 'pending'].includes(p.sign_state))
  const recent = minutes.slice(0, 6)
  const KPI = ({ label, value, unit, tone, icon: I }: { label: string; value: number | null; unit?: string; tone?: string; icon: typeof FileText }) => (
    <div className={`ofc-kpi is-stat mn-kpi ${tone ? `is-${tone}` : ''}`}><span className="ofc-kpi-ico"><I size={16} aria-hidden /></span><small>{label}</small>
      <b className="ofc-num">{value === null ? <span className="mn-kpi-none" title="هنوز پایه‌ای برای محاسبه نیست">—</span> : <><CountUp value={value} format={fa} />{unit && <em>{unit}</em>}</>}</b></div>
  )
  // nothing recorded yet: one clear start instead of ten zeros and empty charts
  const live = st.minutes.filter((m) => !m.deleted_at && m.status !== 'cancelled')
  if (!live.length) return (
    <section className="ofc-card mn-first">
      <EmptyArt icon={FileText} />
      <div className="mn-first-b">
        <b>هنوز صورت‌جلسه‌ای ثبت نشده است</b>
        <p>اولین صورت‌جلسه را ثبت کنید؛ شاخص‌ها و نمودارهای این صفحه از همان صورت‌جلسه‌ها و مصوبات‌شان ساخته می‌شوند.</p>
        <ol className="mn-first-steps">
          <li><b>پیش‌نویس دبیر</b><small>حاضرین، مذاکرات و مصوبات؛ یا مستقیم از یک جلسهٔ دفتر</small></li>
          <li><b>تأیید رئیس و شرکت‌کنندگان</b><small>با امضای الکترونیکی یا چاپ برای امضای دستی</small></li>
          <li><b>ابلاغ</b><small>هر مصوبهٔ نیازمند پیگیری، اقدامی در مدیریت موانع و اقدامات می‌شود</small></li>
        </ol>
        {st.canCreate && <button type="button" className="ofc-btn is-primary" onClick={onNew}><FilePlus2 size={15} /> ثبت اولین صورت‌جلسه</button>}
      </div>
    </section>
  )
  const charts = [byMonth, byStatus, byProject, byType, lateTrend, orgs].some((r) => r.length) || owners.length > 0
  return (
    <section className="ofc-stack">
      <Filters f={f} setF={setF} />
      {!minutes.length && <div className="ofc-callout is-info"><b>در این بازه صورت‌جلسه‌ای نیست</b><span>بازهٔ تاریخ یا فیلترها را تغییر دهید.</span><button type="button" className="ofc-btn is-sm" onClick={() => setF(EMPTY)}>پاک کردن فیلترها</button></div>}
      <div className="ofc-kpis is-report mn-kpis">
        <KPI label="کل جلسات" value={k.total} icon={FileText} />
        <KPI label="جلسات ماه جاری" value={k.month} icon={LayoutDashboard} />
        <KPI label="کل مصوبات" value={k.res} icon={Gavel} />
        <KPI label="مصوبات باز" value={k.open} icon={ListChecks} />
        <KPI label="مصوبات تکمیل‌شده" value={k.done} icon={Check} tone="good" />
        <KPI label="مصوبات معوق" value={k.late} icon={Hourglass} tone={k.late ? 'bad' : undefined} />
        <KPI label="در انتظار تأیید انجام" value={k.waiting} icon={ClipboardCheck} />
        <KPI label="مصوبات فاقد مسئول" value={k.noOwner} icon={Users} tone={k.noOwner ? 'bad' : undefined} />
        <KPI label="درصد تحقق مصوبات" value={hasFollow ? k.realized : null} unit="٪" icon={BarChart3} />
        <KPI label="درصد انجام به‌موقع" value={hasTimed ? k.onTime : null} unit="٪" icon={Check} />
      </div>
      {!charts && minutes.length > 0 && <p className="ofc-hint">نمودارها پس از ابلاغ اولین مصوبات پر می‌شوند.</p>}
      <div className="mn-charts">
        {byMonth.length > 0 && <section className="ofc-card"><div className="ofc-card-head"><b>روند تعداد جلسات در ماه‌ها</b></div><Bars rows={byMonth} /></section>}
        {byStatus.length > 0 && <section className="ofc-card"><div className="ofc-card-head"><b>مصوبات بر اساس وضعیت</b></div><Bars rows={byStatus} /></section>}
        {byProject.length > 0 && <section className="ofc-card"><div className="ofc-card-head"><b>تحقق مصوبات به تفکیک پروژه (٪)</b></div><Bars rows={byProject} max={100} /></section>}
        {byType.length > 0 && <section className="ofc-card"><div className="ofc-card-head"><b>جلسات به تفکیک نوع</b></div><Bars rows={byType} /></section>}
        {lateTrend.length > 0 && <section className="ofc-card"><div className="ofc-card-head"><b>روند تأخیر مصوبات (٪ دیرکرد بر پایهٔ ماه مهلت)</b></div><Bars rows={lateTrend} max={100} /></section>}
        {orgs.length > 0 && <section className="ofc-card"><div className="ofc-card-head"><b>عملکرد پیمانکاران و مشاوران (٪ تحقق)</b></div><Bars rows={orgs} max={100} /></section>}
        {owners.length > 0 && <section className="ofc-card mn-span2">
          <div className="ofc-card-head"><b>عملکرد مسئولان اقدام</b></div>
          {owners.length ? <div className="ofc-table-wrap"><table className="ofc-table"><thead><tr><th>مسئول</th><th>مصوبات</th><th>باز</th><th>تأییدشده</th><th>معوق</th><th>تحقق</th></tr></thead>
            <tbody>{owners.slice(0, 15).map((o) => <tr key={o.o}><td>{o.name}</td><td className="ofc-num">{fa(o.n)}</td><td className="ofc-num">{fa(o.open)}</td><td className="ofc-num">{fa(o.done)}</td><td className={`ofc-num ${o.late ? 'ofc-bad-t' : ''}`}>{fa(o.late)}</td><td className="ofc-num">{fa(pct(o.done, o.n))}٪</td></tr>)}</tbody></table></div>
            : null}
        </section>}
        {ppl.length > 0 && <section className="ofc-card">
          <div className="ofc-card-head"><b>مشارکت و تأیید شرکت‌کنندگان</b></div>
          <Bars rows={[{ label: 'حضور', value: pct(present, ppl.length), sub: `٪ (${fa(present)} از ${fa(ppl.length)})`, c: 'var(--ofc-green)' },
            { label: 'تأیید الکترونیکی', value: pct(asked.filter((p) => p.sign_state === 'approved').length, asked.length), sub: `٪ (${fa(asked.filter((p) => p.sign_state === 'approved').length)} از ${fa(asked.length)})`, c: 'var(--ofc-sky)' },
            { label: 'مخالفت ثبت‌شده', value: asked.filter((p) => p.sign_state === 'rejected').length, c: 'var(--ofc-rose)' },
            { label: 'بی‌پاسخ تا مهلت', value: asked.filter((p) => p.sign_state === 'no_response').length, c: 'var(--ofc-slate)' }]} max={100} />
        </section>}
        <section className="ofc-card">
          <div className="ofc-card-head"><b>آخرین صورت‌جلسات</b>{st.canCreate && <button type="button" className="ofc-btn is-sm" onClick={onNew}><FilePlus2 size={14} /> صورت‌جلسهٔ جدید</button>}</div>
          {recent.length ? <ul className="mn-recent">{recent.map((m) => <li key={m.id}><button type="button" onClick={() => onOpen(m.id)}><b>{m.title}</b><small>{fa(m.code)} · {formatJalaliFa(m.held_on)}</small><Chip label={M_STATUS[m.status]?.fa} c={M_STATUS[m.status]?.c} /></button></li>)}</ul>
            : <div className="ofc-empty"><EmptyArt icon={FileText} /><b>هنوز صورت‌جلسه‌ای نیست</b></div>}
        </section>
      </div>
    </section>
  )
}

// ── every resolution in one table
function Resolutions({ onOpen }: { onOpen: (id: string) => void }) {
  const st = useMinutesStore()
  const [f, setF] = useState<Filt>(EMPTY)
  const [q, setQ] = useState('')
  const [mine, setMine] = useState(false)
  const { res, today } = useFiltered(f)
  const name = (id: string | null, fb?: string | null) => (id ? st.directory.find((p) => p.user_id === id)?.name : null) ?? fb ?? '—'
  const mOf = (r: MRes) => st.minutes.find((m) => m.id === r.minutes_id)
  const list = res.filter((r) => (!mine || r.owner_id === st.me || r.follow_up_id === st.me || r.approver_id === st.me || r.collaborators.includes(st.me ?? ''))
    && (!q || `${r.code} ${r.title} ${r.body ?? ''} ${name(r.owner_id, r.owner_name)} ${st.actions.find((a) => a.resolution_id === r.id)?.issue_code ?? ''}`.includes(q.trim())))
    .sort((a, b) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9'))
  return (
    <section className="ofc-stack">
      <Filters f={f} setF={setF} />
      <div className="ofc-toolbar"><div className="ofc-row is-wrap">
        <input className="ofc-input ofc-search" type="search" placeholder="جستجو در شماره، عنوان و متن مصوبه، مسئول یا شمارهٔ مسئله…" aria-label="جستجو در مصوبات" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="mn-check"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> فقط مصوبات مربوط به من</label>
      </div></div>
      {!list.length ? <div className="ofc-empty"><EmptyArt icon={Gavel} /><b>مصوبه‌ای با این شرایط نیست</b><p>مصوبات پس از ابلاغ صورت‌جلسه اینجا دیده می‌شوند.</p></div> : (
        <div className="ofc-table-wrap"><table className="ofc-table">
          <thead><tr><th>شماره</th><th>مصوبه</th><th className="ofc-hide-sm">صورت‌جلسه</th><th>مسئول</th><th>مهلت</th><th>وضعیت</th><th className="ofc-hide-sm">اقدام</th></tr></thead>
          <tbody>{list.slice(0, 300).map((r) => {
            const m = mOf(r), es = effStatus(r, today), a = st.actions.find((x) => x.resolution_id === r.id)
            const left = r.due_date ? Math.round((new Date(r.due_date).getTime() - new Date(today).getTime()) / 86400000) : null
            return (
              <tr key={r.id} tabIndex={0} onClick={() => onOpen(r.minutes_id)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(r.minutes_id) }}>
                <td className="ofc-num">{fa(r.code)}</td>
                <td><b>{r.title}</b><small>{r.project_id ? st.projectNames[r.project_id]?.name : ''}{r.needs_followup ? '' : ' · بدون پیگیری'}</small></td>
                <td className="ofc-hide-sm"><small>{m?.title}</small></td>
                <td>{name(r.owner_id, r.owner_name)}{!r.owner_id && r.needs_followup && <small className="ofc-bad-t">بدون مسئول</small>}</td>
                <td className="ofc-num">{r.due_date ? formatJalaliFa(r.due_date) : '—'}{left !== null && OPEN_R.has(r.status) && <small className={left < 0 ? 'ofc-bad-t' : left <= 2 ? 'ofc-warn-t' : ''}>{left < 0 ? `${fa(-left)} روز گذشته` : left === 0 ? 'امروز' : `${fa(left)} روز مانده`}</small>}</td>
                <td><Chip label={R_STATUS[es]?.fa} c={R_STATUS[es]?.c} /></td>
                <td className="ofc-hide-sm"><small>{a ? `${a.issue_code ?? ''} · ${fa(a.progress)}٪` : '—'}</small></td>
              </tr>
            )
          })}</tbody>
        </table></div>
      )}
    </section>
  )
}

// ── archive: published minutes, searched in depth (people, resolution text, action number)
function ArchivePage({ onOpen }: { onOpen: (id: string) => void }) {
  const st = useMinutesStore()
  const [q, setQ] = useState('')
  const [f, setF] = useState<Filt>(EMPTY)
  const [mode, setMode] = useState<'projects' | 'list'>('projects')
  const { minutes } = useFiltered(f)
  const finals = minutes.filter((m) => m.status === 'final')
  const hit = (m: Minutes) => {
    if (!q.trim()) return true
    const s = q.trim()
    const pp = st.people.filter((p) => p.minutes_id === m.id).map((p) => `${p.name} ${p.org ?? ''}`).join(' ')
    const rr = st.res.filter((r) => r.minutes_id === m.id).map((r) => `${r.code} ${r.title} ${r.body ?? ''} ${st.actions.find((a) => a.resolution_id === r.id)?.issue_code ?? ''}`).join(' ')
    const pj = st.mProjects.filter((x) => x.minutes_id === m.id).map((x) => st.projectNames[x.project_id]?.name).join(' ')
    return `${m.code} ${m.title} ${m.agenda ?? ''} ${pp} ${rr} ${pj}`.includes(s)
  }
  const list = finals.filter(hit)
  const exportCsv = () => {
    const rows = [['شماره صورت‌جلسه', 'عنوان جلسه', 'تاریخ', 'شماره مصوبه', 'مصوبه', 'مسئول', 'مهلت', 'وضعیت', 'شماره اقدام / مسئله']]
    const today = todayIso()
    for (const m of list) for (const r of st.res.filter((x) => x.minutes_id === m.id)) {
      rows.push([m.code, m.title, formatJalaliFa(m.held_on), r.code, r.title, st.directory.find((p) => p.user_id === r.owner_id)?.name ?? r.owner_name ?? '', r.due_date ? formatJalaliFa(r.due_date) : '', R_STATUS[effStatus(r, today)]?.fa ?? '', st.actions.find((a) => a.resolution_id === r.id)?.issue_code ?? ''])
    }
    const csv = '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'minutes-resolutions.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000)
  }
  return (
    <section className="ofc-stack">
      <Filters f={f} setF={setF} extended={false} />
      <div className="ofc-toolbar"><div className="ofc-row is-wrap">
        <label className="mn-pick-q mn-search-big"><Search size={16} aria-hidden /><input type="search" placeholder="جستجو در آرشیو: شماره، عنوان، شرکت‌کننده، متن مصوبه، شمارهٔ اقدام…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="جستجو در آرشیو" /></label>
      </div><div className="ofc-row"><button type="button" className="ofc-btn" onClick={exportCsv}><FileText size={15} /> خروجی اکسل مصوبات</button></div></div>
      <div className="ofc-row is-wrap mn-arch-bar">
        <p className="ofc-hint">{fa(list.length)} صورت‌جلسهٔ ابلاغ‌شده</p>
        <div className="ofc-seg" role="tablist" aria-label="نمای آرشیو">
          <button type="button" role="tab" aria-selected={mode === 'projects'} className={mode === 'projects' ? 'is-on' : ''} onClick={() => setMode('projects')}>بر اساس پروژه</button>
          <button type="button" role="tab" aria-selected={mode === 'list'} className={mode === 'list' ? 'is-on' : ''} onClick={() => setMode('list')}>فهرست کامل</button>
        </div>
      </div>
      {mode === 'projects' && list.length
        ? <ArchiveByProject rows={list} onOpen={onOpen} />
        : <MinutesList rows={list} onOpen={onOpen} onEdit={() => undefined} empty="صورت‌جلسهٔ ابلاغ‌شده‌ای با این جستجو نیست." />}
    </section>
  )
}

/** the unit of each person who writes minutes (the unit heads the executive named, or the office) */
function useUnits() {
  const [units, setUnits] = useState<Map<string, string>>(new Map())
  useEffect(() => { void supabase.rpc('ofc_unit_list').then(({ data }) => setUnits(new Map(((data ?? []) as { user_id: string; unit: string }[]).map((u) => [u.user_id, u.unit])))) }, [])
  return units
}
const OFFICE_UNIT = 'دفتر مجری طرح'

/**
 * The archive by project: one band per project (the minutes of several projects sit under each), and inside it a thin
 * rule per unit that wrote them; each minutes is one short line — number, subject, its resolutions, date.
 */
export function ArchiveByProject({ rows, onOpen }: { rows: Minutes[]; onOpen: (id: string) => void }) {
  const st = useMinutesStore()
  const units = useUnits()
  const today = todayIso()
  const groups = useMemo(() => {
    const unitOf = (m: Minutes) => (m.created_by && units.get(m.created_by)) || 'سایر'
    const by = new Map<string, Minutes[]>()
    for (const m of rows) {
      const pids = m.scope === 'general' ? [] : [...new Set(st.mProjects.filter((x) => x.minutes_id === m.id).map((x) => x.project_id))]
      for (const k of pids.length ? pids : [m.scope === 'general' ? '-' : '?']) by.set(k, [...(by.get(k) ?? []), m])
    }
    return [...by.entries()].map(([k, ms]) => {
      const name = k === '-' ? 'عمومی / ستادی' : k === '?' ? 'بدون پروژه' : st.projectNames[k]?.name ?? '—'
      const resOf = (m: Minutes) => st.res.filter((r) => r.minutes_id === m.id && r.status !== 'cancelled' && (k.length < 2 || !r.project_id || r.project_id === k))
      const all = ms.flatMap(resOf)
      const byUnit = new Map<string, Minutes[]>()
      for (const m of [...ms].sort((a, b) => b.held_on.localeCompare(a.held_on))) byUnit.set(unitOf(m), [...(byUnit.get(unitOf(m)) ?? []), m])
      return {
        k, name, n: ms.length, resOf, last: ms.reduce((a, m) => (m.held_on > a ? m.held_on : a), ''),
        res: all.length, open: all.filter((r) => r.needs_followup && OPEN_R.has(r.status)).length, late: all.filter((r) => effStatus(r, today) === 'overdue').length,
        units: [...byUnit.entries()].sort((a, b) => (a[0] === OFFICE_UNIT ? -1 : b[0] === OFFICE_UNIT ? 1 : b[1].length - a[1].length)),
      }
    }).sort((a, b) => (a.k.length < 2 ? 1 : 0) - (b.k.length < 2 ? 1 : 0) || b.last.localeCompare(a.last))
  }, [rows, st.mProjects, st.projectNames, st.res, units, today])
  return (
    <div className="mn-arch">
      {groups.map((g, i) => (
        <details key={g.k} className="mn-arch-p" open={i === 0 || groups.length <= 3}>
          <summary>
            <b>{g.name}</b>
            <span className="mn-arch-stats">
              <span>{fa(g.n)} صورت‌جلسه</span><span>{fa(g.res)} مصوبه</span>
              {g.open > 0 && <span className="is-open">{fa(g.open)} باز</span>}
              {g.late > 0 && <span className="is-late">{fa(g.late)} معوق</span>}
            </span>
          </summary>
          {g.units.map(([u, ms]) => (
            <section key={u} className="mn-arch-u" aria-label={`${g.name} — ${u}`}>
              <h4><span>{u}</span><small>{fa(ms.length)}</small></h4>
              <ul>{ms.map((m) => {
                const rr = g.resOf(m), open = rr.filter((r) => r.needs_followup && OPEN_R.has(r.status)).length, late = rr.filter((r) => effStatus(r, today) === 'overdue').length
                return (
                  <li key={m.id}>
                    <button type="button" onClick={() => onOpen(m.id)} title={`صورت‌جلسهٔ شمارهٔ ${m.code} — ${m.title}`}>
                      <span className="mn-arch-code ofc-num">{fa(m.code)}</span>
                      <span className="mn-arch-t">{m.title}</span>
                      <span className="mn-arch-r">{rr.length ? <>{fa(rr.length)} مصوبه{open ? <em className="is-open">{fa(open)} باز</em> : null}{late ? <em className="is-late">{fa(late)} معوق</em> : null}</> : 'بدون مصوبه'}</span>
                      <time className="ofc-num">{formatJalaliFa(m.held_on)}</time>
                    </button>
                  </li>
                )
              })}</ul>
            </section>
          ))}
        </details>
      ))}
    </div>
  )
}

// ── settings (system admin): numbering, finalisation policy, reminders, the paper's header
function SettingsPage() {
  const st = useMinutesStore()
  const s = st.settings
  const [f, setF] = useState({ number_pattern: s?.number_pattern ?? '', finalize_policy: s?.finalize_policy ?? 'all_responded', sign_days: s?.sign_days ?? 3, reminder_days: (s?.reminder_days ?? [3, 1, 0]).join('، '), org_title: s?.org_title ?? '', voice_on: s?.voice_on !== false, voice_keep_days: s?.voice_keep_days ?? 0 })
  const [paper, setPaper] = useState<PaperText>({ ...DEFAULT_PAPER, ...(s?.paper ?? {}) })
  const [ok, setOk] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const sample = (f.number_pattern || 'ص‌ج-{year}-{seq}').replace('{year}', '1405').replace('{seq}', '007')
  const save = async () => {
    setBusy(true); setErr(null); setOk(null)
    try {
      const days = f.reminder_days.split(/[,،\s]+/).map((x) => Number(x.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))))).filter((x) => Number.isInteger(x) && x >= 0 && x <= 30)
      await st.saveSettings({ number_pattern: f.number_pattern.trim() || 'ص‌ج-{year}-{seq}', finalize_policy: f.finalize_policy, sign_days: Math.max(1, Math.min(30, Number(f.sign_days) || 3)), reminder_days: [...new Set(days)].sort((a, b) => b - a), org_title: f.org_title.trim() || 'دفتر مجری طرح', voice_on: f.voice_on, voice_keep_days: Math.max(0, Math.min(3650, Math.round(Number(f.voice_keep_days)) || 0)), paper: Object.fromEntries(Object.entries(paper).map(([k, v]) => [k, v.trim()])) as unknown as PaperText })
      setOk('تنظیمات ذخیره شد')
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const upLogo = async (file: File) => {
    setBusy(true); setErr(null)
    try {
      const path = `settings/logo-${Date.now()}.${file.name.split('.').pop()}`
      const { error } = await supabase.storage.from('office-minutes').upload(path, file, { contentType: file.type })
      if (error) throw new Error(error.message)
      await st.saveSettings({ logo_path: path }); setOk('لوگو ذخیره شد')
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  if (!st.boss) return <div className="ofc-empty"><b>این بخش ویژهٔ مدیر سامانه و مجری طرح است</b></div>
  return (
    <section className="ofc-card">
      <div className="ofc-card-head"><b><Settings2 size={15} aria-hidden /> تنظیمات و الگوی صورت‌جلسه</b></div>
      <Note ok={ok} err={err} />
      <div className="ofc-form">
        <Field label="الگوی شماره‌گذاری" hint={`{year} = سال شمسی، {seq} = شمارهٔ ترتیبی همان سال · نمونه: ${sample} · شمارهٔ هر صورت‌جلسه پس از ثبت ثابت می‌ماند`}><input className="ofc-input" dir="ltr" value={f.number_pattern} onChange={(e) => setF({ ...f, number_pattern: e.target.value })} /></Field>
        <Field label="عنوان سازمان در سربرگ"><input className="ofc-input" value={f.org_title} onChange={(e) => setF({ ...f, org_title: e.target.value })} /></Field>
        <Field label="سیاست نهایی‌شدن" wide><select className="ofc-input" value={f.finalize_policy} onChange={(e) => setF({ ...f, finalize_policy: e.target.value })}>{Object.entries(POLICY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="مهلت تأیید شرکت‌کنندگان (روز)"><input className="ofc-input" type="number" min={1} max={30} value={f.sign_days} onChange={(e) => setF({ ...f, sign_days: Number(e.target.value) })} /></Field>
        <Field label="یادآوری اقدام‌ها (روز پیش از مهلت)" hint="مثلاً ۳، ۱، ۰ — روز سررسید ۰ است؛ پس از تأخیر هر روز یک یادآوری"><input className="ofc-input" value={f.reminder_days} onChange={(e) => setF({ ...f, reminder_days: e.target.value })} /></Field>
        <Toggle label="ضبط صدای جلسه" hint="دستیار جلسه: ضبط، تشخیص گوینده‌ها، تبدیل به متن و پیشنهاد مصوبات" checked={f.voice_on} onChange={(v) => setF({ ...f, voice_on: v })} />
        <Field label="نگهداری فایل صوتی پس از ابلاغ (روز)" hint="صفر: بدون حذف خودکار. پس از این مهلت فقط فایل صوتی حذف می‌شود؛ متن مذاکرات و سوابق مصوبات می‌ماند"><input className="ofc-input" type="number" min={0} max={3650} value={f.voice_keep_days} onChange={(e) => setF({ ...f, voice_keep_days: Number(e.target.value) })} /></Field>
        <Field label="نام شرکت (سربرگ)"><input className="ofc-input" value={paper.company_fa} onChange={(e) => setPaper({ ...paper, company_fa: e.target.value })} /></Field>
        <Field label="نام طرح (سربرگ)"><input className="ofc-input" value={paper.project_fa} onChange={(e) => setPaper({ ...paper, project_fa: e.target.value })} /></Field>
        <Field label="نام شرکت به انگلیسی"><input className="ofc-input" dir="ltr" value={paper.company_en} onChange={(e) => setPaper({ ...paper, company_en: e.target.value })} /></Field>
        <Field label="نام طرح به انگلیسی"><input className="ofc-input" dir="ltr" value={paper.project_en} onChange={(e) => setPaper({ ...paper, project_en: e.target.value })} /></Field>
        <Field label="سطر انگلیسی پانویس"><input className="ofc-input" dir="ltr" value={paper.office_en} onChange={(e) => setPaper({ ...paper, office_en: e.target.value })} /></Field>
        <Field label="نشانی و تلفن (پانویس)" wide><input className="ofc-input" value={paper.address} placeholder="مثلاً نشانی، تلفن و پایگاه اینترنتی" onChange={(e) => setPaper({ ...paper, address: e.target.value })} /></Field>
        <Field label="لوگوی سربرگ (اختیاری)" hint="خالی: لوگوی شرکت مهندسی و توسعه گاز ایران"><input className="ofc-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const x = e.target.files?.[0]; if (x) void upLogo(x) }} /></Field>
      </div>
      <div className="ofc-row"><button type="button" className="ofc-btn is-primary" disabled={busy} onClick={() => void save()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} ذخیرهٔ تنظیمات</button></div>
      <p className="ofc-hint">ابلاغ با وجود تأییدنشده‌ها فقط با مجری طرح یا مدیر سامانه و با ثبت دلیل ممکن است.</p>
    </section>
  )
}
