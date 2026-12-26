import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { FileBarChart2, Flame, Gauge, GitCompareArrows, ListChecks, Loader2, PackageCheck, Settings2, ShieldCheck, ShoppingCart, Truck, Warehouse } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useMasterDataStore } from '../masterdata/store/useMasterDataStore'
import { useProjectContextStore } from '../../store/useProjectContextStore'
import { StorageErrorBanner } from '../../components/Layout/StorageErrorBanner'
import { ModuleHeaderActions } from '../../components/common/ModuleHeaderActions'
import '../issues/issues.css'
import '../finance/finance-dashboard.css'
import './material-control.css'
import { useMaterialStore } from './store/useMaterialStore'
import { useMaterialControlStore } from './store/useMaterialControlStore'
import { useMaterialModel } from './lib/control/useMaterialModel'
import { Term } from './components/control/Term'
import { useMyTasks } from './lib/control/useMyTasks'
import { GuideWizard, HelpBox, shouldAutoGuide } from './components/control/GuideKit'
import { resetModuleScroll, revealTab } from '../../lib/revealTab'
import { useRemembered } from '../../lib/navMemory'
import { urlInit, useUrlBind } from '../../lib/urlState'
import { resolvePlace, SECTIONS, viewOf, type MatTab } from './lib/control/nav'
import { useDesktop } from '../../components/Auth/launchpad/home/useDesktop'
import { NavScroller } from '../../components/common/NavScroller'

const SupplyFrame = lazy(() => import('./supply/SupplyFrame').then((m) => ({ default: m.SupplyFrame })))
export const MATERIAL_ACCENT = '#f59e0b'

export type { MatTab } from './lib/control/nav'
const LOOK: Record<MatTab, [icon: LucideIcon, color: string]> = {
  dashboard: [Gauge, '#f59e0b'], myTasks: [ListChecks, '#38bdf8'], mto: [GitCompareArrows, '#6366f1'], packages: [ShoppingCart, '#0ea5e9'], make: [ShieldCheck, '#10b981'],
  receive: [Truck, '#f97316'], stock: [Warehouse, '#a855f7'], use: [Flame, '#ef4444'], reports: [FileBarChart2, '#94a3b8'], settings: [Settings2, '#64748b'],
}
const NAV = SECTIONS.map((s) => ({ ...s, icon: LOOK[s.id][0], color: LOOK[s.id][1] }))

type P = { projectId: string; sub: string; onGo: (t: MatTab, s?: string) => void; /** TrackPage: the order whose file opens first */ openId?: string | null; /** DashboardPage: only its charts, the figures stand above them */ bare?: boolean }
const L = <T extends Record<string, unknown>>(f: () => Promise<T>, k: keyof T) => lazy(() => f().then((m) => ({ default: m[k] as React.ComponentType<P> })))
const MyTasks = L(() => import('./pages/control/MyTasksPage'), 'MyTasksPage')
const Dashboard = L(() => import('./pages/control/DashboardPage'), 'DashboardPage')
const Bank = L(() => import('./pages/control/BankPage'), 'BankPage')
const Mto = L(() => import('./pages/control/MtoPage'), 'MtoPage')
const Packages = L(() => import('./pages/control/PackagesPage'), 'PackagesPage')
const Progress = L(() => import('./pages/control/ProgressPage'), 'ProgressPage')
const Stock = L(() => import('./pages/control/StockPage'), 'StockPage')
const Storage = L(() => import('./pages/control/StoragePage'), 'StoragePage')
const Count = L(() => import('./pages/control/CountPage'), 'CountPage')
const Consumption = L(() => import('./pages/control/ConsumptionPage'), 'ConsumptionPage')
const PipeReceipt = L(() => import('./pages/control/PipeReceiptPage'), 'PipeReceiptPage')
const Weld = L(() => import('./pages/control/WeldTablesPage'), 'WeldTablesPage')
const Balance = L(() => import('./pages/control/BalancePage'), 'BalancePage')
const Reports = L(() => import('./pages/control/ReportsPage'), 'ReportsPage')
const Settings = L(() => import('./pages/control/SettingsPage'), 'SettingsPage')
const Orders = L(() => import('./pages/control/SupplyChainPages'), 'OrdersPage')
const Track = L(() => import('./pages/control/TrackPage'), 'TrackPage')
const Inspection = L(() => import('./pages/control/InspectionPage'), 'InspectionPage')
const Shipping = L(() => import('./pages/control/SupplyChainPages'), 'ShippingPage')
const Release = L(() => import('./pages/control/SupplyChainPages'), 'ReleasePage')
const Dossiers = L(() => import('./pages/itp/DossiersPage'), 'DossiersPage')
const Templates = L(() => import('./pages/itp/TemplatesPage'), 'TemplatesPage')
const Inspectors = L(() => import('./pages/itp/InspectorsPage'), 'InspectorsPage')
const Film = L(() => import('./pages/control/FilmUsePage'), 'FilmUsePage')
const Receiving = L(() => import('./pages/control/ReceivingPage'), 'ReceivingPage')
const Requisitions = L(() => import('./pages/control/VoucherPage'), 'VoucherPage')
const Allocation = L(() => import('./pages/control/SupplyChainPages'), 'AllocationsPage')

