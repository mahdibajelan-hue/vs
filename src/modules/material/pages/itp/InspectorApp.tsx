import { useMemo, useState } from 'react'
import { ArrowRight, CalendarDays, ChevronLeft, FileCheck2, LogOut, MapPin, Phone, RefreshCw, ShieldCheck, UserRound } from 'lucide-react'
import '../../../issues/issues.css'
import '../../../finance/finance-dashboard.css'
import '../../material-control.css'
import '../../itp.css'
import { Chip, fmtD } from '../../../finance/components/fn'
import { JalaliDateInput } from '../../../../components/common/JalaliDateInput'
import { ThemeSwitch } from '../../../../components/common/ThemeSwitch'
import { StorageErrorBanner } from '../../../../components/Layout/StorageErrorBanner'
import { todayTehran } from '../../../../lib/today'
import { useAuthStore } from '../../../../store/useAuthStore'
import { useProfileModal } from '../../../../store/useProfileModal'
import { act, openEng, useDesk, type DeskGoods, type DeskVisit } from '../../lib/itp/api'
import { CHAPTERS, RELEASE_FA, REMARK_FA, RESULT_FA, VISIT_FA, type FileRef, type ResultRow } from '../../lib/itp/model'
import { Area, Field, FileLinks, Files, RuleTag, Sheet, fa } from '../../components/itp/bits'
import { PlanEditor } from '../../components/itp/PlanEditor'
import { ResultRows, resultsReady } from '../../components/itp/VisitsTab'

/** The whole program of a third-party inspector: the visits given to this person and the goods they belong to. No menu of modules, no other record. */
export function InspectorApp({ onLeave }: { onLeave?: () => void }) {
  const { data, loading, error, reload } = useDesk()
  const signOut = useAuthStore((s) => s.signOut), showProfile = useProfileModal((s) => s.show), today = todayTehran()
  const [openId, setOpenId] = useState<string | null>(null), [old, setOld] = useState(false)
  const goods = useMemo(() => new Map(data.goods.map((g) => [g.id, g])), [data])
  const todo = data.visits.filter((v) => v.status === 'assigned'), done = data.visits.filter((v) => v.status !== 'assigned'), ready = data.goods.filter((g) => g.can_release && !g.gaps.length && g.released < g.qty)
  const cur = openId ? goods.get(openId) : undefined
  return (
    <div className="im-root fn-root mt-root qi-root" dir="rtl">
      <header className="qi-head">
        <span className="qi-logo" aria-hidden><ShieldCheck size={20} /></span>
        <div><h1>بازرسی کالا</h1><p>{data.me ? `${data.me.name} · ${data.me.agency}${data.me.until ? ` · اعتبار تا ${fmtD(data.me.until)}` : ''}` : 'سامانهٔ فرین'}</p></div>
        <nav>{onLeave && <button className="im-btn im-btn-sm" onClick={onLeave}><ArrowRight size={14} /> <span>سامانه</span></button>}<ThemeSwitch /><button className="im-btn im-btn-sm" onClick={() => void reload()} aria-label="به‌روزرسانی"><RefreshCw size={14} /></button><button className="im-btn im-btn-sm" onClick={() => showProfile()} aria-label="پروفایل من"><UserRound size={14} /></button>{!onLeave && <button className="im-btn im-btn-sm" onClick={() => void signOut()}><LogOut size={14} /> <span>خروج</span></button>}</nav>
      </header>
      <StorageErrorBanner />
      <main className="qi-main">
        {error && <p className="mt-warn-line" role="alert">{error}</p>}
        {loading && !data.me ? <div className="im-skeleton" style={{ height: 160 }} /> : !data.me ? <div className="im-card im-empty">حساب بازرسی شما فعال نیست یا اعتبار آن تمام شده است. برای تمدید با مشاور پروژه هماهنگ کنید.</div>
          : cur ? <Goods key={cur.id} g={cur} visits={data.visits.filter((v) => v.dossier === cur.id)} today={today} onBack={() => setOpenId(null)} reload={() => void reload()} />
            : <>
              <section><h2>کارهای من <i>{fa(todo.length)}</i></h2>
                {!todo.length && <div className="im-card im-empty">کار بازی ندارید. با تخصیص هر بازرسی، کالا و مدارک آن همین‌جا نمایش داده می‌شود.</div>}
                <ul className="qi-list">{todo.map((v) => { const g = goods.get(v.dossier); if (!g) return null; const late = !!v.on && v.on < today; return (
                  <li key={v.id}><button type="button" onClick={() => setOpenId(g.id)} className={late || v.returned ? 'late' : ''}><span className="d"><CalendarDays size={14} /> {v.mode === 'docs' ? 'بررسی مدارک' : fmtD(v.on)}{late && ' · گذشته'}</span><b dir="auto">{g.title}</b><small>{[g.project, g.manufacturer, g.serial && `سریال ${g.serial}`].filter(Boolean).join(' · ')}</small><span className="pts">{v.points.map((id) => g.itp?.points.find((p) => p.id === id)).map((p) => p && <span key={p.id}><RuleTag rule={p.rule} /> <bdi dir="ltr">{p.no}</bdi> <span dir="auto">{p.title}</span></span>)}</span>{v.returned && <em>گزارش برگشت خورده: {v.returned}</em>}{v.place && v.mode === 'visit' && <span className="d"><MapPin size={13} /> <span dir="auto">{v.place}</span></span>}<ChevronLeft className="go" size={18} aria-hidden /></button></li>
                ) })}</ul></section>
              {ready.length > 0 && <section><h2>آمادهٔ Release Note <i>{fa(ready.length)}</i></h2><ul className="qi-list">{ready.map((g) => <li key={g.id}><button type="button" onClick={() => setOpenId(g.id)} className="ok"><span className="d"><FileCheck2 size={14} /> همهٔ ایستگاه‌ها گذشته است</span><b dir="auto">{g.title}</b><small>{[g.project, g.manufacturer, g.serial].filter(Boolean).join(' · ')}</small><ChevronLeft className="go" size={18} aria-hidden /></button></li>)}</ul></section>}
              {done.length > 0 && <section><h2><button type="button" className="mt-linkbtn" aria-expanded={old} onClick={() => setOld(!old)}>{old ? 'بستن' : 'نمایش'} گزارش‌های من ({fa(done.length)})</button></h2>{old && <ul className="qi-list small">{done.map((v) => { const g = goods.get(v.dossier); return g && <li key={v.id}><button type="button" onClick={() => setOpenId(g.id)}><b dir="auto">{g.title}</b><small><bdi dir="ltr">{v.no}</bdi> · گزارش <bdi dir="ltr">{v.report_no}</bdi> · {fmtD(v.visited_on)}</small><Chip tone={VISIT_FA[v.status].tone}>{VISIT_FA[v.status].label}</Chip></button></li> })}</ul>}</section>}
            </>}
      </main>
    </div>
  )
}

