import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { FileText, Gauge, Link2, ListChecks, Loader2, Lock, Printer, Receipt, Send, Settings2, ShieldAlert, ShieldCheck, FileStack } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useMasterDataStore } from '../masterdata/store/useMasterDataStore'
import { useProjectContextStore } from '../../store/useProjectContextStore'
import { StorageErrorBanner } from '../../components/Layout/StorageErrorBanner'
import { ModuleHeaderActions } from '../../components/common/ModuleHeaderActions'
import '../issues/issues.css'
import '../finance/finance-dashboard.css'
import '../material/material-control.css'
import '../execution/execution.css'
import { useExecutionStore } from '../execution/store/useExecutionStore'
import { useEpcStore } from '../execution/store/useEpcStore'
import { lensOf, say } from './lib/roles'
import { useBdStore } from '../basicdesign/useBdStore'
import { dayCounter, forLens, ruleOf, workRows } from '../basicdesign/turnCore'
import { afdTurn, needsAfd, officialDocs } from '../execution/epcTypes'
import { ErrorBoundary } from '../../components/common/ErrorBoundary'
import { useAuthStore } from '../../store/useAuthStore'
import { todayTehran } from '../../lib/today'
import { useRemembered } from '../../lib/navMemory'
import { IcDetailDesign, IcEngineering, type NavIcon } from '../../components/Auth/radar/industryIcons'
import { NavScroller } from '../../components/common/NavScroller'
import { useDesktop } from '../../components/Auth/launchpad/home/useDesktop'
import { useModuleStore } from '../../store/useModuleStore'
import { EngStreamCtx } from './lib/stream'
import type { EngStream } from '../execution/epcTypes'
import { setStream } from '../basicdesign/words'

export const ENGINEERING_ACCENT = '#6366f1'
/** how each register presents itself: the detailed engineering module and its twin «مدیریت طراحی پایه» */
const LOOK: Record<EngStream, { title: string; eyebrow: string; accent: string; logo: string; dash: string; area: string; icon: NavIcon }> = {
  detail: { title: 'مدیریت مهندسی و طراحی تفصیلی', eyebrow: 'Engineering & Detailed Design Management · AFC', accent: ENGINEERING_ACCENT, logo: 'linear-gradient(135deg, #818cf8, #6366f1 70%, #3730a3)', dash: 'داشبورد مهندسی', area: 'مهندسی و طراحی تفصیلی', icon: IcDetailDesign },
  basic: { title: 'مدیریت طراحی پایه', eyebrow: 'Basic Design Management · AFD', accent: '#0d9488', logo: 'linear-gradient(135deg, #5eead4, #0d9488 70%, #115e59)', dash: 'داشبورد طراحی پایه', area: 'طراحی پایه', icon: IcEngineering },
}
type Tab = 'dash' | 'my' | 'register' | 'links' | 'impact' | 'transmittals' | 'validity' | 'freeze' | 'contract' | 'statements' | 'reports' | 'settings'
/** `only`: a section of one register — readiness for execution belongs to detailed engineering, the consultant's contract to basic design */
const NAV: { id: Tab; label: string; icon: LucideIcon; color: string; only?: EngStream }[] = [
  { id: 'dash', label: 'داشبورد مهندسی', icon: Gauge, color: '#6366f1' },
  { id: 'my', label: 'کارهای من', icon: ListChecks, color: '#ec4899' },
  { id: 'register', label: 'فهرست مدارک', icon: FileStack, color: '#0ea5e9' },
  { id: 'links', label: 'بسته‌های کاری', icon: Link2, color: '#14b8a6', only: 'detail' },
  { id: 'impact', label: 'شش هفتهٔ آینده', icon: ShieldCheck, color: '#f97316', only: 'detail' },
  { id: 'transmittals', label: 'ترانسمیتال', icon: Send, color: '#8b5cf6' },
  { id: 'validity', label: 'اعتبار فنی', icon: ShieldAlert, color: '#eab308' },
  { id: 'freeze', label: 'تثبیت طراحی', icon: Lock, color: '#0d9488' },
  { id: 'contract', label: 'قرارداد', icon: FileText, color: '#14b8a6', only: 'basic' },
  { id: 'statements', label: 'صورت‌وضعیت', icon: Receipt, color: '#f97316', only: 'basic' },
  { id: 'reports', label: 'گزارش‌های مهندسی', icon: Printer, color: '#22c55e' },
  { id: 'settings', label: 'تنظیمات', icon: Settings2, color: '#94a3b8' },
]
const DesignDesk = lazy(() => import('./desk/DesignDesk').then((m) => ({ default: m.DesignDesk }))) as typeof import('./desk/DesignDesk').DesignDesk
const EngPage = lazy(() => import('./pages/EngPage').then((m) => ({ default: m.EngPage })))

