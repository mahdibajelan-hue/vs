import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from 'recharts'
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CalendarDays, Calculator, Clock3, Coins, Gauge, HelpCircle, LayoutDashboard, Loader2, PieChart as PieIcon, Wallet } from 'lucide-react'
import { ModuleHeaderActions } from '../../components/common/ModuleHeaderActions'
import { useProjectContextStore } from '../../store/useProjectContextStore'
import { useModuleStore, type ModuleKey } from '../../store/useModuleStore'
import { useMasterDataStore } from '../masterdata/store/useMasterDataStore'
import { formatJalali } from '../../lib/jalali'
import { loadProjectMetrics } from './projectMetricsLoader'
import { fetchCenterHealth } from './centerHealth'
import type { ProjectMetrics, Slice } from './projectMetricsCore'
import type { ProjectSnapshot } from './projectMetricsLoader'
import { HealthGuideButton, HEALTH_STATUS_FA, healthColor } from './HealthGuide'
import { HEALTH_DIMENSION_LABEL_FA } from '../lifecycle/types'
import { useDesktop } from '../../components/Auth/launchpad/home/useDesktop'
import { ClimbDashboard, type Detail } from './climb/ClimbDashboard'
import './projectDashboard.css'

const fa = (v: number, d = 0) => v.toLocaleString('fa-IR', { minimumFractionDigits: d, maximumFractionDigits: d })
const pct = (v: number | null | undefined, d = 1) => (v == null || !Number.isFinite(v) ? '—' : `${fa(v, d)}٪`)
const idx = (v: number | null) => (v == null || !Number.isFinite(v) ? '—' : fa(v, 2))
/** rial → billion rial, the unit every money figure on the page uses */
const bn = (v: number | null) => (v == null || !Number.isFinite(v) ? '—' : fa(v / 1e9, Math.abs(v) >= 1e12 ? 0 : 1))
const jMonth = (iso: string) => formatJalali(iso).slice(0, 7)

const C = { planned: '#3b82f6', earned: '#22c55e', cost: '#a855f7', spi: '#14b8a6', cpi: '#f59e0b', tcpi: '#f43f5e' }
const PIE = ['#3b82f6', '#22c55e', '#f59e0b', '#a855f7', '#06b6d4', '#f43f5e', '#84cc16', '#64748b']
const RISK_COLOR: Record<string, string> = { critical: '#ef4444', high: '#f97316', medium: '#f59e0b', low: '#22c55e' }

/**
 * داشبورد پروژه — the project's headline picture in one page. Every number comes from projectMetrics (the lifecycle engine
 * over the master plan, the EPC modules for the execution phase, the finance module for money), the same computations
 * the radar, Stage-Gate and each module show.
 */
export function ProjectDashboardApp({ onExitToHub }: { onExitToHub: () => void; onBackToRadar?: () => void }) {
  const projectId = useProjectContextStore((s) => s.projectId)
  const project = useMasterDataStore((s) => s.projects.find((p) => p.id === projectId) ?? null)
  const [m, setM] = useState<ProjectSnapshot | null | undefined>(undefined)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (!useMasterDataStore.getState().loaded) void useMasterDataStore.getState().fetchAll()
  }, [])
  useEffect(() => {
    if (!projectId) return
    let alive = true
    setM(undefined); setErr(null)
    // health is the Health Centre's index (as on the radar and in the Health Centre itself) — one number everywhere;
    // the lifecycle engine's own health stays only as the fallback for a project the Health Centre has not scored yet
    Promise.all([loadProjectMetrics(projectId), fetchCenterHealth(projectId).catch(() => null)])
      .then(([x, hc]) => { if (alive) setM(x && hc ? { ...x, health: hc } : x) })
      .catch((e) => { if (alive) { setErr(String(e?.message ?? e)); setM(null) } })
    return () => { alive = false }
  }, [projectId])

  const desktop = useDesktop()
  if (desktop) return <ClimbDashboard m={projectId ? m : null} projectName={project?.officialName ?? '—'} onExitToHub={onExitToHub} detail={(k) => m && <Details m={m} k={k} />}
    message={!projectId ? 'ابتدا از رادار پروژه یک پروژه را انتخاب کنید.' : m === null ? (err ? `داده‌ها خوانده نشد: ${err}` : 'چرخهٔ عمر این پروژه خوانده نشد.') : null} />
  return (
    <div className="pdb" dir="rtl">
      <header className="pdb-top">
        <div className="pdb-brand">
          <span className="pdb-brand-ico"><LayoutDashboard size={18} /></span>
          <span>
            <b>داشبورد پروژه</b>
            <small>{project?.officialName ?? '—'}</small>
          </span>
        </div>
        <div className="pdb-top-end">
          {m && <span className="pdb-date"><CalendarDays size={14} aria-hidden /> تاریخ داده: <b>{formatJalali(m.asOf)}</b></span>}
          <ModuleHeaderActions onExitToHub={onExitToHub} hideModuleHome />
        </div>
      </header>
      {!projectId ? <Empty text="ابتدا از رادار پروژه یک پروژه را انتخاب کنید." />
        : m === undefined ? <Skeleton />
        : m === null ? <Empty text={err ? `خطا در خواندن داده‌ها: ${err}` : 'چرخهٔ عمر این پروژه خوانده نشد.'} />
        : <Body m={m} />}
    </div>
  )
}

