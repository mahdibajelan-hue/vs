import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, PanelRightOpen, Radar, RefreshCw, X } from 'lucide-react'
import type { ModuleKey } from '../../../../store/useModuleStore'
import { formatJalaliFa } from '../../../../lib/jalali'
import { todayTehran } from '../../../../lib/today'
import { HEALTH_VERDICT_FA, HealthGuideButton } from '../../../../modules/projectMetrics/HealthGuide'
import { HEALTH_DIMENSION_LABEL_FA } from '../../../../modules/lifecycle/types'
import { ModuleHeaderActions } from '../../../common/ModuleHeaderActions'
import { ReliefTitle } from '../../../common/ReliefTitle'
import { useAppTheme } from '../../../common/useAppTheme'
import { MetricProvenance } from '../MetricProvenance'
import { daysOverdue, isOverdue } from '../radarBrief'
import type { MetricKey } from '../radarMetric'
import type { RadarCockpitProps } from '../RadarCockpit'
import { SEVERITY_LABEL_FA, SIGNAL_CATEGORY_LABEL_FA, type RadarData, type RadarSignal, type SignalCategory } from '../radarTypes'
import { decisions, measured, oldestSource, verdictOf } from './landModel'
import { LandMap } from './LandMap'
import { Road } from './Road'
import '../radarCockpit.css'
import './land.css'

const fa = (v: number, d = 0) => v.toLocaleString('fa-IR', { maximumFractionDigits: d, minimumFractionDigits: d }), jd = (iso?: string | null) => (iso ? formatJalaliFa(iso) : '—'), pct = (v: number) => `${fa(v)}٪`
const moduleOf = (s: RadarSignal): ModuleKey => (s.category === 'gate' ? (s.id.startsWith('pssr') ? 'pssr' : 'stagegate') : ({ risk: 'risk', issue: 'taskissue', change: 'change', contract: 'finance', delay: 'scheduling', milestone: 'scheduling' } as const)[s.category])
type Fact = 'spi' | 'cpi' | 'finish' | 'health' | 'contract' | 'gate' | 'watch'
type Open = { k: 'signal'; s: RadarSignal } | { k: 'all' } | { k: Fact } | null

/**
 * The project's radar on a computer, answered in one look: what holds the project back (right), where the problems are (the
 * land of problems in the middle, every kind a mountain), what to decide first (left), and how far the project has come
 * (its line below). Every figure is the module's own, as on the phone radar; the details open in a side sheet.
 */