function Goods({ g, visits, today, onBack, reload }: { g: DeskGoods; visits: DeskVisit[]; today: string; onBack: () => void; reload: () => void }) {
  const [report, setReport] = useState<DeskVisit | null>(null), [release, setRelease] = useState(false), [plan, setPlan] = useState(false)
  const left = g.qty - g.released
  return (
    <>
      <button className="im-btn im-btn-sm" onClick={onBack}><ArrowRight size={14} /> کارهای من</button>
      <section className="qi-card"><h2 dir="auto">{g.title}</h2><dl className="qd-kv">{([['پروژه', g.project], ['سازنده', g.manufacturer], ['محل ساخت', g.place], ['سریال یا Tag', g.serial], ['شمارهٔ ذوب', g.heat_no], ['مقدار', `${fa(g.qty)} ${g.unit}`]] as [string, string | null][]).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd dir="auto">{v}</dd></div>)}</dl></section>
      {visits.map((v) => (
        <section key={v.id} className="qi-card"><h3><bdi dir="ltr">{v.no}</bdi> <Chip tone={VISIT_FA[v.status].tone}>{v.status === 'assigned' ? (v.returned ? 'گزارش را اصلاح کنید' : 'منتظر گزارش شما') : VISIT_FA[v.status].label}</Chip></h3>
          {v.returned && v.status === 'assigned' && <p className="mt-warn-line">علت برگشت گزارش: {v.returned}</p>}
          <ul className="qd-results">{v.points.map((id) => { const p = g.itp?.points.find((x) => x.id === id), r = v.results.find((x) => x.point === id); return p && <li key={id}><RuleTag rule={p.rule} /><b dir="ltr">{p.no}</b><span dir="auto">{p.title}</span>{r && <Chip tone={RESULT_FA[r.result].tone}>{RESULT_FA[r.result].label}</Chip>}{p.criteria && <p dir="auto">معیار پذیرش: {p.criteria}</p>}{p.reference && <p dir="auto">مرجع: {p.reference}</p>}</li> })}</ul>
          <p className="im-helper">{v.mode === 'visit' && <><CalendarDays size={13} /> {fmtD(v.on)} {v.wanted_time} · <MapPin size={13} /> <span dir="auto">{v.place}</span></>}{v.contact && <> · <Phone size={13} /> <span dir="auto">{v.contact}</span></>}</p>
          {v.call_note && <p dir="auto">توضیح مشاور: {v.call_note}</p>}{v.note && <p dir="auto">آمادگی سازنده: {v.note}</p>}<FileLinks files={v.files} empty="پیمانکار پیوستی نفرستاده است." />
          {v.report_note && <div className="qd-part"><h4>گزارش من <bdi dir="ltr">{v.report_no}</bdi></h4><p dir="auto">{v.report_note}</p><FileLinks files={v.report_files} /></div>}
          {(v.status === 'assigned' || v.status === 'reported') && <footer><button className={`im-btn${v.status === 'assigned' ? ' im-btn-primary' : ' im-btn-sm'}`} onClick={() => setReport(v)}>{v.status === 'assigned' ? 'ثبت نتیجه و گزارش' : 'اصلاح گزارش'}</button></footer>}
        </section>
      ))}
      {(g.docs.length > 0 || g.itp) && <section className="qi-card"><h3>ITP و مدارک فنی مصوب</h3><button type="button" className="im-btn im-btn-sm" onClick={() => setPlan(true)}>جدول ITP ویرایش {fa(g.itp?.rev ?? 0)}</button><FileLinks files={g.itp?.files ?? []} />
        <ul className="qi-docs">{g.docs.map((x) => <li key={x.chapter + x.title}><span><b dir="auto">{x.title}</b><small>{CHAPTERS[x.chapter]}</small></span>{x.files.length ? <FileLinks files={x.files} /> : x.link && <button type="button" className="mt-linkbtn" onClick={() => void openEng(x.link!)}><bdi dir="ltr">{x.link.no} Rev.{x.link.rev}</bdi></button>}</li>)}</ul></section>}
      {g.remarks.length > 0 && <section className="qi-card"><h3>مغایرت‌ها و کامنت‌های ایستگاه‌های من</h3><ul className="qi-docs">{g.remarks.map((r, i) => <li key={i}><span><b>{r.code ? <bdi dir="ltr">{r.code}</bdi> : 'کامنت'} <Chip tone={REMARK_FA[r.status].tone}>{REMARK_FA[r.status].label}</Chip></b><span dir="auto">{r.text}</span>{r.answer && <small dir="auto">پاسخ پیمانکار: {r.answer}</small>}</span><FileLinks files={[...r.files, ...r.answer_files]} /></li>)}</ul></section>}
      <section className="qi-card"><h3>Release Note</h3>
        {g.releases.map((r) => <p key={r.no}><b dir="ltr">{r.no}</b> · {fa(r.qty)} {g.unit} <Chip tone={RELEASE_FA[r.status].tone}>{RELEASE_FA[r.status].label}</Chip>{r.status === 'returned' && <span> {r.decide_note}</span>}</p>)}
        {left <= 0 ? <p className="im-helper">همهٔ مقدار این کالا ترخیص شده یا نزد مشاور است.</p> : g.gaps.length ? <><p className="im-helper">هنوز آماده نیست:</p><ul className="qd-notes">{g.gaps.slice(0, 8).map((x, i) => <li key={i} dir="auto">{x.label}</li>)}{g.gaps.length > 8 && <li>و {fa(g.gaps.length - 8)} مورد دیگر</li>}</ul></> : g.can_release && <button className="im-btn im-btn-primary" onClick={() => setRelease(true)}><FileCheck2 size={15} /> صدور Release Note</button>}
      </section>
      {report && <ReportSheet g={g} v={report} today={today} onClose={() => { setReport(null); reload() }} />}
      {release && <ReleaseSheet g={g} left={left} onClose={() => { setRelease(false); reload() }} />}
      {plan && g.itp && <Sheet wide title={`ITP ویرایش ${fa(g.itp.rev)}`} subtitle={g.itp.doc_no} onClose={() => setPlan(false)}><PlanEditor points={g.itp.points} /></Sheet>}
    </>
  )
}

