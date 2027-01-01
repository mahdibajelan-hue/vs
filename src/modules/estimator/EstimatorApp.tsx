import { StorageErrorBanner } from '../../components/Layout/StorageErrorBanner'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { BookMarked, Calculator, Compass, FileSliders, FileStack, FileText, FunctionSquare, Gauge, Home, Layers3, ListChecks, Loader2, SlidersHorizontal, TrendingUp, Workflow } from 'lucide-react'
import { ModuleHeaderActions } from '../../components/common/ModuleHeaderActions'
import { useAuthStore } from '../../store/useAuthStore'
import { todayJalali } from '../../lib/jalali'
import { useEstimatorStore } from './store/useEstimatorStore'
import { buildDefaultInputs, defaultLongLeadItems } from './lib/calc'
import { finalResults, METHOD_META } from './lib/methods'
import { EST_GLOBAL_STYLE } from './components/ui'
import { BG, BORDER, fmtEURm, INK, INK_SOFT, MUTED_FG, SAFETY, SURFACE, SURFACE_2, toFa, SAFETY_INK } from './lib/theme'
import type { EstEstimateRecord, EstFullInputs, EstProject } from './types'
import { ProjectListPage } from './pages/ProjectListPage'
import { StartPage } from './pages/StartPage'
import { SpecsPage } from './pages/SpecsPage'
import { ResultsPage } from './pages/ResultsPage'
import { HistoryPage, versionName } from './pages/HistoryPage'
import { LibraryPage } from './pages/LibraryPage'
import { CalculatorsPage } from './pages/CalculatorsPage'
import { SettingsPage } from './pages/SettingsPage'
import { useRemembered } from '../../lib/navMemory'
import { calculate, type Priced } from './mega/engine'
import { loadGuideOverrides, useGuideVersion } from './mega/guideTablesDb'
import { feasibility, tornado } from './mega/feasibility'
import { mNum } from './mega/format'
import { PlanBasis, PlanCompose, PlanFeas, PlanFrame, PlanReport, PlanSchedulePage, PlanSummary, planOf, scheduleOf, type Plan } from './mega/PlanPages'

type View = 'home' | 'library' | 'calc' | 'settings' | 'plan' | 'basis' | 'schedule' | 'start' | 'specs' | 'results' | 'history' | 'summary' | 'feas' | 'report'
const PROJECT_VIEWS: View[] = ['plan', 'basis', 'schedule', 'start', 'specs', 'results', 'history', 'summary', 'feas', 'report']
const PIPELINE_VIEWS: View[] = ['start', 'specs', 'results', 'history']

const VIEW_TITLE: Record<View, string> = {
  home: 'خانه و راهنما', library: 'کتابخانه: پروژه‌های مرجع و جدول‌های راهنما', calc: 'محاسبات مهندسی', settings: 'مبانی پیش‌فرض برآورد',
  plan: 'ترکیب طرح', basis: 'مبانی برآورد طرح', schedule: 'زمان‌بندی، ریسک و اقلام بلندمدت',
  start: 'خط لوله — نرخ یورو و روش', specs: 'خط لوله — مشخصات فنی', results: 'خط لوله — نتیجهٔ برآورد', history: 'خط لوله — نسخه‌ها',
  summary: 'جمع برآورد طرح', feas: 'طرح توجیهی', report: 'گزارش طرح',
}