export function LandCockpit({ data, projectName, projectCode, sidebarOpen, onOpenSidebar, onBack, onOpen, onRefresh, refreshing, canSee }: RadarCockpitProps) {
  const { dark } = useAppTheme(), today = todayTehran()
  const [domain, setDomain] = useState<SignalCategory | null>(null), [hot, setHot] = useState<string | null>(null), [open, setOpen] = useState<Open>(null)
  const ranked = useMemo(() => decisions(data.signals, today), [data.signals, today]), critical = ranked.filter((s) => s.severity === 'critical').length, overdue = ranked.filter((s) => isOverdue(s, today)).length
  const chosen = domain && ranked.some((s) => s.category === domain) ? domain : null, pool = chosen ? ranked.filter((s) => s.category === chosen) : ranked, first = pool.slice(0, 5)
  const numbers = useMemo(() => new Map(first.map((s, i) => [s.id, i + 1])), [first.map((s) => s.id).join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const said = verdictOf(data), old = oldestSource(data, today), hd = data.healthDetail
  const unknown = !data.live || data.availability === 'unconfigured' || data.availability === 'error' || data.availability === 'empty'
  const blocked = ranked.some((s) => s.category === 'gate' && s.severity === 'critical')
  useEffect(() => { const h = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setDomain(null) }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h) }, [])
  const why = (s: RadarSignal) => { const d = s.category === 'milestone' ? null : daysOverdue(s.due, today); return d != null && d > 0 ? <em>{fa(d)} روز از مهلت گذشته</em> : s.subject && s.subject !== '—' ? <>{s.subject}</> : null }
  return (
    <div className="lp" dir="rtl" data-dark={dark || undefined}>
      <div className="lp-page">
        <header className="lp-top">
          <span className="lp-logo"><Radar size={22} aria-hidden /></span>
          <div className="lp-id"><b title={projectName}>{projectName}</b><small><bdi>{projectCode}</bdi>{data.currentStageLabel && data.currentStageLabel !== '—' ? <> · {data.currentStageLabel.replace(/^G\d+ — /, 'مرحلهٔ ')}</> : null}{blocked ? <em> · مانع بحرانی راه‌اندازی</em> : hd && measured(data) ? <> · {HEALTH_VERDICT_FA[hd.status]}</> : null}</small></div>
          {!sidebarOpen && <button type="button" className="rc-btn" onClick={onOpenSidebar}><PanelRightOpen size={15} aria-hidden /> ماژول‌ها</button>}
          <button type="button" className="rc-icon-btn" onClick={onRefresh} disabled={refreshing} title={refreshing ? 'در حال به‌روزرسانی…' : `به‌روزرسانی؛ آخرین بار ${data.reportDateFa}`} aria-label="به‌روزرسانی"><RefreshCw size={16} className={refreshing ? 'rc-spin' : ''} aria-hidden /></button>
          <ModuleHeaderActions onExitToHub={onBack} hideModuleHome guideKey="radar" />
        </header>
        <div className="lp-mid">
          <section className="lp-say">
            {refreshing && !data.live ? <h1>در حال خواندن پروژه از ماژول‌ها…</h1> : <><h1 data-tone={said.tone}>{said.strong && <em>{said.strong}</em>} {said.rest}</h1><p>{said.detail}</p></>}
            <Facts data={data} loading={refreshing && !data.live} onFact={(k) => setOpen({ k })} />
            <button type="button" className="lp-old" onClick={() => setOpen({ k: 'watch' })}>{old ? <>دادهٔ «{old.source}» <em>{fa(old.days)} روز پیش</em> ثبت شده است</> : data.availability === 'partial' ? <em>بخشی از منابع خوانده نشد</em> : 'منابع و تاریخ داده‌ها'}</button>
          </section>
          <div className="lp-center">
            <ReliefTitle id="lp-letters" text="LAND OF PROBLEMS" label="Land of Problems، سرزمین مشکلات" width={640} />
            <LandMap signals={data.signals} numbers={numbers} chosen={chosen} hot={hot} dark={dark} onChoose={(k) => setDomain((v) => (v === k ? null : (k as SignalCategory)))} onOpen={(s) => setOpen({ k: 'signal', s })} />
            {!ranked.length && !refreshing && <p className="lp-calm">{unknown || data.availability === 'partial' ? 'وضعیت مشکلات قابل تأیید نیست.' : measured(data) ? 'دشت هموار است؛ مشکل بازی ثبت نشده.' : 'هنوز ریسک، مسئله یا تأخیری ثبت نشده است.'}</p>}
          </div>
          <section className="lp-do" aria-live="polite">
            {ranked.length > 0 && <>
              <h2>{chosen ? SIGNAL_CATEGORY_LABEL_FA[chosen] : 'اول این‌ها را تصمیم بگیرید'}</h2>
              <p>{chosen ? `${fa(pool.length)} مورد، از شدید به خفیف` : <>{critical ? `${fa(critical)} مورد بحرانی` : `${fa(ranked.length)} مورد باز`}{overdue ? `؛ ${fa(overdue)} مورد از مهلت گذشته` : ''}</>}</p>
              <ol>{first.map((s, i) => <li key={s.id}><button type="button" data-sev={s.severity} onMouseEnter={() => setHot(s.id)} onMouseLeave={() => setHot(null)} onFocus={() => setHot(s.id)} onBlur={() => setHot(null)} onClick={() => setOpen({ k: 'signal', s })}><i>{fa(i + 1)}</i><span><b>{s.title}</b><small>{SIGNAL_CATEGORY_LABEL_FA[s.category]}{why(s) && <> · {why(s)}</>}</small></span></button></li>)}</ol>
              <div className="lp-more"><button type="button" onClick={() => setOpen({ k: 'all' })}>{chosen ? 'همهٔ این حوزه' : `همهٔ ${fa(ranked.length)} مورد`}</button>{chosen && <button type="button" onClick={() => setDomain(null)}>برگشت به همهٔ حوزه‌ها</button>}</div>
            </>}
          </section>
        </div>
        <Road data={data} canSee={canSee} onOpen={onOpen} onGate={() => setOpen({ k: 'gate' })} />
      </div>
      {open && <Sheet open={open} data={data} list={pool} title={chosen ? SIGNAL_CATEGORY_LABEL_FA[chosen] : 'همهٔ موارد'} canSee={canSee} why={why} onOpen={onOpen} onClose={() => setOpen(null)} />}
    </div>
  )
}