/** the page's own panels, opened one by one from the desktop's climb */
function Details({ m, k }: { m: ProjectSnapshot; k: Detail }) {
  if (k === 'all') return <Body m={m} />
  if (k === 'phases') return <Phases m={m} />
  if (k === 'gap') return <EpcBreakdown m={m} />
  if (k === 'weeks') return <><Weekly m={m} /><Panel title="علل اصلی تأخیر" sub="ساعات توقف ثبت‌شده در گزارش‌های روزانه" icon={<Clock3 size={15} />}><Reasons data={m.delays} /></Panel></>
  return <><MoneyCards m={m} /><IndexMeterRow m={m} /><Panel title="تفکیک هزینهٔ واقعی" sub="کارکرد تأییدشده به تفکیک نوع قرارداد" icon={<Coins size={15} />}><Donut data={m.costBreakdown} unit="bn" empty="هنوز کارکردی تأیید نشده است." /></Panel></>
}
function IndexMeterRow({ m }: { m: ProjectSnapshot }) {
  const e = m.evm
  return <Panel title="کارایی هزینه" sub="CPI: ارزش کار به هزینه · TCPI: کارایی لازم برای ماندن در بودجه" icon={<Gauge size={15} />}>
    <IndexMeter v={e.cpi} better="high" note={e.cpi == null ? 'هزینهٔ واقعی ثبت نشده' : `CPI: هر ریال هزینه ${idx(e.cpi)} ریال ارزش کسب کرده`} />
    <IndexMeter v={e.tcpi} better="low" note={e.tcpi == null ? 'TCPI: بودجه مصرف شده یا ثبت نشده' : e.tcpi <= 1 ? 'TCPI: با کارایی فعلی در بودجه تمام می‌شود' : `TCPI: کارایی باید ${idx(e.tcpi)} شود${e.tcpi > 1.5 ? '؛ عملاً دست‌نیافتنی' : ''}`} />
  </Panel>
}

