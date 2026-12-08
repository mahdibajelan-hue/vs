import { useEffect, useMemo } from 'react'
import { BarChart3, Brain, Calculator, FileText, GitCompare, Layers, Loader2, Map as MapIcon, Route as RouteIcon, ScanSearch, Settings2, Waypoints } from 'lucide-react'
import { ModuleHeaderActions } from '../../components/common/ModuleHeaderActions'
import { NavScroller } from '../../components/common/NavScroller'
import { useRemembered } from '../../lib/navMemory'
import { useMasterDataStore } from '../masterdata/store/useMasterDataStore'
import { useRplStore } from './store/useRplStore'
import { DashboardPage } from './pages/DashboardPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { RoutesPage } from './pages/RoutesPage'
import { LayersPage } from './pages/LayersPage'
import { AnalysisPage } from './pages/AnalysisPage'
import { AlternativesPage } from './pages/AlternativesPage'
import { CostPage } from './pages/CostPage'
import { ComparePage } from './pages/ComparePage'
import { AssistantPage } from './pages/AssistantPage'
import { ReportPage } from './pages/ReportPage'
import './routeplanner.css'

type Tab = 'dash' | 'projects' | 'routes' | 'layers' | 'analysis' | 'alt' | 'cost' | 'compare' | 'ai' | 'report'
const TABS: Tab[] = ['dash', 'projects', 'routes', 'layers', 'analysis', 'alt', 'cost', 'compare', 'ai', 'report']
/** the sections of the module, in the order of the work */
const NAV: { key: Tab; label: string; icon: typeof MapIcon }[] = [
  { key: 'dash', label: 'داشبورد', icon: BarChart3 },
  { key: 'projects', label: 'تعریف پروژه', icon: Settings2 },
  { key: 'routes', label: 'مسیرهای اولیه', icon: RouteIcon },
  { key: 'layers', label: 'لایه‌های مکانی', icon: Layers },
  { key: 'analysis', label: 'تحلیل مکانی و ریسک', icon: ScanSearch },
  { key: 'alt', label: 'مسیرهای جایگزین', icon: Waypoints },
  { key: 'cost', label: 'برآورد هزینه', icon: Calculator },
  { key: 'compare', label: 'مقایسه و بهینه‌سازی', icon: GitCompare },
  { key: 'ai', label: 'دستیار هوشمند', icon: Brain },
  { key: 'report', label: 'گزارش توجیهی', icon: FileText },
]

/**
 * «مسیریابی هوشمند خطوط لوله»: projects and route files kept as immutable versions (phase 1); spatial layers, elevation
 * models, crossings / terrain / critical points (phase 2); risk, least-cost alternatives, cost and multi-criteria
 * comparison (phase 3); the data-grounded assistant, scenarios, the justification report and exports (phase 4).
 * The calculations are in lib/ (pure, tested); PostGIS does the spatial analysis on the server.
 */
export function RoutePlannerApp({ onExitToHub }: { onExitToHub: () => void; onBackToRadar?: () => void }) {
  const st = useRplStore()
  const [tab, setTab] = useRemembered<Tab>('tab', 'dash', (v) => typeof v === 'string' && TABS.includes(v as Tab), 'tab')
  const [projectId, setProjectId] = useRemembered<string | null>('project', null, (v) => v === null || typeof v === 'string')
  useEffect(() => { if (!st.loaded) void st.load() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [])
  useEffect(() => { if (!useMasterDataStore.getState().loaded) void useMasterDataStore.getState().fetchAll() }, [])
  const project = useMemo(() => st.projects.find((p) => p.id === projectId) ?? null, [st.projects, projectId])
  useEffect(() => { if (st.loaded && projectId && !project) setProjectId(null) }, [st.loaded, projectId, project, setProjectId])
  const open = (id: string, t: Tab) => { setProjectId(id); setTab(t) }

  return (
    <div className="rpl" dir="rtl">
      <header className="rpl-top rpl-noprint">
        <div className="rpl-brand">
          <span className="rpl-brand-ico"><RouteIcon size={18} /></span>
          <span><b>مسیریابی هوشمند خطوط لوله</b><small>{project ? project.name : 'مسیرها، تحلیل مکانی، ریسک، گزینه‌ها و گزارش توجیهی'}</small></span>
        </div>
        <div className="rpl-top-end">
          {st.projects.length > 0 && (
            <select className="rpl-input rpl-proj-pick" value={projectId ?? ''} onChange={(e) => setProjectId(e.target.value || null)} aria-label="پروژهٔ مسیریابی">
              <option value="">همهٔ پروژه‌ها</option>
              {st.projects.map((p) => <option key={p.id} value={p.id}>{p.name}{p.is_demo ? ' (آزمایشی)' : ''}</option>)}
            </select>
          )}
          <ModuleHeaderActions onExitToHub={onExitToHub} hideModuleHome />
        </div>
      </header>
      <NavScroller label="بخش‌ها"><nav className="rpl-tabs rpl-noprint" aria-label="بخش‌ها">
        {NAV.map(({ key, label, icon: I }) => <button key={key} type="button" className={`rpl-tab ${tab === key ? 'is-on' : ''}`} onClick={() => setTab(key)}><I size={15} aria-hidden />{label}</button>)}
      </nav></NavScroller>
      <main className="rpl-main">
        {st.loading && !st.loaded ? <p className="rpl-hint"><Loader2 size={16} className="animate-spin" /> در حال بارگذاری…</p>
          : st.error ? <div className="rpl-empty"><b>اطلاعات ماژول خوانده نشد</b><p>{st.error}</p><button type="button" className="rpl-btn" onClick={() => void st.load()}>تلاش دوباره</button></div>
          : !st.perm.view ? <div className="rpl-empty"><b>به این ماژول دسترسی ندارید</b><p>مدیر سامانه باید در «مدیریت کاربران» یکی از نقش‌های «کارشناس مسیریابی خط لوله» یا «مدیر مسیریابی خط لوله» را به شما بدهد.</p></div>
          : tab === 'dash' ? <DashboardPage onOpen={open} onNew={() => { setProjectId(null); setTab('projects') }} />
          : tab === 'projects' ? <ProjectsPage project={project} onSelect={setProjectId} onRoutes={(id) => open(id, 'routes')} />
          : tab === 'routes' ? <RoutesPage project={project} onPickProject={setProjectId} />
          : tab === 'layers' ? <LayersPage project={project} />
          : tab === 'analysis' ? <AnalysisPage project={project} />
          : tab === 'alt' ? <AlternativesPage project={project} />
          : tab === 'cost' ? <CostPage project={project} />
          : tab === 'compare' ? <ComparePage project={project} />
          : tab === 'ai' ? <AssistantPage project={project} />
          : <ReportPage project={project} />}
      </main>
    </div>
  )
}