const ready = (d: RadarData, k: MetricKey) => d.metrics?.[k]?.state === 'ready'
function Facts({ data: d, loading, onFact }: { data: RadarData; loading: boolean; onFact: (k: Fact) => void }) {
  const s = d.schedule, late = s ? s.contractorDelay ?? s.baselineSlip ?? 0 : 0, idx = (v: number) => (v >= 1 ? 'ok' : v >= .9 ? 'warn' : 'bad'), c = d.contract
  const health = ready(d, 'health') && measured(d)
  const rows: [Fact, string, string, string?][] = [
    ['spi', d.scheduleIndex == null ? '—' : fa(d.scheduleIndex, 2), d.scheduleIndex == null ? 'زمان: خط مبنا ثبت نشده' : d.scheduleIndex >= 1 ? 'زمان: طبق برنامه یا جلوتر' : `زمان: ${pct((1 - d.scheduleIndex) * 100)} عقب از برنامه`, d.scheduleIndex == null ? undefined : idx(d.scheduleIndex)],
    ['cpi', d.costIndex == null ? '—' : fa(d.costIndex, 2), d.costIndex == null ? 'هزینه: کارکرد ثبت نشده' : `هزینه: هر ریال، ${fa(d.costIndex, 2)} ریال ارزش`, d.costIndex == null ? undefined : idx(d.costIndex)],
    ['finish', !s ? '—' : late > 0 ? `${fa(late)} روز` : jd(s.forecastFinish), !s ? 'پایان: برنامهٔ مصوب ندارد' : late > 0 ? `پایان دیرتر، ${jd(s.forecastFinish)}` : 'پایان، در محدودهٔ برنامه', !s ? undefined : late > 30 ? 'bad' : late > 0 ? 'warn' : 'ok'],
    ['health', health ? fa(d.kpi.health) : '—', health ? `سلامت از ۱۰۰${d.healthDetail?.drivenBy ? `؛ ضعیف‌ترین: ${HEALTH_DIMENSION_LABEL_FA[d.healthDetail.drivenBy]}` : ''}` : 'سلامت: دادهٔ کافی نیست', !health ? undefined : d.healthDetail?.status === 'green' ? 'ok' : d.healthDetail?.status === 'yellow' ? 'warn' : 'bad'],
    ['contract', c ? pct(c.paidPct) : '—', c ? `از ${money(c.contractValue, c.currency)} پرداخت شده` : 'قراردادی ثبت نشده', undefined],
  ]
  return <div className="lp-facts" aria-busy={loading}>{rows.map(([k, v, t, tone]) => <button key={k} type="button" onClick={() => onFact(k)} disabled={loading}><b data-tone={tone}>{loading ? '…' : v}</b><span>{loading ? 'در حال خواندن' : t}</span></button>)}</div>
}
const money = (m: number, cur: string) => (cur.trim() === 'ریال' ? `${(m / 1000).toLocaleString('fa-IR', { maximumFractionDigits: 1 })} میلیارد ریال` : `${fa(m, 1)} میلیون ${cur.trim()}`)