function Body({ m }: { m: ProjectSnapshot }) {
  const e = m.evm
  const noPlan = !m.phases.some((p) => p.start && p.finish)
  return (
    <main className="pdb-main">
      {noPlan && (
        <div className="pdb-note"><AlertTriangle size={15} aria-hidden /> برای این پروژه هنوز مستر پلن (بازه‌های فازها) در «برنامه‌ریزی ← مستر پلن چرخه عمر» تعریف نشده؛ درصد برنامه‌ای تا تعریف آن برابر واقعی فرض می‌شود.</div>
      )}
      <section className="pdb-overview" aria-label="نمای کلی پروژه">
        <article className="pdb-ov pdb-ov-health" style={{ '--hc': healthColor(m.health) } as CSSProperties}>
          <span className="pdb-ov-label">سلامت پروژه <HealthGuideButton health={m.health} /></span>
          {m.health ? (
            <>
              <b className="pdb-ov-value">{fa(m.health.score)}<small>/۱۰۰</small></b>
              <span className="pdb-ov-sub"><i className="pdb-dot" />{HEALTH_STATUS_FA[m.health.status]}{m.health.drivenBy ? ` · عامل: ${HEALTH_DIMENSION_LABEL_FA[m.health.drivenBy]}` : ''}</span>
            </>
          ) : <b className="pdb-ov-value">—</b>}
        </article>
        <article className="pdb-ov">
          <span className="pdb-ov-label">پیشرفت کل چرخهٔ عمر</span>
          <b className="pdb-ov-value">{pct(m.lifecycle.actual)}</b>
          <span className="pdb-ov-sub">برنامه {pct(m.lifecycle.planned)} · {m.lifecycle.actual - m.lifecycle.planned >= 0 ? 'جلوتر' : 'عقب‌تر'} {pct(Math.abs(m.lifecycle.actual - m.lifecycle.planned))} — همان عدد رادار و Stage-Gate</span>
        </article>
        <article className="pdb-ov">
          <span className="pdb-ov-label">فاز جاری</span>
          <b className="pdb-ov-value pdb-ov-text">{m.current ? <><span className="pdb-code" dir="ltr">{m.current.code}</span> {m.current.title}</> : 'پایان چرخه'}</b>
          <span className="pdb-ov-sub">{m.current ? `واقعی ${pct(m.current.actual)} · برنامه ${pct(m.current.planned)}` : ''}</span>
        </article>
        <article className="pdb-ov">
          <span className="pdb-ov-label">مبنای ارزش کسب‌شده</span>
          <b className="pdb-ov-value pdb-ov-text">پیمان EPC</b>
          <span className="pdb-ov-sub">{e.bacSource === 'epc_contracts' ? 'BAC = ارزش جاری قرارداد(های) EPC در ماژول مالی' : e.bacSource === 'module_values' ? 'قرارداد EPC ثبت نشده؛ BAC = ارزش مهندسی + کالا + اجرا در ماژول‌ها' : 'قرارداد EPC و ارزش ماژول‌ها ثبت نشده'}</span>
        </article>
      </section>

      <section className="pdb-kpis" aria-label="شاخص‌های پیشرفت و عملکرد پیمان EPC">
        <Kpi label="برنامه‌ای EPC" en="Planned %" value={pct(m.planned, 2)} color={C.planned} help="پیشرفت برنامه‌ای پیمان EPC: برنامهٔ ماژول‌های مهندسی، کالا و اجرا با وزن ارزش هر بخش" visual={<Ring v={m.planned} color={C.planned} />} />
        <Kpi label="کسب‌شدهٔ EPC" en="Earned %" value={pct(m.earned, 2)} color={C.earned} help="پیشرفت واقعی پیمان EPC (همان پیشرفت فاز اجرای پروژه در چرخهٔ عمر)" visual={<Ring v={m.earned} color={C.earned} />} />
        <Kpi label="هزینهٔ واقعی EPC" en="Actual cost %" value={pct(m.costPct, 2)} color={C.cost} help="کارکرد تأییدشدهٔ قرارداد(های) EPC تا امروز ÷ BAC" visual={<Ring v={m.costPct ?? 0} color={C.cost} />} />
        <Kpi label="شاخص عملکرد زمانی" en="SPI" value={idx(e.spi)} color={C.spi} tone={tone(e.spi)} help="پیشرفت واقعی ÷ پیشرفت برنامه‌ای" visual={null}
          foot={<IndexMeter v={e.spi} better="high" note={e.spi == null ? 'برنامه‌ای هنوز صفر است' : e.spi >= 1 ? `${fa((e.spi - 1) * 100, 0)}٪ جلوتر از برنامه` : `${fa((1 - e.spi) * 100, 0)}٪ عقب‌تر از برنامه`} />} />
        <Kpi label="شاخص عملکرد هزینه" en="CPI" value={idx(e.cpi)} color={C.cpi} tone={tone(e.cpi)} help="ارزش کسب‌شده (BAC × پیشرفت EPC) ÷ هزینهٔ واقعی (کارکرد تأییدشدهٔ پیمان EPC)" visual={null}
          foot={<IndexMeter v={e.cpi} better="high" note={e.cpi == null ? 'هزینهٔ واقعی ثبت نشده' : `هر ریال هزینه ${idx(e.cpi)} ریال ارزش کسب کرده`} />} />
        <Kpi label="شاخص لازم برای تکمیل" en="TCPI" value={idx(e.tcpi)} color={C.tcpi} tone={e.tcpi == null ? undefined : e.tcpi <= 1 ? 'good' : e.tcpi <= 1.1 ? 'warn' : 'bad'} help="(BAC − EV) ÷ (BAC − AC): کارایی هزینه‌ای لازم برای ماندن در بودجه" visual={null}
          foot={<IndexMeter v={e.tcpi} better="low" note={e.tcpi == null ? 'بودجه مصرف شده یا ثبت نشده' : e.tcpi <= 1 ? 'با کارایی فعلی در بودجه تمام می‌شود' : e.tcpi > 1.5 ? `کارایی باید ${idx(e.tcpi)} برابر شود؛ عملاً دست‌نیافتنی` : `کارایی باید ${idx(e.tcpi)} برابر شود`} />} />
      </section>

      <section className="pdb-row pdb-row-2">
        <Panel title="منحنی S پیمان EPC" sub="برنامه‌ای، کسب‌شده و هزینهٔ واقعی (٪ تجمعی)" icon={<Gauge size={15} />}>
          <SCurve m={m} />
        </Panel>
        <Panel title="پیشرفت هفتگی EPC" sub="ده هفتهٔ اخیر — برنامه‌ای در برابر کسب‌شده" icon={<Clock3 size={15} />}>
          <Weekly m={m} />
        </Panel>
      </section>

      <MoneyCards m={m} />

      <section className="pdb-row pdb-row-4">
        <Panel title="تفکیک هزینهٔ واقعی" sub="کارکرد تأییدشده به تفکیک نوع قرارداد" icon={<Coins size={15} />}>
          <Donut data={m.costBreakdown} unit="bn" empty="هنوز کارکردی تأیید نشده است." />
        </Panel>
        <Panel title="تفکیک کار EPC" sub="وزن هر بخش = ارزش ریالی آن در ماژول خودش" icon={<PieIcon size={15} />}>
          <EpcBreakdown m={m} />
        </Panel>
        <Panel title="وضعیت ریسک‌ها" sub="ریسک‌های فعال به تفکیک سطح" icon={<AlertTriangle size={15} />}>
          <Donut data={m.risks} colors={m.risks.map((r) => RISK_COLOR[r.key] ?? '#64748b')} empty="ریسک فعالی ثبت نشده است." />
        </Panel>
        <Panel title="علل اصلی تأخیر" sub="ساعات توقف ثبت‌شده در گزارش‌های روزانه" icon={<Clock3 size={15} />}>
          <Reasons data={m.delays} />
        </Panel>
      </section>

      <Panel title="فازهای چرخهٔ عمر" sub="فازهای غیر EPC با مستر پلن کنترل می‌شوند؛ فاز EPC برنامه و پیشرفتش را از ماژول‌ها می‌گیرد" icon={<CalendarDays size={15} />}>
        <Phases m={m} />
      </Panel>

      <details className="pdb-how">
        <summary><HelpCircle size={14} aria-hidden /> نحوهٔ محاسبه</summary>
        <ul>
          <li>پیشرفت کل چرخهٔ عمر = میانگین وزنی فازها (وزن هر فاز در مستر پلن). فازهای غیر EPC با مستر پلن کنترل می‌شوند؛ فاز اجرای پروژه (EPC) پیشرفت و برنامه‌اش را از ماژول‌ها می‌گیرد. همین عدد در رادار، کارت پروژه، Stage-Gate و ماژول مالی نمایش داده می‌شود.</li>
          <li>پیشرفت EPC: مهندسی از مدارک (تهیه و تأیید، وزن مدرک)، کالا از مراحل تأمین (ارزش‌محور)، اجرا از کارکرد تأییدشدهٔ گزارش‌های روزانهٔ خط و پیشرفت ایستگاه‌ها (با سهمی که در ماژول ایستگاه‌ها تعیین می‌شود). وزن هر بخش = ارزش ریالی آن در ماژول خودش (قیمت مدارک، ارزش اقلام بسته‌ها، مقدار × فی فعالیت‌ها).</li>
          <li>ارزش کسب‌شده فقط روی پیمان EPC: BAC = ارزش جاری قرارداد(های) EPC، EV = BAC × پیشرفت واقعی EPC، PV = BAC × پیشرفت برنامه‌ای EPC، AC = کارکرد تأییدشدهٔ قرارداد EPC تا امروز. SPI = EV÷PV، CPI = EV÷AC، TCPI = (BAC−EV)÷(BAC−AC)، EAC = BAC÷CPI، ETC = EAC−AC، VAC = BAC−EAC، CV = EV−AC، SV = EV−PV. مبالغ به میلیارد ریال.</li>
          <li>منحنی S و پیشرفت هفتگی از تاریخ‌های ثبت‌شده در ماژول‌ها (برنامه و تأیید هر مدرک، مرحلهٔ کالا و گزارش روزانه) بازسازی می‌شوند.</li>
          <li>سلامت پروژه: راهنمای (?) کنار کارت سلامت را ببینید.</li>
        </ul>
      </details>
    </main>
  )
}

