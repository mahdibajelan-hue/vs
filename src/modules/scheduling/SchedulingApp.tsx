import { Suspense, lazy, useEffect, useState } from 'react'
import { ChartGantt, Orbit, CalendarClock, Dices, PencilRuler, Scale, Stethoscope, Gauge, GitCompare, Link2, Loader2, TrendingUp, Upload, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useMasterDataStore } from '../masterdata/store/useMasterDataStore'
import { useProjectContextStore } from '../../store/useProjectContextStore'
import { StorageErrorBanner } from '../../components/Layout/StorageErrorBanner'
import { ModuleHeaderActions } from '../../components/common/ModuleHeaderActions'
import { ErrorBoundary } from '../../components/common/ErrorBoundary'
import '../issues/issues.css'
import '../finance/finance-dashboard.css'
import '../material/material-control.css'
import '../execution/execution.css'
import { useExecutionStore } from '../execution/store/useExecutionStore'
import { useRemembered } from '../../lib/navMemory'
import { NavScroller } from '../../components/common/NavScroller'
import { useDesktop } from '../../components/Auth/launchpad/home/useDesktop'

export const SCHEDULING_ACCENT = '#0ea5a4'
export type SchTab = 'dash' | 'health' | 'lifeplan' | 'import' | 'versions' | 'gantt' | 'analysis' | 'links' | 'delay' | 'resources' | 'edit' | 'risk'
const NAV: { id: SchTab; label: string; icon: LucideIcon; color: string }[] = [
  { id: 'dash', label: 'داشبورد برنامه', icon: Gauge, color: '#0ea5a4' },
  { id: 'health', label: 'سلامت و منحنی S', icon: Stethoscope, color: '#22c55e' },
  { id: 'lifeplan', label: 'مستر پلن چرخه عمر پروژه', icon: Orbit, color: '#3b82f6' },
  { id: 'import', label: 'ورود برنامه', icon: Upload, color: '#6366f1' },
  { id: 'versions', label: 'نسخه‌ها و خط مبنا', icon: GitCompare, color: '#8b5cf6' },
  { id: 'gantt', label: 'گانت', icon: ChartGantt, color: '#0ea5e9' },
  { id: 'analysis', label: 'تحلیل انحراف', icon: TrendingUp, color: '#f97316' },
  { id: 'links', label: 'اتصال‌ها و آمادگی', icon: Link2, color: '#14b8a6' },
  { id: 'delay', label: 'تحلیل تاخیرات', icon: Scale, color: '#ef4444' },
  { id: 'resources', label: 'منابع و هیستوگرام', icon: Users, color: '#06b6d4' },
  { id: 'edit', label: 'ویرایش برنامه', icon: PencilRuler, color: '#f59e0b' },
  { id: 'risk', label: 'تحلیل کمی (ماژول ریسک)', icon: Dices, color: '#ec4899' },
]
const SchPage = lazy(() => import('./pages/SchPage').then((m) => ({ default: m.SchPage })))
const SchDesk = lazy(() => import('./desk/SchDesk').then((m) => ({ default: m.SchDesk })))
const LifecycleMasterPlan = lazy(() => import('./pages/LifecycleMasterPlan').then((m) => ({ default: m.LifecycleMasterPlan })))

/**
 * «برنامه‌ریزی و کنترل زمان پروژه» — the project's schedule: import from Excel / Primavera P6, versions and the approved baseline, critical path and forecast,
 * deviation from the baseline, links to execution / engineering / supply / risk / issues, and quantitative (Monte Carlo) risk analysis.
 * Its own tables are sch_*; execution, engineering, material, risk and issues stay the owners of their data and are only read.
 */
