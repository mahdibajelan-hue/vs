import { useEffect, useMemo } from 'react'
import { BarChart3, Brain, FileText, GitCompare, Grid3x3, Layers, Loader2, Map as MapIcon, Route as RouteIcon, Settings2, Split, Waypoints } from 'lucide-react'
import { ModuleHeaderActions } from '../../components/common/ModuleHeaderActions'
import { NavScroller } from '../../components/common/NavScroller'
import { useRemembered } from '../../lib/navMemory'
import { useMasterDataStore } from '../masterdata/store/useMasterDataStore'
import { useRplStore } from './store/useRplStore'
import { DashboardPage } from './pages/DashboardPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { RoutesPage } from './pages/RoutesPage'
import { LayersPage } from './pages/LayersPage'
import './routeplanner.css'

type Tab = 'dash' | 'projects' | 'routes' | 'layers'
/** the ten sections of the module; only phase 1 is open — the rest say which phase brings them, nothing pretends */
const NAV: { key: Tab | string; label: string; icon: typeof MapIcon; phase?: number }[] = [
  { key: 'dash', label: 'داشبورد', icon: BarChart3 },
  { key: 'projects', label: 'تعریف پروژه', icon: Settings2 },
  { key: 'routes', label: 'مسیرهای اولیه', icon: RouteIcon },
  { key: 'layers', label: 'لایه‌ها', icon: Layers },
  { key: 'cross', label: 'تحلیل تقاطع‌ها', icon: Split, phase: 2 },
  { key: 'reports', label: 'گزارش‌ها', icon: FileText, phase: 2 },
  { key: 'cost', label: 'سطح هزینه', icon: Grid3x3, phase: 3 },
  { key: 'alt', label: 'مسیرهای جایگزین', icon: Waypoints, phase: 3 },
  { key: 'compare', label: 'مقایسهٔ گزینه‌ها', icon: GitCompare, phase: 3 },
  { key: 'ai', label: 'دستیار هوشمند', icon: Brain, phase: 4 },
]

/**
 * «مسیریابی هوشمند خطوط لوله» — phase 1: route-planning projects, route files (KMZ / KML / GeoJSON / GPX) kept as
 * immutable versions with their geodesic length, check and turning points, the map, the elevation profile, exports.
 * The calculations are in lib/routeCore (tested against GeographicLib and PostGIS).
 */
export function RoutePlannerApp({ onExitToHub }: { onExitToHub: () => void; onBackToRadar?: () => void }) {
  const st = useRplStore()
  const [tab, setTab] = useRemembered<Tab>('tab', 'dash', (v) => typeof v === 'string' && ['dash', 'projects', 'routes', 'layers'].includes(v as string), 'tab')
  const [projectId, setProjectId] = useRemembered<string | null>('project', null, (v) => v === null || typeof v === 'string')
  useEffect(() => { if (!st.loaded) void st.load() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [])
  useEffect(() => { if (!useMasterDataStore.getState().loaded) void useMasterDataStore.getState().fetchAll() }, [])
  const project = useMemo(() => st.projects.find((p) => p.id === projectId) ?? null, [st.projects, projectId])
  useEffect(() => { if (st.loaded && projectId && !project) setProjectId(null) }, [st.loaded, projectId, project, setProjectId])
  const open = (id: string, t: Tab) => { setProjectId(id); setTab(t) }

  return (
    <div className="rpl" dir="rtl">
      <header className="rpl-top">
        <div className="rpl-brand">
          <span className="rpl-brand-ico"><RouteIcon size={18} /></span>
          <span><b>مسیریابی هوشمند خطوط لوله</b><small>{project ? project.name : 'فاز اول — مسیرهای اولیه، نقشه و پروفیل'}</small></span>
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
      <NavScroller label="بخش‌ها"><nav className="rpl-tabs" aria-label="بخش‌ها">
        {NAV.map(({ key, label, icon: I, phase }) => phase
          ? <span key={key} className="rpl-tab is-later" title={`این بخش در فاز ${phase} ساخته می‌شود`}><I size={15} aria-hidden />{label}<em>فاز {phase}</em></span>
          : <button key={key} type="button" className={`rpl-tab ${tab === key ? 'is-on' : ''}`} onClick={() => setTab(key as Tab)}><I size={15} aria-hidden />{label}</button>)}
      </nav></NavScroller>
      <main className="rpl-main">
        {st.loading && !st.loaded ? <p className="rpl-hint"><Loader2 size={16} className="animate-spin" /> در حال بارگذاری…</p>
          : st.error ? <div className="rpl-empty"><b>اطلاعات ماژول خوانده نشد</b><p>{st.error}</p><button type="button" className="rpl-btn" onClick={() => void st.load()}>تلاش دوباره</button></div>
          : !st.perm.view ? <div className="rpl-empty"><b>به این ماژول دسترسی ندارید</b><p>مدیر سامانه باید در «مدیریت کاربران» یکی از نقش‌های «کارشناس مسیریابی خط لوله» یا «مدیر مسیریابی خط لوله» را به شما بدهد.</p></div>
          : tab === 'dash' ? <DashboardPage onOpen={open} onNew={() => { setProjectId(null); setTab('projects') }} />
          : tab === 'projects' ? <ProjectsPage project={project} onSelect={setProjectId} onRoutes={(id) => open(id, 'routes')} />
          : tab === 'routes' ? <RoutesPage project={project} onPickProject={setProjectId} />
          : <LayersPage project={project} />}
      </main>
    </div>
  )
}