function MoneyCards({ m }: { m: ProjectMetrics }) {
  const e = m.evm
  return (
      <section className="pdb-money" aria-label="ارزش کسب‌شدهٔ پیمان EPC (میلیارد ریال)">
        <Money label="بودجهٔ تکمیل" en="BAC" value={bn(e.bac)} icon={<Wallet size={18} />} sub={e.bacSource === 'epc_contracts' ? 'ارزش جاری قرارداد EPC' : e.bacSource === 'module_values' ? 'ارزش ماژول‌های EPC' : 'ثبت نشده'} />
        <Money label="برآورد هزینهٔ تمام‌شده" en="EAC" value={bn(e.eac)} icon={<Calculator size={18} />} sub="BAC ÷ CPI" />
        <Money label="انحراف هزینه" en="CV" value={bn(e.cv)} signed={e.cv} sub="EV − AC" />
        <Money label="انحراف زمان" en="SV" value={bn(e.sv)} signed={e.sv} sub="EV − PV" />
        <Money label="هزینهٔ باقی‌مانده" en="ETC" value={bn(e.etc)} icon={<Clock3 size={18} />} sub="EAC − AC" />
        <Money label="انحراف در پایان" en="VAC" value={bn(e.vac)} signed={e.vac} sub="BAC − EAC" />
      </section>
  )
}