export function EstimatorApp({ onExitToHub, onBackToRadar }: { onExitToHub: () => void; onBackToRadar: () => void }) {
  const profile = useAuthStore((s) => s.profile)
  const currentProject = useEstimatorStore((s) => s.currentProject)
  const currentProjectId = useEstimatorStore((s) => s.currentProjectId)
  const projects = useEstimatorStore((s) => s.projects)
  const estimates = useEstimatorStore((s) => s.estimates)
  const assumptions = useEstimatorStore((s) => s.assumptions)
  const benchmarks = useEstimatorStore((s) => s.benchmarks)
  const loadingProjects = useEstimatorStore((s) => s.loadingProjects)
  const loadingEstimates = useEstimatorStore((s) => s.loadingEstimates)
  const loadingAssumptions = useEstimatorStore((s) => s.loadingAssumptions)
  const saving = useEstimatorStore((s) => s.saving)
  const fetchProjects = useEstimatorStore((s) => s.fetchProjects)
  const fetchAssumptions = useEstimatorStore((s) => s.fetchAssumptions)
  const fetchBenchmarks = useEstimatorStore((s) => s.fetchBenchmarks)
  const selectProject = useEstimatorStore((s) => s.selectProject)
  const updateProject = useEstimatorStore((s) => s.updateProject)
  const saveEstimate = useEstimatorStore((s) => s.saveEstimate)
  const deleteEstimate = useEstimatorStore((s) => s.deleteEstimate)

  const [view, setView] = useRemembered<View>('view', 'home', (v) => typeof v === 'string', 'tab')
  const [inputs, setInputs] = useState<EstFullInputs>(buildDefaultInputs())
  /** name of the saved version currently on screen; cleared as soon as an input changes */
  const [openVersion, setOpenVersion] = useState<string | undefined>()
  const nowYear = useMemo(() => todayJalali().jy, [])
  const guideV = useGuideVersion()
  useEffect(() => { void loadGuideOverrides() }, [])

  useEffect(() => {
    fetchProjects()
    fetchAssumptions()
    fetchBenchmarks()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const opened = useRef(false)
  // every project opens on its composition; the pipeline estimate starts from the current bases and asks for the day's euro rate again
  useEffect(() => {
    if (!loadingAssumptions) setInputs(buildDefaultInputs(assumptions, currentProject ?? undefined))
    setOpenVersion(undefined)
    // the page that was asked for (a refresh, a link, the assistant) stands when nothing but the module was opened
    if (opened.current || currentProjectId) setView(currentProjectId ? 'plan' : 'home')
    opened.current = true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentProjectId])

  const started = (inputs.overhead.fxRialPerEur ?? 0) > 0
  const live = useMemo(() => (currentProject?.hasPipeline && started ? finalResults(currentProject, inputs, benchmarks, nowYear) : null), [currentProject, inputs, benchmarks, nowYear, started])

  // ---- the whole plan: guide-priced units plus the detailed pipeline as one final amount
  const plan = useMemo<Plan | null>(() => (currentProject ? planOf(currentProject) : null), [currentProject])
  const pipelineUsd = !currentProject?.hasPipeline ? 0 : live ? live.results.grand : (estimates[0]?.results.grand ?? 0)
  const fixed = useMemo<Priced[]>(() => {
    if (!currentProject?.hasPipeline) return []
    const fromVersion = !live && estimates[0]
    return [{
      id: 'pipeline', kind: 'pipelineDetailed', name: 'خط لولهٔ اصلی', group: 'transport', count: 1, unitCost: pipelineUsd, currency: 'USD', priceYear: nowYear + 621,
      usd: pipelineUsd, parts: { goods: 0.45, works: 0.4, em: 0.15, other: 0 },
      method: live ? `برآورد تفصیلی چهار روشی (روش ${METHOD_META[live.methods.chosen.method].short})، با هزینه‌های غیرمستقیم، ذخایر و تعدیل خودش`
        : fromVersion ? `آخرین نسخهٔ ذخیره‌شدهٔ برآورد تفصیلی («${versionName(estimates[0])}»)` : 'برآورد تفصیلی خط لوله',
      warnings: pipelineUsd ? [] : ['برآورد تفصیلی خط لوله هنوز انجام نشده است؛ از «برآورد تفصیلی خط لوله» کاملش کنید.'],
    }]
  }, [currentProject?.hasPipeline, live, estimates, pipelineUsd, nowYear])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const res = useMemo(() => (plan ? calculate(plan.components, plan.inputs, fixed) : null), [plan, fixed, guideV])
  const sched = useMemo(() => (plan && currentProject ? scheduleOf(plan, currentProject.hasPipeline, currentProject.hasPipeline ? defaultLongLeadItems(currentProject) : []) : null), [plan, currentProject])
  const fin = useMemo(() => (plan && res ? feasibility(res.total, res.spend, plan.fin) : null), [plan, res])
  const bars = useMemo(() => (plan && res && fin?.hasRevenue ? tornado(res.total, res.spend, plan.fin) : []), [plan, res, fin])

  // keep the list's total in step with the plan
  useEffect(() => {
    if (!currentProject || !res) return
    const t = Math.round(res.total)
    if (t !== Math.round(currentProject.planTotalUsd ?? -1)) void updateProject(currentProject.id, { planTotalUsd: t })
  }, [currentProject, res, updateProject])

  function patchPlan(fn: (p: Plan) => Plan) {
    if (!currentProject || !plan) return
    const n = fn(plan)
    void updateProject(currentProject.id, { name: n.name, description: n.description, components: n.components, planInputs: n.inputs as unknown as Record<string, unknown>, fin: n.fin as unknown as Record<string, unknown> })
  }
  function patchProject(patch: Partial<EstProject>) {
    if (currentProject) void updateProject(currentProject.id, patch)
  }

  function go(v: View) {
    if (v === 'home') { selectProject(null); setView('home'); return }
    if ((v === 'specs' || v === 'results') && !started) { setView('start'); return }
    setView(v)
  }

  function openHistoryRecord(rec: EstEstimateRecord) {
    setInputs(rec.inputs)
    setOpenVersion(versionName(rec))
    setView('results')
  }

  function changeInputs(next: EstFullInputs) {
    setInputs(next)
    setOpenVersion(undefined)
  }

  async function handleSave({ label }: { label: string }) {
    if (!currentProject) return
    const { results } = finalResults(currentProject, inputs, benchmarks, nowYear)
    await saveEstimate({
      projectId: currentProject.id,
      label,
      inputs,
      results,
      fxEurPerUsd: inputs.overhead.fxEurPerUsd,
      fxRialPerUsd: inputs.overhead.fxRialPerUsd,
      grandTotalEur: results.grand * inputs.overhead.fxEurPerUsd,
      grandTotalRial: results.grand * inputs.overhead.fxRialPerUsd,
    })
    setOpenVersion(label)
  }

  if (loadingProjects) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 est-font" style={{ background: BG }} dir="rtl">
        <style>{EST_GLOBAL_STYLE}</style>
        <Loader2 size={24} className="animate-spin" style={{ color: SAFETY_INK }} />
        <span className="text-xs" style={{ color: MUTED_FG }}>در حال بارگذاری پروژه‌های برآورد…</span>
      </div>
    )
  }

  const isAdmin = !!profile?.isAdmin
  const shown: View = view === 'settings' && !isAdmin ? 'home'
    : !currentProject && PROJECT_VIEWS.includes(view) ? 'home'
    : currentProject && !currentProject.hasPipeline && PIPELINE_VIEWS.includes(view) ? 'plan'
    : view
  const chosen = live?.methods.chosen
  const hasPipe = !!currentProject?.hasPipeline
  const scroll = (node: ReactNode) => <div className="h-full overflow-y-auto est-font est-scroll"><div className="px-4 py-6 pb-24 lg:pb-8">{node}</div></div>
  const frame = (title: string, hint: string, node: ReactNode) => plan && res && fin ? scroll(<PlanFrame title={title} hint={hint} inp={plan.inputs} res={res} fin={fin}>{node}</PlanFrame>) : null
  const pipelineUnit = currentProject ? { project: currentProject, usd: pipelineUsd, onChange: patchProject, onOpen: () => go('start') } : null

  return (
    <div className="est-app est-font" dir="rtl" lang="fa">
      <style>{EST_GLOBAL_STYLE}{SHELL_STYLE}</style>
      <StorageErrorBanner />

      {/* side rail (desktop) */}
      <aside className="est-rail no-print" aria-label="ناوبری ماژول">
        <button type="button" className="est-brand" onClick={() => go('home')}>
          <span className="est-logo"><Gauge size={19} /></span>
          <span className="min-w-0 text-right">
            <b>برآورد هزینهٔ پروژه</b>
            <small>از یک خط لوله تا طرح جامع</small>
          </span>
        </button>

        <nav className="est-rail-group">
          <RailBtn on={shown === 'home'} onClick={() => go('home')} icon={<Home size={16} />} label="پروژه‌ها و راهنما" />
          <RailBtn on={shown === 'library'} onClick={() => go('library')} icon={<BookMarked size={16} />} label="کتابخانهٔ مرجع" badge={benchmarks.length ? toFa(benchmarks.length) : undefined} />
          <RailBtn on={shown === 'calc'} onClick={() => go('calc')} icon={<FunctionSquare size={16} />} label="محاسبات مهندسی" />
          {isAdmin && <RailBtn on={shown === 'settings'} onClick={() => go('settings')} icon={<SlidersHorizontal size={16} />} label="مبانی پیش‌فرض" />}
        </nav>

        {currentProject && (
          <div className="est-rail-project">
            <span className="est-rail-cap">پروژهٔ جاری</span>
            <label className="est-projsel">
              <select value={currentProject.id} onChange={(e) => selectProject(e.target.value)} aria-label="پروژه">
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <ol className="est-steps">
              <StepBtn n="۱" on={shown === 'plan'} done={(res?.items.length ?? 0) > 0} onClick={() => go('plan')} label="ترکیب طرح" icon={<Workflow size={14} />} />
              <StepBtn n="۲" on={shown === 'basis'} onClick={() => go('basis')} label="مبانی برآورد" icon={<SlidersHorizontal size={14} />} />
              <StepBtn n="۳" on={shown === 'schedule'} done={!!plan?.inputs.schedule} onClick={() => go('schedule')} label="زمان‌بندی، ریسک، اقلام بلندمدت" icon={<Compass size={14} />} />
              {hasPipe && (
                <li className="est-substeps">
                  <span className="est-substeps-cap">برآورد تفصیلی خط لوله</span>
                  <SubBtn on={shown === 'start'} done={started} onClick={() => go('start')} label="نرخ یورو و روش" icon={<Compass size={13} />} />
                  <SubBtn on={shown === 'specs'} disabled={!started} onClick={() => go('specs')} label="مشخصات فنی" icon={<FileSliders size={13} />} />
                  <SubBtn on={shown === 'results'} disabled={!started} onClick={() => go('results')} label="نتیجهٔ برآورد" icon={<ListChecks size={13} />} />
                  <SubBtn on={shown === 'history'} onClick={() => go('history')} label={`نسخه‌ها${estimates.length ? ` (${toFa(estimates.length)})` : ''}`} icon={<FileStack size={13} />} />
                </li>
              )}
              <StepBtn n="۴" on={shown === 'summary'} onClick={() => go('summary')} label="جمع برآورد طرح" icon={<Calculator size={14} />} />
              <StepBtn n="۵" on={shown === 'feas'} done={!!fin?.hasRevenue} onClick={() => go('feas')} label="طرح توجیهی" icon={<TrendingUp size={14} />} />
              <StepBtn n="۶" on={shown === 'report'} onClick={() => go('report')} label="گزارش طرح" icon={<FileText size={14} />} />
            </ol>
          </div>
        )}

        {currentProject && res && (
          <div className="est-rail-live">
            <span className="flex items-center gap-1.5 text-[10.5px]" style={{ color: MUTED_FG }}><i className="est-dot" /> هزینهٔ کل طرح</span>
            <b className="est-mono">{mNum(res.total, 0)} <small>میلیون دلار</small></b>
            {live && chosen && <span className="text-[10.5px] est-mono" style={{ color: INK_SOFT }}>خط لوله {fmtEURm(chosen.eur)} یورو · {METHOD_META[chosen.method].short}</span>}
          </div>
        )}
      </aside>

      <div className="est-main">
        <header className="est-top no-print">
          <div className="flex min-w-0 items-center gap-2">
            <button type="button" className="est-logo lg:hidden" onClick={() => go('home')} aria-label="خانه"><Gauge size={17} /></button>
            <div className="min-w-0">
              <p className="truncate text-[11px]" style={{ color: MUTED_FG }}>{currentProject && PROJECT_VIEWS.includes(shown) ? currentProject.name : 'برآورد هزینهٔ پروژه'}</p>
              <p className="truncate text-sm font-extrabold" style={{ color: INK }}>{VIEW_TITLE[shown]}</p>
            </div>
          </div>
          <ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} />
        </header>

        <main key={`${currentProjectId ?? 'none'}-${shown}`} className="est-view est-page-in">
          {shown === 'settings' ? <SettingsPage />
            : shown === 'library' ? <LibraryPage nowYear={nowYear} />
            : shown === 'calc' ? <CalculatorsPage />
            : shown === 'home' || !currentProject || !plan || !res || !fin || !pipelineUnit ? <ProjectListPage onOpenLibrary={() => go('library')} />
            : shown === 'plan' ? frame('ترکیب طرح', 'واحدهای پروژه را تعریف کنید: خط لولهٔ اصلی با برآورد تفصیلی، و هر واحد دیگری که طرح دارد. هر واحد با روش فصل خودش از راهنمای برآورد شرکت ملی نفت قیمت می‌شود.',
                <PlanCompose plan={plan} items={res.items} patch={patchPlan} pipeline={pipelineUnit} />)
            : shown === 'basis' ? frame('مبانی برآورد طرح', 'سال پایه، نرخ ارز، تعدیل، هزینه‌های کارفرما و سطح اطمینان احتیاط برای واحدهای راهنما. خط لوله مبانی خودش را در گام «نرخ یورو و روش» دارد.',
                <PlanBasis plan={plan} patch={patchPlan} />)
            : shown === 'schedule' ? frame('زمان‌بندی، ریسک و اقلام بلندمدت', 'فازهای چرخهٔ عمر، اقلامی که زمان تأمین آن‌ها برنامه را تعیین می‌کند با اقدام ویژهٔ هر کدام، و ریسک‌هایی که در ذخیرهٔ پیش‌بینی‌نشده اثر می‌گذارند.',
                <PlanSchedulePage plan={plan} patch={patchPlan} sched={sched!} onReset={() => patchPlan((p) => ({ ...p, inputs: { ...p.inputs, schedule: undefined } }))} />)
            : shown === 'summary' ? frame('جمع برآورد طرح', 'همهٔ واحدها با روش و منبع، و ساختن هزینهٔ کل از جمع اقلام.',
                <PlanSummary inp={plan.inputs} res={res} onOpenUnit={(id) => (id === 'pipeline' ? go('results') : go('plan'))} />)
            : shown === 'feas' ? frame('طرح توجیهی', 'جریان نقدی، ارزش فعلی خالص، نرخ بازده داخلی و حساسیت؛ به دلار ثابت سال پایه.',
                <PlanFeas plan={plan} patch={patchPlan} f={fin} bars={bars} />)
            : shown === 'report' ? scroll(<div className="mx-auto max-w-[1100px]"><PlanReport plan={plan} res={res} f={fin} bars={bars} preparedBy={profile?.fullName} sched={sched ?? undefined} /></div>)
            : shown === 'start' ? <StartPage project={currentProject} inputs={inputs} benchmarks={benchmarks} nowYear={nowYear} onChange={changeInputs} onNext={() => setView('specs')} onOpenLibrary={() => go('library')} />
            : shown === 'specs' ? <SpecsPage project={currentProject} inputs={inputs} benchmarks={benchmarks} nowYear={nowYear} onChange={changeInputs} onCalculate={() => setView('results')} onEditStart={() => setView('start')} />
            : shown === 'results' ? <ResultsPage project={currentProject} inputs={inputs} benchmarks={benchmarks} nowYear={nowYear} onChange={changeInputs} onSave={handleSave} saving={saving} versionLabel={openVersion} />
            : <HistoryPage project={currentProject} estimates={estimates} loading={loadingEstimates} onOpen={openHistoryRecord} onDelete={(id) => deleteEstimate(id, currentProject.id)} />}
        </main>

        {/* bottom bar (phones) */}
        <nav className="est-bottom no-print" aria-label="ناوبری ماژول">
          <BottomBtn on={shown === 'home'} onClick={() => go('home')} icon={<Home size={18} />} label="پروژه‌ها" />
          {!currentProject && <BottomBtn on={shown === 'library'} onClick={() => go('library')} icon={<BookMarked size={18} />} label="کتابخانه" />}
          {currentProject && <>
            <BottomBtn on={shown === 'plan' || shown === 'basis'} onClick={() => go('plan')} icon={<Workflow size={18} />} label="ترکیب" />
            {hasPipe && <BottomBtn on={PIPELINE_VIEWS.includes(shown)} onClick={() => go('start')} icon={<Layers3 size={18} />} label="خط لوله" />}
            <BottomBtn on={shown === 'summary'} onClick={() => go('summary')} icon={<Calculator size={18} />} label="جمع" />
            <BottomBtn on={shown === 'feas' || shown === 'report'} onClick={() => go('feas')} icon={<TrendingUp size={18} />} label="توجیهی" />
          </>}
          {!currentProject && isAdmin && <BottomBtn on={shown === 'settings'} onClick={() => go('settings')} icon={<SlidersHorizontal size={18} />} label="مبانی" />}
        </nav>
      </div>
    </div>
  )
}