function Sheet({ open, data: d, list, title, canSee, why, onOpen, onClose }: { open: NonNullable<Open>; data: RadarData; list: RadarSignal[]; title: string; canSee: (m: ModuleKey) => boolean; why: (s: RadarSignal) => ReactNode; onOpen: (m: ModuleKey) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), [picked, setPicked] = useState<string | null>(null)
  useEffect(() => { const el = ref.current; if (el && !el.open) el.showModal() }, [])
  const s = d.schedule, c = d.contract, g = d.nextGate, k = d.kpi
  const rows = (l: [string, ReactNode][]) => <dl>{l.map(([t, v]) => <div key={t}><dt>{t}</dt><dd>{v}</dd></div>)}</dl>
  const go = (m: ModuleKey, t: string) => canSee(m) && <button type="button" className="lp-go" onClick={() => onOpen(m)}>{t} <ArrowLeft size={16} aria-hidden /></button>
  const body = (x: RadarSignal) => <>{([['شرح', x.detail], ['اثر', x.impact], ['علت', x.rootCause], ['اقدام پیشنهادی', x.recommendedAction]] as const).map(([t, v]) => v && v !== '—' && !/^[a-z_]+$/.test(v) && <p key={t}><b>{t}</b>{v}</p>)}{go(moduleOf(x), 'باز کردن در ماژول')}</>
  const none = <p>داده‌ای برای این بخش ثبت نشده یا خوانده نشده است.</p>
  const view: [string, ReactNode] = open.k === 'signal' ? [open.s.title, <><p className="lp-tag">{SIGNAL_CATEGORY_LABEL_FA[open.s.category]} · شدت {SEVERITY_LABEL_FA[open.s.severity]}{why(open.s) && <> · {why(open.s)}</>}</p>{body(open.s)}</>]
    : open.k === 'all' ? [`${title} (${fa(list.length)})`, <ul className="lp-list">{list.map((x) => <li key={x.id} data-sev={x.severity}><button type="button" aria-expanded={picked === x.id} onClick={() => setPicked(picked === x.id ? null : x.id)}><i title={SEVERITY_LABEL_FA[x.severity]} /><span><b>{x.title}</b><small>{SEVERITY_LABEL_FA[x.severity]} · {SIGNAL_CATEGORY_LABEL_FA[x.category]}{why(x) && <> · {why(x)}</>}</small></span></button>{picked === x.id && <div>{body(x)}</div>}</li>)}</ul>]
    : open.k === 'spi' ? ['شاخص عملکرد زمانی (SPI)', <><p>ارزش کار انجام‌شده تقسیم بر ارزش کار برنامه‌ریزی‌شده تا امروز؛ کمتر از ۱ یعنی عقب از برنامه.</p>{rows([['SPI', d.scheduleIndex == null ? '—' : fa(d.scheduleIndex, 2)], ['فعالیت عقب‌افتاده', ready(d, 'overdue') ? `${fa(k.delayedActivities)}${s?.criticalOverdue ? `، ${fa(s.criticalOverdue)} روی مسیر بحرانی` : ''}` : '—']])}<MetricProvenance meta={d.metrics?.spi} />{go('projectdashboard', 'داشبورد پروژه')}</>]
    : open.k === 'cpi' ? ['شاخص عملکرد هزینه (CPI)', <><p>ارزش کار انجام‌شده تقسیم بر هزینهٔ واقعی؛ کمتر از ۱ یعنی هزینه از ارزش کار بیشتر شده است.</p>{rows([['CPI', d.costIndex == null ? '—' : fa(d.costIndex, 2)]])}<MetricProvenance meta={d.metrics?.cpi} />{go('projectdashboard', 'داشبورد پروژه')}</>]
    : open.k === 'finish' ? ['پایان پروژه', <>{s ? rows([['پایان پیش‌بینی‌شده', jd(s.forecastFinish)], ['پایان قراردادی', jd(s.revisedFinish ?? s.contractFinish)], ['پایان خط مبنا', jd(s.baselineFinish)], ['تأخیر', `${fa(Math.max(0, s.contractorDelay ?? s.baselineSlip ?? 0))} روز از ${s.contractorDelay != null ? 'قرارداد' : 'خط مبنا'}`], ['تاریخ داده', jd(s.dataDate)]]) : none}{s?.milestones?.length ? <><h3>نقاط عطف ۳۰ روز آینده</h3>{rows(s.milestones.slice(0, 6).map((m) => [m.name, jd(m.date)]))}</> : null}<MetricProvenance meta={d.metrics?.finish} />{go('scheduling', 'برنامه‌ریزی و کنترل زمان')}</>]
    : open.k === 'health' ? ['سلامت پروژه', <>{d.healthDetail ? rows([['امتیاز', `${fa(k.health)} از ۱۰۰`], ['وضعیت', HEALTH_VERDICT_FA[d.healthDetail.status]], ['ضعیف‌ترین بُعد', d.healthDetail.drivenBy ? HEALTH_DIMENSION_LABEL_FA[d.healthDetail.drivenBy] : '—']]) : none}<div className="lp-how">روش محاسبه <HealthGuideButton health={d.healthDetail} /></div><MetricProvenance meta={d.metrics?.health} />{go('healthcenter', 'مرکز سلامت پروژه')}</>]
    : open.k === 'contract' ? ['قرارداد اصلی', <>{c ? <>{(c.title || c.number) && <p>{c.title} <bdi>{c.number}</bdi></p>}{rows([['ارزش جاری قرارداد', money(c.contractValue, c.currency)], ['پرداخت‌شده', `${money(c.paid, c.currency)} (${pct(c.paidPct)})`], ['الحاقیه‌های مصوب', money(c.approvedChanges, c.currency)], ['ادعاهای باز', money(c.claims, c.currency)], ['کسور حسن انجام کار', money(c.retention, c.currency)]])}</> : none}<MetricProvenance meta={d.metrics?.contract} />{go('finance', 'قراردادها و مالی')}</>]
    : open.k === 'gate' ? [`گیت بعدی: ${g.name}`, <>{rows([['آمادگی', pct(g.readinessPct)], ['پیش‌نیاز', fa(g.prerequisites)], ['تأییدشده', fa(g.passed)], ['در انتظار', fa(g.pending)], ['ردشده', fa(g.failed)]])}<MetricProvenance meta={d.metrics?.gate} />{go('stagegate', 'چرخهٔ عمر پروژه')}</>]
    : ['منابع و تاریخ داده‌ها', <>{rows([['ریسک فعال', ready(d, 'risks') ? `${fa(k.activeRisks)}، ${fa(k.activeRisksHigh)} بالا یا بحرانی` : '—'], ['مسئلهٔ باز', ready(d, 'issues') ? `${fa(k.openIssues)}، ${fa(k.openIssuesHigh)} بالا یا بحرانی` : '—'], ['فعالیت عقب‌افتاده', ready(d, 'overdue') ? fa(k.delayedActivities) : '—'], ['تغییر در انتظار تصمیم', ready(d, 'changes') ? fa(k.pendingChanges) : '—']])}<h3>هر عدد از کجا آمده است</h3><ul className="lp-src">{SOURCES.map(([m, t]) => <li key={m}><b>{t}</b><MetricProvenance meta={d.metrics?.[m]} /></li>)}</ul><p>آخرین خواندن: {d.reportDateFa}</p></>]
  return <dialog ref={ref} className="lp-sheet" aria-labelledby="lp-sheet-t" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close() }}><div><header><h2 id="lp-sheet-t">{view[0]}</h2><button type="button" onClick={() => ref.current?.close()} aria-label="بستن"><X size={20} aria-hidden /></button></header>{view[1]}</div></dialog>
}
const SOURCES: [MetricKey, string][] = [['progress', 'چرخهٔ عمر'], ['epc', 'مهندسی، کالا و ساخت'], ['spi', 'زمان'], ['cpi', 'هزینه'], ['finish', 'پایان'], ['health', 'سلامت'], ['contract', 'قرارداد'], ['gate', 'گیت'], ['risks', 'ریسک'], ['issues', 'مسائل'], ['changes', 'تغییرات']]