type Tone = 'good' | 'warn' | 'bad'
const tone = (v: number | null): Tone | undefined => (v == null ? undefined : v >= 1 ? 'good' : v >= 0.9 ? 'warn' : 'bad')

function Kpi({ label, en, value, color, visual, help, tone: t, foot }: { label: string; en: string; value: string; color: string; visual: ReactNode; help: string; tone?: Tone; foot?: ReactNode }) {
  return (
    <article className={`pdb-kpi ${t ? `is-${t}` : ''}${visual ? ' has-vis' : ''}`} style={{ '--ac': color } as CSSProperties} title={help}>
      <div className="pdb-kpi-text">
        <span className="pdb-kpi-en" dir="ltr">{en}</span>
        <span className="pdb-kpi-label">{label}</span>
        <b className="pdb-kpi-value">{value}</b>
        {foot}
      </div>
      {visual && <div className="pdb-kpi-vis" aria-hidden>{visual}</div>}
    </article>
  )
}

/** where an index stands against 1.0: three zones (good / watch / bad) on a 0.5 – 1.5 scale and a marker at the value */
function IndexMeter({ v, better, note }: { v: number | null; better: 'high' | 'low'; note: string }) {
  const lo = 0.5, hi = 1.5, x = (n: number) => ((Math.max(lo, Math.min(hi, n)) - lo) / (hi - lo)) * 100
  const zones = better === 'high'
    ? [{ a: lo, b: 0.9, c: '#ef4444' }, { a: 0.9, b: 1, c: '#f59e0b' }, { a: 1, b: hi, c: '#22c55e' }]
    : [{ a: lo, b: 1, c: '#22c55e' }, { a: 1, b: 1.1, c: '#f59e0b' }, { a: 1.1, b: hi, c: '#ef4444' }]
  const out = v != null && (v < lo || v > hi)
  return (
    <div className="pdb-meter">
      <div className="pdb-meter-bar" dir="ltr">
        {zones.map((z) => <span key={z.a} style={{ left: `${x(z.a)}%`, width: `${x(z.b) - x(z.a)}%`, background: z.c }} />)}
        <i className="pdb-meter-one" style={{ left: `${x(1)}%` }} />
        {v != null && <b className={`pdb-meter-mark${out ? ' is-out' : ''}`} style={{ left: `${x(v)}%` }} />}
      </div>
      <div className="pdb-meter-scale" dir="ltr"><span>{fa(lo, 1)}</span><span>{fa(1)}</span><span>{v != null && v > hi ? `${fa(hi, 1)}+` : fa(hi, 1)}</span></div>
      <small className="pdb-meter-note">{note}</small>
    </div>
  )
}

function Ring({ v, color }: { v: number; color: string }) {
  const r = 22, c = 2 * Math.PI * r, f = Math.max(0, Math.min(100, v)) / 100
  return (
    <svg viewBox="0 0 56 56" className="pdb-ring">
      <circle cx="28" cy="28" r={r} className="pdb-ring-track" />
      <circle cx="28" cy="28" r={r} stroke={color} strokeDasharray={`${c * f} ${c}`} transform="rotate(-90 28 28)" className="pdb-ring-fill" />
    </svg>
  )
}

function Money({ label, en, value, sub, icon, signed }: { label: string; en: string; value: string; sub: string; icon?: ReactNode; signed?: number | null }) {
  const neg = signed != null && signed < 0, pos = signed != null && signed > 0
  return (
    <article className={`pdb-money-card ${neg ? 'is-bad' : pos ? 'is-good' : ''}`} title={sub}>
      <span className="pdb-money-en" dir="ltr">{en}</span>
      <span className="pdb-money-label">{label}</span>
      <b className="pdb-money-value">{value}<small> میلیارد ریال</small></b>
      <span className="pdb-money-ico" aria-hidden>{signed != null ? (neg ? <ArrowDownRight size={20} /> : <ArrowUpRight size={20} />) : icon}</span>
    </article>
  )
}