function SubBtn({ on, done, disabled, onClick, label, icon }: { on: boolean; done?: boolean; disabled?: boolean; onClick: () => void; label: string; icon: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-current={on ? 'step' : undefined} className={`est-sub ${on ? 'is-on' : ''} ${done ? 'is-done' : ''}`}>
      <span className="opacity-70">{icon}</span><span className="flex-1 text-right">{label}</span>
    </button>
  )
}

function RailBtn({ on, onClick, icon, label, badge }: { on: boolean; onClick: () => void; icon: ReactNode; label: string; badge?: string }) {
  return (
    <button type="button" onClick={onClick} aria-current={on ? 'page' : undefined} className={`est-railbtn ${on ? 'is-on' : ''}`}>
      <span className="est-railbtn-ic">{icon}</span><span className="flex-1 text-right truncate">{label}</span>{badge && <em>{badge}</em>}
    </button>
  )
}

function StepBtn({ n, on, done, disabled, onClick, label, icon }: { n: string; on: boolean; done?: boolean; disabled?: boolean; onClick: () => void; label: string; icon: ReactNode }) {
  return (
    <li>
      <button type="button" onClick={onClick} disabled={disabled} aria-current={on ? 'step' : undefined} className={`est-step ${on ? 'is-on' : ''} ${done ? 'is-done' : ''}`}>
        <b>{n}</b><span className="flex-1 text-right">{label}</span><span className="opacity-60">{icon}</span>
      </button>
    </li>
  )
}