/** «کنترل و تأمین کالا» — same shell and design system as the other project-management modules; the sections follow the order of the work, each with its few sub-views. */
export function MaterialApp({ onExitToHub, onBackToRadar }: { onExitToHub: () => void; onBackToRadar: () => void }) {
  const projects = useMasterDataStore((s) => s.projects)
  const mdLoaded = useMasterDataStore((s) => s.loaded)
  const fetchMasterData = useMasterDataStore((s) => s.fetchAll)
  const matLoaded = useMaterialStore((s) => s.loaded)
  const fetchMaterial = useMaterialStore((s) => s.fetchAll)
  const csLoaded = useMaterialControlStore((s) => s.loaded)
  const fetchControl = useMaterialControlStore((s) => s.fetchAll)
  const contextProjectId = useProjectContextStore((s) => s.projectId)
  const [tab, setTab] = useRemembered<MatTab>('tab', 'dashboard', (v) => typeof v === 'string' && NAV.some((x) => x.id === resolvePlace(v).tab), 'tab', (v) => resolvePlace(v, urlInit('sub')).tab as MatTab)
  const [subs, setSubs] = useRemembered<Partial<Record<MatTab, string>>>('subs', {}, (v) => !!v && typeof v === 'object', undefined, (v) => { const t = urlInit('tab'), to = t ? resolvePlace(t, urlInit('sub')) : null; return to?.sub ? { ...v, [to.tab]: to.sub } : v })
  const [projectId, setProjectId] = useRemembered<string | null>('projectId', null, (v) => v === null || typeof v === 'string', 'p')
  const [locked, setLocked] = useState(false)
  const [guide, setGuide] = useState(false)

  useEffect(() => {
    if (!mdLoaded) fetchMasterData()
    if (!matLoaded) fetchMaterial()
    if (!csLoaded) void fetchControl()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!projects.length) return
    // inside a project (radar): that project, fixed; otherwise the remembered choice while it is still in the list
    if (contextProjectId && projects.some((p) => p.id === contextProjectId)) { if (projectId !== contextProjectId) setProjectId(contextProjectId); setLocked(true); return }
    if (projectId && projects.some((p) => p.id === projectId)) return
    setProjectId(projects[0].id)
  }, [projects, projectId, contextProjectId])
  useEffect(() => { resetModuleScroll(); revealTab('.im-nav-tab[aria-selected="true"]') }, [tab, subs])

  const cur = useMemo(() => NAV.find((n) => n.id === tab) ?? NAV[0], [tab])
  // a remembered view that no longer exists opens the first one
  const sub = cur.subs ? (cur.subs.find((x) => x.id === subs[tab]) ?? cur.subs[0]).id : ''
  useUrlBind('sub', sub, (v, loc) => {
    const to = resolvePlace(loc.tab || tab, v) // the address may name a place that moved
    setTab(to.tab as MatTab)
    setSubs((x) => { const n = { ...x }; if (to.sub) n[to.tab as MatTab] = to.sub; else delete n[to.tab as MatTab]; return n })
  })
  const [order, setOrder] = useState<string | null>(null)
  const desktop = useDesktop()
  const go = (t: MatTab, s?: string) => { setOrder(null); const to = resolvePlace(t, s); setTab(to.tab as MatTab); if (to.sub) setSubs((x) => ({ ...x, [to.tab]: to.sub })) }
  const loading = !matLoaded || !mdLoaded || !csLoaded
  const model = useMaterialModel(projectId)
  const loadDesign = useMaterialControlStore((s) => s.loadDesign)
  useEffect(() => { if (projectId) void loadDesign(projectId) }, [projectId, loadDesign])
  const myTasks = useMyTasks(model, projectId)
  useEffect(() => { if (!loading && projectId && model.packages.length === 0 && model.materials.length === 0 && shouldAutoGuide(projectId)) setGuide(true) }, [loading, projectId]) // eslint-disable-line react-hooks/exhaustive-deps
  const goStr = (t: string, sub?: string) => go(t as MatTab, sub)
  const badge = (id: MatTab): number => (id === 'myTasks' ? myTasks.length : id === 'mto' ? model.discrepancies.filter((d) => d.status === 'open' || d.status === 'in_review').length : id === 'packages' ? model.track.orders.filter((o) => o.late > 0).length : 0)

  const body = (pid: string) => {
    const [view, vs] = viewOf(cur.id, sub)
    const p: P = { projectId: pid, sub: vs, onGo: go }
    switch (view) {
      case 'dashboard': return <Dashboard {...p} />
      case 'myTasks': return vs === 'inbox' ? <Progress {...p} /> : <MyTasks {...p} />
      case 'bank': return <Bank {...p} />
      case 'mto': return <Mto {...p} />
      case 'packages': return vs === 'orders' ? <Orders {...p} /> : <Packages {...p} />
      case 'track': return vs === 'inspections' ? <Inspection {...p} /> : vs === 'shipments' ? <Shipping {...p} /> : vs === 'receiving' ? <Receiving {...p} /> : vs === 'pipes' ? <PipeReceipt {...p} /> : <Track key={order ?? ''} {...p} openId={order} />
      case 'stock': return vs === 'storage' ? <Storage {...p} /> : vs === 'count' ? <Count {...p} /> : vs === 'allocation' ? <Allocation {...p} /> : vs === 'vouchers' ? <Requisitions {...p} /> : vs === 'usage' ? <Consumption {...p} /> : vs === 'weld' ? <Weld {...p} /> : <Stock {...p} />
      case 'progress': return vs === 'shortage' ? <Stock {...p} /> : vs === 'balance' ? <Balance {...p} /> : <Progress {...p} />
      case 'make': return vs === 'release' ? <Release {...p} /> : vs === 'templates' ? <Templates {...p} /> : vs === 'inspectors' ? <Inspectors {...p} /> : <Dossiers {...p} />
      case 'use': return <Film {...p} />
      case 'reports': return <Reports {...p} />
      case 'settings': return <Settings {...p} />
    }
  }
  const page = projectId && (
    <div className="im-page" key={`${tab}:${sub}:${projectId}`}>
      {cur.subs && (
        <div className="no-print" style={{ marginBottom: 14, overflowX: 'auto' }}>
          <div className="im-seg" role="tablist" aria-label="نماها">
            {cur.subs.map((s) => <button key={s.id} role="tab" aria-selected={sub === s.id} className={sub === s.id ? 'on' : ''} onClick={() => { setOrder(null); setSubs((x) => ({ ...x, [tab]: s.id })) }}>{s.term ? <Term k={s.term}>{s.label}</Term> : s.label}</button>)}
          </div>
        </div>
      )}
      <HelpBox tab={viewOf(cur.id, sub)[0]} sub={viewOf(cur.id, sub)[1]} onGo={goStr} />
      <Suspense fallback={<div className="im-skeleton" style={{ height: 240 }} />}>{desktop && cur.id === 'dashboard' ? <Dashboard projectId={projectId} sub={sub} onGo={go} bare /> : body(projectId)}</Suspense>
    </div>
  )
  const wizard = guide && projectId && <GuideWizard model={model} projectId={projectId} onGo={goStr} onClose={() => setGuide(false)} />
  if (desktop) return (
    <Suspense fallback={null}>
      <SupplyFrame sections={NAV} tab={cur.id} tasks={myTasks.length} model={model} loading={loading} projects={projects} projectId={projectId} locked={locked} onProject={setProjectId} onTab={(t) => { setOrder(null); setTab(t) }}
        onOrder={(id) => { go('packages', 'files'); setOrder(id) }} onGo={go} onGuide={projectId ? () => setGuide((g) => !g) : undefined} guiding={guide} onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} charts={page}>{page}</SupplyFrame>
      {wizard && <div className="im-root fn-root mt-root" style={{ display: 'contents' }}>{wizard}</div>}
    </Suspense>
  )
  return (
    <div className="im-root fn-root mt-root" dir="rtl">
      <header className="im-head no-print">
        <div className="im-head-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
            <span className="im-logo" aria-hidden style={{ background: 'linear-gradient(135deg, #f59e0b, #b45309 70%, #92400e)', boxShadow: '0 10px 22px -10px #d97706, inset 0 1px 0 rgba(255,255,255,.35)' }}><PackageCheck size={22} /></span>
            <div style={{ minWidth: 0, lineHeight: 1.3 }}>
              <h1 className="im-head-title">کنترل و تأمین کالا</h1>
              <p className="im-head-eyebrow">Material &amp; Supply Control</p>
            </div>
          </div>
          <div className="im-actions" style={{ minWidth: 0 }}>
            {projects.length > 0 && (locked
              ? <span className="im-select-pill" style={{ pointerEvents: 'none' }} title={projects.find((p) => p.id === projectId)?.officialName}>{projects.find((p) => p.id === projectId)?.officialName}</span>
              : <select className="im-select-pill" value={projectId ?? ''} onChange={(e) => setProjectId(e.target.value || null)} aria-label="پروژه">{projects.map((p) => <option key={p.id} value={p.id}>{p.officialName}</option>)}</select>)}
            <ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} onGuide={projectId ? () => setGuide((g) => !g) : undefined} guideActive={guide} />
          </div>
        </div>
        <NavScroller label="بخش‌های کنترل و تأمین کالا"><nav className="im-nav" role="tablist" aria-label="بخش‌های کنترل و تأمین کالا">
          {NAV.map((n) => { const b = projectId ? badge(n.id) : 0; return (
            <button key={n.id} role="tab" aria-selected={tab === n.id} className="im-nav-tab" style={{ ['--c' as string]: n.color }} onClick={() => setTab(n.id)}>
              <n.icon size={15} aria-hidden />{n.label}{b > 0 && <span className="im-nav-count" aria-label={`${b} مورد`}>{b.toLocaleString('fa-IR')}</span>}
            </button>
          ) })}
        </nav></NavScroller>
      </header>

      <StorageErrorBanner />

      <main className="im-main" id="im-main">
        {loading ? (
          <div className="im-page" style={{ display: 'grid', gap: 12 }}>
            <div className="im-skeleton" style={{ height: 150, borderRadius: 22 }} />
            <div className="im-tiles">{Array.from({ length: 6 }, (_, k) => <div key={k} className="im-skeleton" style={{ height: 96, borderRadius: 18 }} />)}</div>
            <div style={{ display: 'flex', justifyContent: 'center' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--im-accent)' }} aria-label="در حال بارگذاری" /></div>
          </div>
        ) : !projectId ? (
          <div className="im-page"><div className="im-card im-empty">{projects.length === 0 ? 'ابتدا از «اطلاعات پایه» یک پروژه تعریف کنید.' : 'یک پروژه را از بالای صفحه انتخاب کنید.'}</div></div>
        ) : page}
      </main>
      {wizard}
    </div>
  )
}