function Panel({ title, sub, icon, children }: { title: string; sub?: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section className="pdb-panel">
      <header className="pdb-panel-head">
        <span className="pdb-panel-ico" aria-hidden>{icon}</span>
        <span><b>{title}</b>{sub && <small>{sub}</small>}</span>
      </header>
      {children}
    </section>
  )
}

const tip = { contentStyle: { background: 'var(--bg-panel-solid)', border: '1px solid var(--border-soft)', borderRadius: 10, fontSize: 12, direction: 'rtl' as const }, labelStyle: { color: 'var(--text-primary)', fontWeight: 800 } }

function SCurve({ m }: { m: ProjectMetrics }) {
  const data = m.curve.map((c) => ({ ...c, label: jMonth(c.date) }))
  const todayLabel = jMonth(m.asOf)
  if (data.length < 2) return <p className="pdb-empty-sm">برای رسم منحنی، بازه‌های مستر پلن یا برنامهٔ ماژول‌ها لازم است.</p>
  return (
    <div className="pdb-chart" dir="ltr">
      <ResponsiveContainer width="100%" height={260}>
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
          <defs>
            <linearGradient id="pdb-earned" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.earned} stopOpacity={0.28} /><stop offset="100%" stopColor={C.earned} stopOpacity={0} /></linearGradient>
          </defs>
          <CartesianGrid stroke="var(--border-soft)" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} interval="preserveStartEnd" minTickGap={24} />
          <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} tickFormatter={(v) => `${v}%`} />
          <Tooltip {...tip} formatter={(v, n) => [pct(Number(v)), n === 'planned' ? 'برنامه‌ای' : n === 'earned' ? 'کسب‌شده' : 'هزینهٔ واقعی']} labelFormatter={(l) => `${l}${l === todayLabel ? ' (امروز)' : ''}`} />
          <Line type="monotone" dataKey="planned" stroke={C.planned} strokeWidth={2.2} dot={false} />
          <Area type="monotone" dataKey="earned" stroke={C.earned} strokeWidth={2.4} fill="url(#pdb-earned)" dot={false} connectNulls={false} />
          <Line type="monotone" dataKey="cost" stroke={C.cost} strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls={false} />
        </ComposedChart>
      </ResponsiveContainer>
      <Legend items={[['برنامه‌ای', C.planned], ['کسب‌شده', C.earned], ['هزینهٔ واقعی', C.cost]]} />
    </div>
  )
}

function Weekly({ m }: { m: ProjectMetrics }) {
  const data = m.weekly.map((w) => ({ ...w, label: formatJalali(w.from).slice(5) }))
  return (
    <div className="pdb-chart" dir="ltr">
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }} barGap={2}>
          <CartesianGrid stroke="var(--border-soft)" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} />
          <YAxis tick={{ fontSize: 10, fill: 'var(--text-muted)' }} tickFormatter={(v) => `${Number(v).toFixed(1)}%`} />
          <Tooltip {...tip} formatter={(v, n) => [pct(Number(v), 2), n === 'planned' ? 'برنامه‌ای' : 'کسب‌شده']} labelFormatter={(l) => `هفتهٔ ${l}`} />
          <Bar dataKey="planned" fill={C.planned} radius={[4, 4, 0, 0]} />
          <Bar dataKey="earned" fill={C.earned} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
      <Legend items={[['برنامه‌ای', C.planned], ['کسب‌شده', C.earned]]} />
    </div>
  )
}

function Legend({ items }: { items: [string, string][] }) {
  return <div className="pdb-legend" dir="rtl">{items.map(([l, c]) => <span key={l}><i style={{ background: c }} />{l}</span>)}</div>
}

function Donut({ data, colors, unit, empty }: { data: Slice[]; colors?: string[]; unit?: 'bn'; empty: string }) {
  const total = data.reduce((s, x) => s + x.value, 0)
  if (!total) return <p className="pdb-empty-sm">{empty}</p>
  const col = (i: number) => colors?.[i] ?? PIE[i % PIE.length]
  return (
    <div className="pdb-donut">
      <div className="pdb-donut-chart" dir="ltr">
        <ResponsiveContainer width="100%" height={150}>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="label" innerRadius="56%" outerRadius="92%" paddingAngle={1.5} stroke="none">
              {data.map((d, i) => <Cell key={d.key} fill={col(i)} />)}
            </Pie>
            <Tooltip {...tip} formatter={(v, n) => [unit === 'bn' ? `${bn(Number(v))} میلیارد ریال` : fa(Number(v)), String(n)]} />
          </PieChart>
        </ResponsiveContainer>
        <span className="pdb-donut-total">{unit === 'bn' ? bn(total) : fa(total)}<small>{unit === 'bn' ? 'میلیارد' : 'مورد'}</small></span>
      </div>
      <ul className="pdb-donut-legend">
        {data.map((d, i) => (
          <li key={d.key}><i style={{ background: col(i) }} /><span>{d.label}</span><b>{fa((d.value / total) * 100)}٪</b></li>
        ))}
      </ul>
    </div>
  )
}