function BottomBtn({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: ReactNode; label: string }) {
  return <button type="button" onClick={onClick} aria-current={on ? 'page' : undefined} className={on ? 'is-on' : ''}>{icon}<span>{label}</span></button>
}

const SHELL_STYLE = `
  .est-app { display: grid; grid-template-columns: 1fr; height: var(--app-h, 100vh); height: var(--app-h, 100dvh); width: 100vw; overflow: hidden; color: ${INK};
    background:
      radial-gradient(1100px 620px at 88% -12%, rgba(92,143,230,.22), transparent 62%),
      radial-gradient(800px 520px at -5% 105%, rgba(45,170,160,.13), transparent 60%),
      radial-gradient(600px 380px at 45% 120%, color-mix(in srgb, var(--est-safety) 7%, transparent), transparent 60%),
      linear-gradient(rgba(150,185,240,.04) 1px, transparent 1px) 0 0 / 32px 32px,
      linear-gradient(90deg, rgba(150,185,240,.04) 1px, transparent 1px) 0 0 / 32px 32px,
      linear-gradient(165deg, var(--est-shell-1) 0%, ${BG} 55%, var(--est-shell-2) 100%); }
  :root[data-theme="light"] .est-app { background:
      radial-gradient(1100px 620px at 88% -12%, rgba(92,143,230,.14), transparent 62%),
      radial-gradient(800px 520px at -5% 105%, rgba(45,170,160,.08), transparent 60%),
      linear-gradient(rgba(30,60,120,.045) 1px, transparent 1px) 0 0 / 32px 32px,
      linear-gradient(90deg, rgba(30,60,120,.045) 1px, transparent 1px) 0 0 / 32px 32px,
      linear-gradient(165deg, var(--est-shell-1) 0%, var(--est-bg) 55%, var(--est-shell-2) 100%); }
  @media (min-width: 1024px) { .est-app { grid-template-columns: 252px minmax(0, 1fr); } }
  .est-rail { display: none; }
  @media (min-width: 1024px) { .est-rail { display: flex; flex-direction: column; gap: 1rem; padding: 1rem .8rem; border-inline-end: 1px solid ${BORDER}; background: var(--est-glass); backdrop-filter: blur(12px); overflow-y: auto; } }
  .est-brand { display: flex; align-items: center; gap: .65rem; padding: .3rem .35rem .8rem; border-bottom: 1px solid ${BORDER}; }
  .est-brand b { display: block; font-size: 13.5px; font-weight: 900; color: ${INK}; }
  .est-brand small { display: block; font-size: 10.5px; color: ${MUTED_FG}; }
  .est-logo { width: 38px; height: 38px; flex-shrink: 0; display: grid; place-items: center; border-radius: 12px; color: ${SAFETY_INK}; background: radial-gradient(circle at 30% 20%, color-mix(in srgb, var(--est-safety) 28%, transparent), color-mix(in srgb, var(--est-safety) 6%, transparent)); border: 1px solid color-mix(in srgb, var(--est-safety) 32%, transparent); transition: transform .14s var(--ease); }
  .est-logo:active { transform: scale(.94); }
  @media (min-width: 1024px) { .est-top .est-logo { display: none; } }
  .est-rail-group { display: grid; gap: .2rem; }
  .est-railbtn { display: flex; align-items: center; gap: .6rem; width: 100%; padding: .6rem .65rem; border-radius: 11px; font-size: 13px; font-weight: 600; color: ${INK_SOFT}; transition: background .15s ease, color .15s ease; position: relative; min-height: 42px; }
  .est-railbtn:hover { background: color-mix(in srgb, var(--est-ink) 4%, transparent); color: ${INK}; }
  .est-railbtn.is-on { background: linear-gradient(90deg, color-mix(in srgb, var(--est-safety) 4%, transparent), color-mix(in srgb, var(--est-safety) 14%, transparent)); color: ${INK}; }
  .est-railbtn.is-on::before { content: ''; position: absolute; inset-inline-start: -.8rem; top: 22%; bottom: 22%; width: 3px; border-radius: 0 3px 3px 0; background: ${SAFETY}; }
  .est-railbtn-ic { width: 28px; height: 28px; display: grid; place-items: center; border-radius: 8px; background: color-mix(in srgb, var(--est-ink) 4%, transparent); color: ${MUTED_FG}; }
  .est-railbtn.is-on .est-railbtn-ic { color: ${SAFETY_INK}; background: color-mix(in srgb, var(--est-safety) 12%, transparent); }
  .est-railbtn em { font-style: normal; font-size: 10.5px; font-weight: 700; padding: .05rem .45rem; border-radius: 99px; background: ${SURFACE_2}; color: ${INK_SOFT}; border: 1px solid ${BORDER}; }
  .est-rail-project { display: grid; gap: .45rem; padding: .8rem .6rem; border-radius: 16px; background: ${SURFACE}; border: 1px solid ${BORDER}; }
  .est-rail-cap { font-size: 10.5px; font-weight: 700; color: ${MUTED_FG}; letter-spacing: .02em; }
  .est-projsel select { width: 100%; appearance: none; background: ${SURFACE_2}; border: 1px solid ${BORDER}; color: ${INK}; border-radius: 10px; padding: .5rem .6rem; font-size: 12.5px; font-weight: 700; outline: none; }
  .est-projsel select:focus { border-color: ${SAFETY}; }
  .est-steps { display: grid; gap: .15rem; position: relative; }
  .est-step { display: flex; align-items: center; gap: .55rem; width: 100%; padding: .5rem .45rem; border-radius: 10px; font-size: 12.5px; font-weight: 600; color: ${INK_SOFT}; transition: background .15s ease; min-height: 38px; }
  @media (hover: hover) and (pointer: fine) { .est-step:hover:not(:disabled) { background: color-mix(in srgb, var(--est-ink) 4%, transparent); } }
  .est-step:disabled { opacity: .4; cursor: not-allowed; }
  .est-step b { width: 22px; height: 22px; border-radius: 99px; display: grid; place-items: center; font-size: 11px; background: ${SURFACE_2}; border: 1px solid ${BORDER}; color: ${MUTED_FG}; transition: background .2s ease, color .2s ease; }
  .est-step.is-done b { background: rgba(25,158,112,.18); color: var(--est-good-ink); border-color: rgba(52,211,153,.4); }
  .est-step.is-on { color: ${INK}; background: color-mix(in srgb, var(--est-safety) 8%, transparent); }
  .est-step.is-on b { background: ${SAFETY}; color: #1A1400; border-color: ${SAFETY}; }
  .est-substeps { display: grid; gap: .1rem; margin: .1rem 0 .2rem; padding: .35rem .3rem .35rem 0; margin-inline-start: .85rem; border-inline-start: 1px dashed ${BORDER}; padding-inline-start: .55rem; }
  .est-substeps-cap { font-size: 10.5px; font-weight: 700; color: ${MUTED_FG}; padding: .1rem .3rem .2rem; }
  .est-sub { display: flex; align-items: center; gap: .5rem; width: 100%; min-height: 34px; padding: .35rem .45rem; border-radius: 9px; font-size: 12px; font-weight: 600; color: ${INK_SOFT}; transition: background .15s ease, color .15s ease, transform .14s var(--ease); }
  @media (hover: hover) and (pointer: fine) { .est-sub:hover:not(:disabled) { background: color-mix(in srgb, var(--est-ink) 4%, transparent); } }
  .est-sub:disabled { opacity: .4; cursor: not-allowed; }
  .est-sub.is-on { color: ${INK}; background: color-mix(in srgb, var(--est-safety) 10%, transparent); }
  .est-sub.is-done .opacity-70 { color: var(--est-good-ink); opacity: 1; }
  .est-sub:active:not(:disabled) { transform: scale(.97); }
  .est-rail-live { margin-top: auto; display: grid; gap: .2rem; padding: .85rem .9rem; border-radius: 16px; background: linear-gradient(160deg, color-mix(in srgb, var(--est-safety) 12%, transparent), color-mix(in srgb, var(--est-safety) 2%, transparent)); border: 1px solid color-mix(in srgb, var(--est-safety) 28%, transparent); }
  .est-rail-live b { font-size: 1.35rem; color: ${SAFETY_INK}; line-height: 1.2; }
  .est-rail-live b small { font-size: 11px; color: ${INK_SOFT}; font-family: Vazirmatn, sans-serif; }
  .est-dot { width: 6px; height: 6px; border-radius: 99px; background: #22c55e; display: inline-block; }
  .est-main { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .est-top { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding: .6rem 1rem; border-bottom: 1px solid ${BORDER}; background: var(--est-glass); backdrop-filter: blur(10px); }
  @media (max-width: 640px) { .est-top { flex-wrap: wrap; } .est-top > div:first-child { flex: 1 1 100%; } }
  .est-view { flex: 1; min-height: 0; overflow: hidden; }
  .est-bottom { display: flex; justify-content: space-around; gap: .25rem; padding: .35rem .5rem calc(.35rem + env(safe-area-inset-bottom)); border-top: 1px solid ${BORDER}; background: var(--est-glass); backdrop-filter: blur(10px); }
  .est-bottom button { flex: 1; display: grid; justify-items: center; gap: .1rem; padding: .35rem 0; min-height: 48px; font-size: 10.5px; font-weight: 600; color: ${MUTED_FG}; border-radius: 10px; transition: color .15s ease; }
  .est-bottom button.is-on { color: ${SAFETY_INK}; }
  @media (min-width: 1024px) { .est-bottom { display: none; } }
  .est-page-in { animation: est-page-in .24s var(--ease) both; }
  .est-railbtn, .est-step, .est-bottom button { transition-property: background, color, transform; }
  .est-railbtn:active, .est-step:active:not(:disabled), .est-bottom button:active { transform: scale(.97); }
  @media (prefers-reduced-motion: reduce) { .est-railbtn:active, .est-step:active, .est-bottom button:active { transform: none; } }
  @keyframes est-page-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .est-page-in { animation: none; } }
`