function ReportSheet({ g, v, today, onClose }: { g: DeskGoods; v: DeskVisit; today: string; onClose: () => void }) {
  const points = v.points.flatMap((id) => g.itp?.points.find((p) => p.id === id) ?? [])
  const [rows, setRows] = useState<ResultRow[]>(v.results), [on, setOn] = useState(v.visited_on ?? (v.on && v.on <= today ? v.on : today)), [no, setNo] = useState(v.report_no), [note, setNote] = useState(v.report_note), [advice, setAdvice] = useState(v.advice), [files, setFiles] = useState<FileRef[]>(v.report_files)
  const left = points.filter((p) => !resultsReady([p], rows)).length, docs = v.mode === 'docs'
  return (
    <Sheet title="نتیجه و گزارش بازرسی" subtitle={<bdi dir="ltr">{v.no}</bdi>} submitLabel="ارسال به مشاور" disabled={left > 0 || !no.trim() || !note.trim() || !files.length || (!docs && !on)} onClose={onClose} onSubmit={() => act('mtl_insp_report', { p_id: v.id, p: { visited_on: docs ? null : on, report_no: no, note, advice, files, results: rows } }, 'ثبت گزارش')}>
      <ResultRows points={points} value={rows} onChange={setRows} choices={['accepted', 'comments', 'rejected', 'reinspect', 'not_done']} />
      <div className="fn-form-grid">{!docs && <Field label="تاریخ بازرسی" required><JalaliDateInput value={on} onChange={setOn} /></Field>}<Field label="شمارهٔ گزارش" required><input dir="ltr" value={no} onChange={(e) => setNo(e.target.value)} /></Field></div>
      <Field label="خلاصهٔ نتیجه" required><Area label="خلاصهٔ نتیجه" value={note} onChange={setNote} /></Field><Field label="توصیه‌ها"><Area label="توصیه‌ها" rows={2} value={advice} onChange={setAdvice} /></Field>
      <Field label="گزارش تفصیلی، عکس و مدارک" required><Files projectId={g.project_id} files={files} onChange={setFiles} camera /></Field>
      {left > 0 && <p className="im-helper">{fa(left)} ایستگاه هنوز نتیجه یا شرح ندارد.</p>}
    </Sheet>
  )
}
function ReleaseSheet({ g, left, onClose }: { g: DeskGoods; left: number; onClose: () => void }) {
  const [qty, setQty] = useState(String(left)), [no, setNo] = useState(''), [note, setNote] = useState(''), [files, setFiles] = useState<FileRef[]>([])
  const n = Number(qty.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))) || 0
  return (
    <Sheet signed title="صدور Release Note" subtitle={<span dir="auto">{g.title}</span>} submitLabel="امضا و صدور" disabled={!(n > 0) || n > left} onClose={onClose} onSubmit={() => act('mtl_release_issue', { p_dossier: g.id, p: { qty: n, no, note, files } }, 'صدور Release Note')}>
      <p className="im-helper">همهٔ ایستگاه‌ها، کامنت‌ها و NCRها بسته شده است. گواهی پس از تأیید مشاور معتبر می‌شود.</p>
      <div className="fn-form-grid"><Field label={`مقدار (${g.unit})`} required error={n > left ? `بیشتر از ${fa(left)} باقی‌مانده است` : undefined}><input inputMode="decimal" dir="ltr" value={qty} onChange={(e) => setQty(e.target.value)} /></Field><Field label="شمارهٔ گواهی" hint="خالی بماند، سامانه شماره می‌دهد"><input dir="ltr" value={no} onChange={(e) => setNo(e.target.value)} /></Field></div>
      <Field label="توضیح"><Area label="توضیح" value={note} onChange={setNote} /></Field><Field label="فایل گواهی"><Files projectId={g.project_id} files={files} onChange={setFiles} camera /></Field>
    </Sheet>
  )
}