export function SchedulingApp({ onExitToHub, onBackToRadar }: { onExitToHub: () => void; onBackToRadar: () => void }) {
  const projects = useMasterDataStore((s) => s.projects)
  const mdLoaded = useMasterDataStore((s) => s.loaded)
  const fetchMasterData = useMasterDataStore((s) => s.fetchAll)
  const exLoaded = useExecutionStore((s) => s.coreLoaded)
  const fetchEx = useExecutionStore((s) => s.fetchAll)
  const contextProjectId = useProjectContextStore((s) => s.projectId)
  // the shared inbox opens a waiting item here: it leaves the target tab / project in sessionStorage (read once)
  const [opened] = useState(() => { try { const t = sessionStorage.getItem('sch.openTab'), p = sessionStorage.getItem('sch.openProject'); sessionStorage.removeItem('sch.openTab'); sessionStorage.removeItem('sch.openProject'); return { tab: t as SchTab | null, project: p } } catch { return { tab: null, project: null } } })
  const [tab, setTab] = useRemembered<SchTab>('tab', opened.tab && NAV.some((n) => n.id === opened.tab) ? opened.tab : 'dash', (v) => typeof v === 'string' && NAV.some((x) => x.id === v), 'tab')
  const [projectId, setProjectId] = useRemembered<string | null>('projectId', null, (v) => v === null || typeof v === 'string', 'p')
  const [locked, setLocked] = useState(false)

  useEffect(() => {
    if (!mdLoaded) fetchMasterData()
    if (!exLoaded) void fetchEx({ lite: true }) // the schedule reads only progress, stoppages and resources from execution
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!projects.length) return
    if (contextProjectId && projects.some((p) => p.id === contextProjectId) && !opened.project) { if (projectId !== contextProjectId) setProjectId(contextProjectId); setLocked(true); return }
    if (projectId && projects.some((p) => p.id === projectId)) return
    if (opened.project && projects.some((p) => p.id === opened.project)) setProjectId(opened.project)
    else setProjectId(projects[0].id)
  }, [projects, projectId, contextProjectId])
  // only the project list gates the page; the other modules' data keeps loading in the background (the page says so while it is incomplete)
  const loading = !mdLoaded
  const desktop = useDesktop(), name = projects.find((p) => p.id === projectId)?.officialName ?? ''

  if (desktop && (loading || (projects.length > 0 && !projectId))) return null
  if (desktop && projectId) return (
    <Suspense fallback={null}>
      <SchDesk key={projectId} projectId={projectId} project={name} nav={NAV} tab={tab} go={setTab} actions={<ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} />}
        picker={!locked && projects.length > 0 ? <select className="sup-select" value={projectId ?? ''} onChange={(e) => setProjectId(e.target.value || null)} aria-label="پروژه">{projects.map((p) => <option key={p.id} value={p.id}>{p.officialName}</option>)}</select> : undefined}
        />
    </Suspense>
  )
  return (
    <div className="im-root fn-root mt-root ex-root" dir="rtl" style={{ ['--im-accent' as string]: SCHEDULING_ACCENT }}>
      <header className="im-head no-print">
        <div className="im-head-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
            <span className="im-logo" aria-hidden style={{ background: 'linear-gradient(135deg, #2dd4bf, #0ea5a4 70%, #115e59)', boxShadow: '0 10px 22px -10px #0ea5a4, inset 0 1px 0 rgba(255,255,255,.35)' }}><CalendarClock size={22} /></span>
            <div style={{ minWidth: 0, lineHeight: 1.3 }}>
              <h1 className="im-head-title">برنامه‌ریزی و کنترل زمان پروژه</h1>
              <p className="im-head-eyebrow">Project Scheduling &amp; Time Control</p>
            </div>
          </div>
          <div className="im-actions" style={{ minWidth: 0 }}>
            {projects.length > 0 && (locked
              ? <span className="im-select-pill" style={{ pointerEvents: 'none' }} title={projects.find((p) => p.id === projectId)?.officialName}>{projects.find((p) => p.id === projectId)?.officialName}</span>
              : <select className="im-select-pill" value={projectId ?? ''} onChange={(e) => setProjectId(e.target.value || null)} aria-label="پروژه">{projects.map((p) => <option key={p.id} value={p.id}>{p.officialName}</option>)}</select>)}
            <ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} />
          </div>
        </div>
        <NavScroller label="بخش‌های برنامه‌ریزی و کنترل زمان"><nav className="im-nav" role="tablist" aria-label="بخش‌های برنامه‌ریزی و کنترل زمان">
          {NAV.map((n) => (
            <button key={n.id} role="tab" aria-selected={tab === n.id} className="im-nav-tab" style={{ ['--c' as string]: n.color }} onClick={() => setTab(n.id)}><n.icon size={15} aria-hidden />{n.label}</button>
          ))}
        </nav></NavScroller>
      </header>
      <StorageErrorBanner />
      <main className="im-main" id="im-main">
        {loading ? (
          <div className="im-page" style={{ display: 'grid', gap: 12 }}>
            <div className="im-skeleton" style={{ height: 150, borderRadius: 22 }} />
            <div style={{ display: 'flex', justifyContent: 'center' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--im-accent)' }} aria-label="در حال بارگذاری" /></div>
          </div>
        ) : !projectId ? (
          <div className="im-page"><div className="im-card im-empty">{projects.length === 0 ? 'ابتدا از «اطلاعات پایه» یک پروژه تعریف کنید.' : 'یک پروژه را از بالای صفحه انتخاب کنید.'}</div></div>
        ) : (
          <div className="im-page" key={`${tab}:${projectId}`}>
            <ErrorBoundary area="برنامه‌ریزی و کنترل زمان"><Suspense fallback={<div className="im-skeleton" style={{ height: 240 }} />}>{tab === 'lifeplan' ? <LifecycleMasterPlan projectId={projectId} /> : <SchPage projectId={projectId} tab={tab as Exclude<SchTab, 'lifeplan'>} go={setTab} />}</Suspense></ErrorBoundary>
          </div>
        )}
      </main>
    </div>
  )
}