function EpcBreakdown({ m }: { m: ProjectMetrics }) {
  const rows = ([['engineering', 'مهندسی', m.epc.eng, m.epc.weights.e], ['material', 'تدارکات', m.epc.proc, m.epc.weights.p], ['execution', 'اجرا', m.epc.cons, m.epc.weights.c]] as const)
  const tw = rows.reduce((s, [, , d, w]) => s + (d ? w : 0), 0) || 1
  if (!rows.some(([, , d]) => d)) return <p className="pdb-empty-sm">ماژول‌های مهندسی، کالا و اجرا هنوز داده‌ای برای این پروژه ندارند.</p>
  const open = (k: ModuleKey) => useModuleStore.getState().enterModule(k, 'project')
  return (
    <div className="pdb-epc">
      {rows.map(([key, label, d, w]) => (
        <button type="button" key={key} className="pdb-epc-row" onClick={() => open(key)} disabled={!d} title={d ? `رفتن به ماژول ${label}` : 'بدون داده در ماژول'}>
          <span className="pdb-epc-head"><b>{label}</b><small>وزن {d ? fa((w / tw) * 100, (w / tw) * 100 < 10 ? 1 : 0) : '—'}٪</small><em>{d ? pct(d.actual) : '—'}</em></span>
          <span className="pdb-bar">
            {d?.planned != null && <span className="pdb-bar-plan" style={{ width: `${Math.min(100, d.planned)}%` }} />}
            {d && <span className="pdb-bar-act" style={{ width: `${Math.min(100, d.actual)}%` }} />}
          </span>
          <small className="pdb-epc-plan">{d ? `برنامه ${pct(d.planned)}` : 'بدون داده'}</small>
          {key === 'execution' && m.epc.consParts && <small className="pdb-epc-plan" style={{ display: 'block' }}>{m.epc.consParts.line ? `ترکیب این عدد: اجرای خط لوله ${pct(m.epc.consParts.line.actual)} با وزن ${fa(100 - m.epc.consParts.stationShare)}٪ و ایستگاه‌ها ${pct(m.epc.consParts.stations.actual)} با وزن ${fa(m.epc.consParts.stationShare)}٪` : `این عدد فقط از پیشرفت ایستگاه‌ها (${pct(m.epc.consParts.stations.actual)}) است`}</small>}
        </button>
      ))}
      {m.epc.overall && <p className="pdb-epc-total">پیشرفت وزنی EPC: <b>{pct(m.epc.overall.actual)}</b> · برنامه {pct(m.epc.overall.planned)}</p>}
      <p className="pdb-epc-src">{m.epc.weightSource === 'value' ? `وزن‌ها از ارزش ماژول‌ها: مهندسی ${bn(m.epc.values?.e ?? 0)}، کالا ${bn(m.epc.values?.p ?? 0)}، اجرا ${bn(m.epc.values?.c ?? 0)} میلیارد ریال` : m.epc.weightSource === 'report' ? 'ارزش ریالی همهٔ بخش‌ها در ماژول‌ها ثبت نشده؛ وزن‌ها از فرم «اطلاعات پایه پروژه»' : 'ارزش ریالی بخش‌ها ثبت نشده؛ وزن مساوی'}</p>
    </div>
  )
}

function Reasons({ data }: { data: Slice[] }) {
  const total = data.reduce((s, x) => s + x.value, 0)
  if (!total) return <p className="pdb-empty-sm">توقفی در گزارش‌های روزانه ثبت نشده است.</p>
  return (
    <ol className="pdb-reasons">
      {data.slice(0, 6).map((d, i) => (
        <li key={d.key}>
          <span className="pdb-reason-n">{fa(i + 1)}</span>
          <span className="pdb-reason-l">{d.label}</span>
          <span className="pdb-bar is-thin"><span className="pdb-bar-act" style={{ width: `${(d.value / data[0].value) * 100}%`, background: PIE[i % PIE.length] }} /></span>
          <b>{fa((d.value / total) * 100)}٪</b>
        </li>
      ))}
      <li className="pdb-reason-foot">جمع {fa(total)} ساعت توقف</li>
    </ol>
  )
}