/**
 * «مدیریت مهندسی و طراحی تفصیلی» — the document register, weighted engineering progress, the work packages and the documents each
 * waits for, the six weeks ahead, with the circulation it shares with basic design: list approval, transmittals, comments,
 * technical validity and the design freeze. Here the contractor makes and the supervision consultant reviews; the employer gives opinions now and
 * then and never holds a document. The statements of engineering are made in the statements module, with those of procurement and construction.
 * Activities, baselines and productivity inputs are read from the execution module; the readiness result flows back into its engine.
 */
export function EngineeringApp({ onExitToHub, onBackToRadar, stream = 'detail' }: { onExitToHub: () => void; onBackToRadar: () => void; stream?: EngStream }) {
  setStream(stream) // the shared pages of the circulation read which register they are in
  const look = LOOK[stream]
  const projects = useMasterDataStore((s) => s.projects)
  const mdLoaded = useMasterDataStore((s) => s.loaded)
  const fetchMasterData = useMasterDataStore((s) => s.fetchAll)
  const exLoaded = useExecutionStore((s) => s.loaded)
  const fetchEx = useExecutionStore((s) => s.fetchAll)
  const contextProjectId = useProjectContextStore((s) => s.projectId)
  const operatorOnly = useBdStore((s) => s.operatorOnly && s.stream === 'basic') && stream === 'basic' // the operator's own person has no part in the consultant's money
  const nav = NAV.filter((x) => (!x.only || x.only === stream) && !(operatorOnly && (x.id === 'contract' || x.id === 'statements')))
  const [tab, setTab] = useRemembered<Tab>('tab', () => { const t = useModuleStore.getState().takeEntryTab(); return nav.some((x) => x.id === t) ? (t as Tab) : 'dash' }, (v) => typeof v === 'string' && nav.some((x) => x.id === v), 'tab')
  const [projectId, setProjectId] = useRemembered<string | null>('projectId', null, (v) => v === null || typeof v === 'string', 'p')
  const [locked, setLocked] = useState(false)

  useEffect(() => {
    if (!mdLoaded) fetchMasterData()
    if (!exLoaded) void fetchEx()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!projects.length) return
    // inside a project (radar): that project, fixed; otherwise the remembered choice while it is still in the list
    if (contextProjectId && projects.some((p) => p.id === contextProjectId)) { if (projectId !== contextProjectId) setProjectId(contextProjectId); setLocked(true); return }
    if (projectId && projects.some((p) => p.id === projectId)) return
    setProjectId(projects[0].id)
  }, [projects, projectId, contextProjectId])
  const loading = !mdLoaded || !exLoaded
  const engDocs = useEpcStore((s) => (stream === 'basic' ? s.basicDocs : s.engDocs))
  const exRoles = useExecutionStore((s) => s.roles), exSettings = useExecutionStore((s) => s.settings(projectId ?? ''))
  const isAdmin = useAuthStore((s) => !!s.profile?.isAdmin)
  const uid = useAuthStore((s) => s.profile?.id)
  const myCount = useMemo(() => {
    if (!projectId) return 0
    const mine = exRoles.filter((r) => r.projectId === projectId && r.userId === uid && r.active).map((r) => r.role)
    const lens = isAdmin ? 'manager' : lensOf(mine, stream), docs = engDocs.filter((d) => d.projectId === projectId)
    const { rule, lim } = ruleOf(exSettings), rows = workRows(officialDocs(docs), todayTehran(), dayCounter(rule), lim, () => null)
    return forLens(rows, lens).length + docs.filter((d) => needsAfd(d) && (lens === 'manager' || lens === (afdTurn(d) === 'reviewer' ? 'consultant' : 'contractor'))).length
  }, [exRoles, uid, engDocs, projectId, isAdmin, stream, exSettings])

  const name = projects.find((p) => p.id === projectId)?.officialName ?? ''
  const page = (sub: Tab) => projectId && <ErrorBoundary area={look.area}><Suspense fallback={<div className="im-skeleton" style={{ height: 240 }} />}><EngStreamCtx.Provider value={stream}><EngPage projectId={projectId} sub={sub} onGo={(t) => setTab(t as Tab)} /></EngStreamCtx.Provider></Suspense></ErrorBoundary>
  const desktop = useDesktop()
  if (desktop) {
    const inner = <div className="im-root fn-root mt-root ex-root" dir="rtl" style={{ ['--im-accent' as string]: look.accent }}><div className="im-page" key={`${tab}:${projectId}`}>{!loading && page(tab)}</div></div>
    return (
      <Suspense fallback={null}>
        <DesignDesk stream={stream} projectId={projectId ?? ''} project={name} icon={look.icon as LucideIcon} title={look.title} nav={nav.map((n) => ({ id: n.id, label: n.id === 'dash' ? look.dash : say(stream, n.label) }))} tab={tab} my={myCount} go={setTab}
          picker={!locked && projects.length > 0 ? <select className="sup-select" value={projectId ?? ''} onChange={(e) => setProjectId(e.target.value || null)} aria-label="پروژه">{projects.map((p) => <option key={p.id} value={p.id}>{p.officialName}</option>)}</select> : undefined}
          wait={loading} message={!loading && !projectId ? (projects.length === 0 ? 'ابتدا از «اطلاعات پایه» یک پروژه تعریف کنید.' : 'یک پروژه را از بالای صفحه انتخاب کنید.') : null}
          actions={<ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} hideModuleHome />} charts={inner}>{inner}</DesignDesk>
      </Suspense>
    )
  }

  return (
    <div className="im-root fn-root mt-root ex-root" dir="rtl" style={{ ['--im-accent' as string]: look.accent }}>
      <header className="im-head no-print">
        <div className="im-head-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
            <span className="im-logo" aria-hidden style={{ background: look.logo, boxShadow: `0 10px 22px -10px ${look.accent}, inset 0 1px 0 rgba(255,255,255,.35)` }}><look.icon size={22} /></span>
            <div style={{ minWidth: 0, lineHeight: 1.3 }}>
              <h1 className="im-head-title">{look.title}</h1>
              <p className="im-head-eyebrow">{look.eyebrow}</p>
            </div>
          </div>
          <div className="im-actions" style={{ minWidth: 0 }}>
            {projects.length > 0 && (locked
              ? <span className="im-select-pill" style={{ pointerEvents: 'none' }} title={projects.find((p) => p.id === projectId)?.officialName}>{projects.find((p) => p.id === projectId)?.officialName}</span>
              : <select className="im-select-pill" value={projectId ?? ''} onChange={(e) => setProjectId(e.target.value || null)} aria-label="پروژه">{projects.map((p) => <option key={p.id} value={p.id}>{p.officialName}</option>)}</select>)}
            <ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} />
          </div>
        </div>
        <NavScroller label={`بخش‌های ${look.area}`}><nav className="im-nav" role="tablist" aria-label={`بخش‌های ${look.area}`}>
          {nav.map((n) => (
            <button key={n.id} role="tab" aria-selected={tab === n.id} className="im-nav-tab" style={{ ['--c' as string]: n.color }} onClick={() => setTab(n.id)}><n.icon size={15} aria-hidden />{n.id === 'dash' ? look.dash : say(stream, n.label)}{n.id === 'my' && myCount > 0 && <em className="im-nav-badge" style={{ fontStyle: 'normal', marginInlineStart: 4, background: '#ef4444', color: '#fff', borderRadius: 99, padding: '0 6px', fontSize: 10.5 }}>{myCount.toLocaleString('fa-IR')}</em>}</button>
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
            {page(tab)}
          </div>
        )}
      </main>
    </div>
  )
}