const PHASE_STATE: Record<'done' | 'current' | 'upcoming', { label: string; color: string }> = { done: { label: 'گیت عبور کرده', color: '#22c55e' }, current: { label: 'فاز جاری', color: '#3b82f6' }, upcoming: { label: 'پیش رو', color: '#94a3b8' } }
function Phases({ m }: { m: ProjectMetrics }) {
  const open = (k: ModuleKey) => useModuleStore.getState().enterModule(k, 'project')
  // the weighted mean of every phase, not the EPC contract's own progress
  const totDev = m.lifecycle.actual - m.lifecycle.planned
  return (
    <div className="pdb-ph">
      <p className="pdb-ph-legend"><span><i className="pdb-ph-key is-act" /> پیشرفت واقعی</span><span><i className="pdb-ph-key is-plan" /> برنامه‌ای امروز</span><span>نوار از راست به چپ پر می‌شود</span></p>
      <ol className="pdb-ph-list">
        {m.phases.map((p, i) => {
          const dev = p.actual - p.planned
          const st = PHASE_STATE[p.state]
          const devTone = dev < -0.5 ? 'is-bad' : dev > 0.5 ? 'is-good' : ''
          const showDev = p.state !== 'done' || Math.abs(dev) >= 0.5
          return (
            <li key={p.code} className={`pdb-ph-item is-${p.state}`} style={{ '--ph': st.color, animationDelay: `${i * 40}ms` } as CSSProperties}>
              <span className="pdb-ph-node" aria-hidden>{p.state === 'done' ? '✓' : <span dir="ltr">{p.code}</span>}</span>
              <div className="pdb-ph-card">
                <div className="pdb-ph-title">
                  <b>{p.title}</b>
                  <span className="pdb-ph-meta">
                    <span className="pdb-ph-state">{st.label}</span>
                    <span>وزن {fa(p.weight, 1)}٪</span>
                    {p.start && p.finish && <span className="pdb-nowrap">{formatJalali(p.start)} ← {formatJalali(p.finish)}</span>}
                  </span>
                </div>
                <div className="pdb-ph-track" title={`برنامه‌ای ${pct(p.planned)} · واقعی ${pct(p.actual)}`} role="img" aria-label={`${p.title}: واقعی ${pct(p.actual)}، برنامه‌ای ${pct(p.planned)}`}>
                  <span className={`pdb-ph-fill ${devTone}`} style={{ width: `${Math.min(100, Math.max(0, p.actual))}%` }} />
                  {p.planned > 0 && <i className="pdb-ph-plan" style={{ right: `${Math.min(100, p.planned)}%` }} />}
                </div>
                <div className="pdb-ph-nums">
                  <b>{pct(p.actual)}</b>
                  <span className="pdb-ph-sub">برنامه {pct(p.planned)}{showDev && <span className={`pdb-ph-dev ${devTone}`}>{dev > 0 ? '+' : ''}{pct(dev)}</span>}</span>
                </div>
                <button type="button" className="pdb-src pdb-ph-src" onClick={() => open(p.engine === 'epc' ? 'execution' : 'scheduling')} title="منبع محاسبهٔ پیشرفت این فاز">
                  {p.engine === 'epc' ? 'ماژول‌های EPC' : p.engine === 'basic_design' ? 'مستر پلن (طراحی پایه)' : 'مستر پلن'}
                </button>
              </div>
            </li>
          )
        })}
      </ol>
      <div className="pdb-ph-total">
        <span>کل پروژه (میانگین وزنی)</span>
        <span>برنامه‌ای <b>{pct(m.lifecycle.planned)}</b></span>
        <span>واقعی <b>{pct(m.lifecycle.actual)}</b></span>
        <span className={`pdb-ph-dev ${totDev < -0.5 ? 'is-bad' : 'is-good'}`}>{totDev > 0 ? '+' : ''}{pct(totDev)}</span>
      </div>
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return <main className="pdb-main"><div className="pdb-empty"><LayoutDashboard size={26} aria-hidden /><p>{text}</p></div></main>
}

function Skeleton() {
  return (
    <main className="pdb-main" aria-busy="true">
      <p className="pdb-loading"><Loader2 size={16} className="animate-spin" aria-hidden /> در حال محاسبه از چرخهٔ عمر، ماژول‌های EPC و مالی…</p>
      <section className="pdb-kpis">{Array.from({ length: 6 }, (_, i) => <div key={i} className="pdb-kpi pdb-skel" />)}</section>
      <section className="pdb-row pdb-row-2"><div className="pdb-panel pdb-skel is-tall" /><div className="pdb-panel pdb-skel is-tall" /></section>
    </main>
  )
}
