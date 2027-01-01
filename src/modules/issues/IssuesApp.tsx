import { useModuleStore } from '../../store/useModuleStore'
import { useAuthStore } from '../../store/useAuthStore'
import { PortfolioViewButton } from '../../components/common/PortfolioViewButton'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Plus, Bell, CalendarDays, ClipboardCheck, Gauge, ListChecks, Loader2, OctagonAlert, Scale, Settings2, Workflow } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useProjectContextStore } from '../../store/useProjectContextStore'
import { useDeepLinkStore, type DeepLink } from '../../store/useDeepLinkStore'
import { StorageErrorBanner } from '../../components/Layout/StorageErrorBanner'
import { ModuleHeaderActions } from '../../components/common/ModuleHeaderActions'
import { fetchModuleProjectMappings } from '../masterdata/lib/hierarchyRollup'
import { useIssuesStore } from './store/useIssuesStore'
import { useIssuesMembersStore, useMayRegister } from './store/useIssuesMembersStore'
import { useIssueWorkStore } from './store/useIssueWorkStore'
import { useIssueConfigStore } from './store/useIssueConfigStore'
import { useDecisionStore } from './store/useDecisionStore'
import { MyWorkPage } from './pages/MyWorkPage'
import { HelpButton } from './components/Help'
import type { HelpKey } from './lib/help'
import type { IssueFilter } from './lib/imRegister'
import './issues.css'
import { resetModuleScroll, revealTab } from '../../lib/revealTab'
import { useRemembered } from '../../lib/navMemory'
import { useDesktop } from '../../components/Auth/launchpad/home/useDesktop'
import { NavScroller } from '../../components/common/NavScroller'

/**
 * Each section loads its own code when it is first opened («کارهای من», the landing page, ships with the module), and the rest are
 * fetched in the background a few seconds after the module is up — so entering the module downloads ~a third of the old single chunk
 * and switching tabs still finds the code ready.
 */
const PAGES = {
  DashboardPage: () => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
  ProjectsPage: () => import('./pages/ProjectsPage').then((m) => ({ default: m.ProjectsPage })),
  RegisterPage: () => import('./pages/RegisterPage').then((m) => ({ default: m.RegisterPage })),
  TrackingPage: () => import('./pages/TrackingPage').then((m) => ({ default: m.TrackingPage })),
  CalendarPage: () => import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage })),
  KpiReportPage: () => import('./pages/KpiReportPage').then((m) => ({ default: m.KpiReportPage })),
  ReportPage: () => import('./pages/ReportPage').then((m) => ({ default: m.ReportPage })),
  WeeklyReportPage: () => import('./pages/WeeklyReportPage').then((m) => ({ default: m.WeeklyReportPage })),
  PortfolioInsightsPage: () => import('./pages/PortfolioInsightsPage').then((m) => ({ default: m.PortfolioInsightsPage })),
  DecisionsPage: () => import('./pages/DecisionsPage').then((m) => ({ default: m.DecisionsPage })),
  KnowledgePage: () => import('./pages/KnowledgePage').then((m) => ({ default: m.KnowledgePage })),
  NotificationsPage: () => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })),
  IssuesDesk: () => import('./desk/IssuesDesk').then((m) => ({ default: m.IssuesDesk })),
  SettingsPage: () => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
  HelpPage: () => import('./pages/HelpPage').then((m) => ({ default: m.HelpPage })),
  NewIssueModal: () => import('./components/NewIssueModal').then((m) => ({ default: m.NewIssueModal })),
  IssueDrawer: () => import('./components/IssueDrawer').then((m) => ({ default: m.IssueDrawer })),
}
const IssuesDesk = lazy(PAGES.IssuesDesk)
const DashboardPage = lazy(PAGES.DashboardPage)
const ProjectsPage = lazy(PAGES.ProjectsPage)
const RegisterPage = lazy(PAGES.RegisterPage)
const TrackingPage = lazy(PAGES.TrackingPage)
const CalendarPage = lazy(PAGES.CalendarPage)
const KpiReportPage = lazy(PAGES.KpiReportPage)
const ReportPage = lazy(PAGES.ReportPage)
const WeeklyReportPage = lazy(PAGES.WeeklyReportPage)
const PortfolioInsightsPage = lazy(PAGES.PortfolioInsightsPage)
const DecisionsPage = lazy(PAGES.DecisionsPage)
const KnowledgePage = lazy(PAGES.KnowledgePage)
const NotificationsPage = lazy(PAGES.NotificationsPage)
const SettingsPage = lazy(PAGES.SettingsPage)
const HelpPage = lazy(PAGES.HelpPage)
const NewIssueModal = lazy(PAGES.NewIssueModal)
const IssueDrawer = lazy(PAGES.IssueDrawer)
let pagesWarmed = false
function warmPages() {
  if (pagesWarmed) return
  pagesWarmed = true
  const list = Object.values(PAGES)
  const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback
  const later = (f: () => void) => (idle ? idle(f, { timeout: 3000 }) : setTimeout(f, 200))
  let i = 0
  const next = () => { if (i < list.length) void list[i++]().catch(() => undefined).finally(() => later(next)) }
  setTimeout(() => later(next), 2500)
}
const pageWait = (
  <div className="im-page" style={{ display: 'grid', gap: 12 }} aria-busy="true">
    <div className="im-skeleton" style={{ height: 120, borderRadius: 22 }} />
    <div className="im-skeleton" style={{ height: 320, borderRadius: 18 }} />
  </div>
)

export type Tab = 'home' | 'issues' | 'tracking' | 'calendar' | 'mywork' | 'decisions' | 'tower' | 'kpi' | 'insights' | 'notifications' | 'knowledge' | 'projects' | 'report' | 'portfolio' | 'settings' | 'help'
type DrawerTab = 'overview' | 'tasks' | 'extensions' | 'decisions'

const NAV: { id: Tab; label: string; icon: LucideIcon; color: string; help: HelpKey; managers?: boolean }[] = [
  { id: 'mywork', label: 'کارهای من', icon: ClipboardCheck, color: '#ef4444', help: 'mywork' },
  { id: 'issues', label: 'مسائل', icon: OctagonAlert, color: '#f97316', help: 'issues' },
  { id: 'tracking', label: 'پیگیری', icon: ListChecks, color: '#0ea5e9', help: 'tracking' },
  { id: 'calendar', label: 'تقویم کاری', icon: CalendarDays, color: '#eab308', help: 'calendar' },
  { id: 'decisions', label: 'تصمیم‌ها', icon: Scale, color: '#8b5cf6', help: 'decisions' },
  { id: 'tower', label: 'برج کنترل', icon: Gauge, color: '#6366f1', help: 'tower' },
  { id: 'knowledge', label: 'دانش', icon: BookOpen, color: '#ec4899', help: 'knowledge' },
  { id: 'notifications', label: 'اعلان و تشدید', icon: Bell, color: '#f43f5e', help: 'notifications' },
  { id: 'settings', label: 'تنظیمات', icon: Settings2, color: '#94a3b8', help: 'settings', managers: true },
]
/** pages without a tab of their own: the guide (header button), the project list, and old links to merged pages */
const HIDDEN: { id: Tab; help: HelpKey }[] = [{ id: 'help', help: 'hub' }, { id: 'projects', help: 'projects' }, { id: 'portfolio', help: 'hub' }]
/** where the old tabs went (a remembered or linked tab still lands on the right page) */
const MOVED: Partial<Record<Tab, { tab: Tab; sub?: string }>> = {
  home: { tab: 'mywork' }, kpi: { tab: 'tower', sub: 'kpi' }, insights: { tab: 'tower', sub: 'insights' }, report: { tab: 'tracking', sub: 'late' },
}
const KNOWN = (t: unknown): t is Tab => typeof t === 'string' && (NAV.some((x) => x.id === t) || HIDDEN.some((x) => x.id === t) || t in MOVED)

/** مدیریت موانع و اقدامات — Issue & Task Management. Users, projects and access come from the central platform. */
export function IssuesApp({ onExitToHub, onBackToRadar }: { onExitToHub: () => void; onBackToRadar: () => void }) {
  const loading = useIssuesStore((s) => s.loading)
  const projects = useIssuesStore((s) => s.projects)
  const scope = useIssuesStore((s) => s.scopeProjectId)
  const setScope = useIssuesStore((s) => s.setScope)
  const fetchAll = useIssuesStore((s) => s.fetchAll)
  const issuesCount = useIssuesStore((s) => s.issues.length)
  const membersByProject = useIssuesMembersStore((s) => s.membersByProject)
  const fetchMembersMany = useIssuesMembersStore((s) => s.fetchMany)
  const fetchWork = useIssueWorkStore((s) => s.fetchAll)
  const cfgLoaded = useIssueConfigStore((s) => s.loaded)
  const fetchCfg = useIssueConfigStore((s) => s.fetch)
  const fetchDecisions = useDecisionStore((s) => s.fetchAll)
  const [rawTab, setRawTab] = useRemembered<Tab>('tab', () => { const t = useModuleStore.getState().takeEntryTab(); return KNOWN(t) ? t : 'home' }, KNOWN, 'tab')
  const [towerView, setTowerView] = useState<'manage' | 'kpi' | 'insights'>(() => (MOVED[rawTab]?.sub as 'kpi' | 'insights') ?? 'manage')
  const [trackView, setTrackView] = useState<'all' | 'late' | 'weekly'>(() => (MOVED[rawTab]?.sub === 'late' ? 'late' : 'all'))
  // on a computer «home» is the page of the road; elsewhere it still leads to «کارهای من»
  const desktop = useDesktop()
  const tab: Tab = rawTab === 'home' && desktop ? 'home' : MOVED[rawTab]?.tab ?? rawTab
  const setTab = (t: Tab) => { if (t === 'home' && desktop) { setRawTab('home'); return } const m = MOVED[t]; if (m?.sub && m.tab === 'tower') setTowerView(m.sub as 'kpi' | 'insights'); if (m?.sub === 'late') setTrackView('late'); setRawTab(m?.tab ?? t) }
  const [newIssueProjectId, setNewIssueProjectId] = useState<string | null | 'pick'>(null)
  const [issueDraft, setIssueDraft] = useState<DeepLink['draft']>(undefined)
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null)
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('overview')
  const [registerFilter, setRegisterFilter] = useState<Partial<IssueFilter> | undefined>(undefined)
  const [registerKey, setRegisterKey] = useState(0)

  const openIssue = (id: string, t: DrawerTab = 'overview') => { setDrawerTab(t); setSelectedIssueId(id) }
  const goRegister = (f?: Partial<IssueFilter>) => { setRegisterFilter(f); setRegisterKey((k) => k + 1); setTab('issues') }
  const mayNew = useMayRegister()(scope !== 'all' ? scope : null)
  const openNew = (projectId?: string) => setNewIssueProjectId(projectId ?? 'pick')

  // Everything the module needs is requested at once on entry (no waterfall); tasks and decisions are re-read when the
  // number of issues changes afterwards (a new issue may bring template tasks with it).
  useEffect(() => { void fetchDecisions() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [])
  useEffect(() => { warmPages() }, [])
  useEffect(() => { if (!cfgLoaded) fetchCfg() }, [cfgLoaded, fetchCfg])
  const seenCount = useRef<number | null>(null)
  useEffect(() => {
    if (loading) return
    if (seenCount.current !== null && seenCount.current !== issuesCount) { void fetchWork(); void fetchDecisions() }
    seenCount.current = issuesCount
  }, [loading, issuesCount, fetchWork, fetchDecisions])
  useEffect(() => { void useIssuesMembersStore.getState().fetchLevels() }, [projects])
  useEffect(() => { void fetchMembersMany(projects.filter((p) => !(p.id in membersByProject)).map((p) => p.id)) /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [projects])

  // Arrived from Project Radar with a project in context: the whole module is scoped to that project (and the picker is hidden).
  const contextProjectId = useProjectContextStore((s) => s.projectId)
  const [locked, setLocked] = useState(false)
  // Only that project's issues and tasks are read; the portfolio view (which clears the project) reads every project.
  const firstEntry = useRef(true)
  useEffect(() => {
    let live = true
    ;(async () => {
      const first = firstEntry.current; firstEntry.current = false
      const resolved = contextProjectId ? (await fetchModuleProjectMappings('issues')).get(contextProjectId) : undefined
      if (!live) return
      if (resolved) { setScope(resolved); if (first && !desktop && !useModuleStore.getState().entryTab) setTab('tracking'); setLocked(true) }
      else { setLocked(false); if (!first && useIssuesStore.getState().scopeProjectId !== 'all') setScope('all') }
      const project = resolved ?? 'all'
      await Promise.all([fetchAll({ project }), fetchWork({ project })])
    })()
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextProjectId])
  useEffect(() => () => { if (useIssuesStore.getState().scopeProjectId !== 'all') setScope('all') }, [setScope])

  // Arrived from a mission finding / risk / lifecycle link: open that issue once the list has loaded.
  const pendingLink = useDeepLinkStore((s) => s.pending)
  const clearLink = useDeepLinkStore((s) => s.clear)
  useEffect(() => {
    if (!loading && pendingLink?.module === 'issues' && pendingLink.draft) {
      const { draft, masterProjectId } = pendingLink; clearLink()
      void fetchModuleProjectMappings('issues').catch(() => new Map<string, string>()).then((m) => { setIssueDraft(draft); setNewIssueProjectId((masterProjectId && m.get(masterProjectId)) || 'pick') })
    } else if (!loading && pendingLink?.module === 'issues') { openIssue(pendingLink.recordId); clearLink() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, pendingLink, clearLink])

  const cur = useMemo(() => NAV.find((n) => n.id === tab) ?? HIDDEN.find((n) => n.id === tab) ?? NAV[0], [tab])
  // settings are for the people who run a project here (and the system admin)
  const me = useAuthStore((st) => st.profile?.id)
  const platformAdmin = useAuthStore((st) => !!st.profile?.isAdmin)
  const isManager = platformAdmin || Object.values(membersByProject).some((ms) => ms.some((m) => m.userId === me && m.role === 'admin'))
  useEffect(() => { resetModuleScroll(); revealTab('.im-nav-tab[aria-selected="true"]') }, [tab])


  const pages = (
    <Suspense fallback={pageWait}>
    <div key={tab + (tab === 'issues' ? registerKey : '') + (tab === 'tower' ? towerView : '') + (tab === 'tracking' ? trackView : '')}>
      {tab === 'mywork' && <MyWorkPage onOpen={openIssue} />}
      {tab === 'issues' && <RegisterPage onSelectIssue={openIssue} onNewIssue={() => openNew()} initialFilter={registerFilter} />}
      {tab === 'tracking' && <>
        <SubViews value={trackView} onChange={setTrackView} items={[['all', 'همهٔ موارد'], ['late', 'گزارش تأخیر'], ['weekly', 'گزارش هفتگی جلسه']]} />
        {trackView === 'all' ? <TrackingPage onOpen={openIssue} /> : trackView === 'weekly' ? <WeeklyReportPage onOpen={openIssue} /> : <div className="im-page"><ReportPage onSelectIssue={openIssue} /></div>}
      </>}
      {tab === 'calendar' && <CalendarPage onOpen={openIssue} />}
      {tab === 'decisions' && <DecisionsPage onOpenIssue={(id) => openIssue(id, 'decisions')} />}
      {tab === 'tower' && <>
        <SubViews value={towerView} onChange={setTowerView} items={[['manage', 'نمای مدیریتی'], ['kpi', 'شاخص‌ها و نمودارها'], ...(locked ? [] : [['insights', 'هوش پورتفولیو'] as [string, string]])]} />
        {towerView === 'kpi' ? <KpiReportPage onSelectIssue={openIssue} />
          : towerView === 'insights' && !locked ? <PortfolioInsightsPage onSelectIssue={openIssue} />
          : <DashboardPage onSelectIssue={openIssue} onOpenMyWork={() => setTab('mywork')} onOpenRegister={(f) => goRegister({ stage: 'active', ...f })} />}
      </>}
      {tab === 'notifications' && <NotificationsPage />}
      {tab === 'knowledge' && <KnowledgePage onOpenIssue={openIssue} />}
      {tab === 'projects' && <ProjectsPage onOpenProject={(id) => { setScope(id); setTab('tracking') }} />}
      {tab === 'portfolio' && <div className="im-page"><MovedToPortfolio /></div>}
      {tab === 'settings' && <SettingsPage />}
      {tab === 'help' && <HelpPage />}
    </div>
    </Suspense>
  )
  const over = (
    <Suspense fallback={null}>
    {newIssueProjectId !== null && (
      <NewIssueModal defaultProjectId={newIssueProjectId === 'pick' ? null : newIssueProjectId} draft={issueDraft} onClose={() => { setNewIssueProjectId(null); setIssueDraft(undefined) }} onCreated={(id) => openIssue(id)} />
    )}
    {selectedIssueId && <IssueDrawer key={selectedIssueId + drawerTab} issueId={selectedIssueId} initialTab={drawerTab} onClose={() => setSelectedIssueId(null)} />}
    </Suspense>
  )
  const shown = NAV.filter((n) => !n.managers || isManager)
  if (desktop) return (
    <Suspense fallback={null}>
      <IssuesDesk tab={tab} go={setTab} open={openIssue} register={goRegister} nav={shown} project={projects.find((p) => p.id === scope)?.name ?? 'همهٔ پروژه‌ها'} wait={loading}
        picker={!locked && projects.length > 1 ? <select className="sup-select" value={scope} onChange={(e) => setScope(e.target.value)} aria-label="پروژه"><option value="all">همهٔ پروژه‌ها</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.shortCode ? p.shortCode + ' · ' : ''}{p.name}</option>)}</select> : undefined}
        actions={<>
          {locked && <PortfolioViewButton module="issues" tab="portfolio" className="sup-btn" />}
          {tab !== 'help' && tab !== 'home' && <HelpButton topic={cur.help} label="راهنمای این بخش" />}
          {mayNew && <button type="button" className="sup-btn" data-first onClick={() => openNew()}><Plus size={16} aria-hidden /> مسئلهٔ جدید</button>}
          <ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} hideModuleHome onGuide={() => setTab(tab === 'help' ? 'home' : 'help')} guideActive={tab === 'help'} />
        </>}><div className="im-root">{pages}</div></IssuesDesk>
      <div className="im-root im-portal" dir="rtl">{over}</div>
    </Suspense>
  )

  return (
    <div className="im-root" dir="rtl">
      <header className="im-head">
        <div className="im-head-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
            <span className="im-logo" aria-hidden><Workflow size={22} /></span>
            <div style={{ minWidth: 0, lineHeight: 1.3 }}>
              <h1 className="im-head-title">مدیریت موانع و اقدامات</h1>
              <p className="im-head-eyebrow">Issue &amp; Task Management</p>
            </div>
          </div>
          <div className="im-actions" style={{ minWidth: 0 }}>
            <ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} onGuide={() => setTab(tab === 'help' ? 'mywork' : 'help')} guideActive={tab === 'help'} />
          </div>
        </div>
        <NavScroller label="بخش‌های مدیریت موانع و اقدامات"><nav className="im-nav" role="tablist" aria-label="بخش‌های مدیریت موانع و اقدامات">
          {/* inside one project the portfolio-wide tabs live in the portfolio view instead */}
          {shown.map((n) => (
            <button key={n.id} role="tab" aria-selected={tab === n.id} className="im-nav-tab" style={{ ['--c' as string]: n.color }} onClick={() => setTab(n.id)}>
              <n.icon size={15} aria-hidden />{n.label}
            </button>
          ))}
        </nav></NavScroller>
      </header>

      <StorageErrorBanner />

      <main className="im-main" id="im-main">
        {/* page tools, under the tabs: project scope, portfolio view, this section's guide and the main action */}
        <div className="im-toolbar">
          {!locked && projects.length > 1 && (
            <select className="im-select-pill" value={scope} onChange={(e) => setScope(e.target.value)} aria-label="پروژه">
              <option value="all">همهٔ پروژه‌ها</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.shortCode ? p.shortCode + ' · ' : ''}{p.name}</option>)}
            </select>
          )}
          {locked && <PortfolioViewButton module="issues" tab="portfolio" />}
          {tab !== 'help' && <HelpButton topic={cur.help} label="راهنمای این بخش" />}
          {mayNew && <button className="im-btn im-btn-primary im-btn-lg im-head-new" onClick={() => openNew()}><Plus size={18} strokeWidth={2.6} /> مسئلهٔ جدید</button>}
        </div>
        {loading ? (
          <div className="im-page" style={{ display: 'grid', gap: 12 }}>
            <div className="im-skeleton" style={{ height: 150, borderRadius: 22 }} />
            <div className="im-tiles">{Array.from({ length: 6 }, (_, k) => <div key={k} className="im-skeleton" style={{ height: 96, borderRadius: 18 }} />)}</div>
            <div style={{ display: 'flex', justifyContent: 'center' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--im-accent)' }} aria-label="در حال بارگذاری" /></div>
          </div>
        ) : pages}
      </main>

      {mayNew && <button className="im-fab" onClick={() => openNew()} aria-label="مسئلهٔ جدید"><Plus size={26} /></button>}

      {over}
    </div>
  )
}

/** the views that share one tab (e.g. «برج کنترل»: management view, indicators, portfolio intelligence) */
function SubViews<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [string, string][] }) {
  return (
    <div className="im-subviews"><div className="im-seg" role="tablist">
      {items.map(([id, label]) => <button key={id} role="tab" aria-selected={value === id} className={value === id ? 'on' : ''} onClick={() => onChange(id as T)}>{label}</button>)}
    </div></div>
  )
}

/** the three-level analysis now lives in Portfolio Management (with more indicators); old links land here */
function MovedToPortfolio() {
  return (
    <div style={{ maxWidth: 560, margin: '3rem auto', textAlign: 'center', display: 'grid', gap: '.8rem' }}>
      <p style={{ fontWeight: 800 }}>تحلیل سه‌سطحی موانع و مسائل به «مدیریت سبد پروژه‌ها» منتقل شد</p>
      <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.9 }}>آن‌جا همان تجمیع سبد ← طرح ← پروژه با شاخص‌های بیشتر آمده است: نرخ معوق، سن مسائل باز، زمان رفع، نسبت رفع به ورود، تکرار پس از بستن و دسته‌های مشترک بین پروژه‌ها.</p>
      <button type="button" onClick={() => useModuleStore.getState().enterModule('executive', undefined, 'issues')} style={{ justifySelf: 'center', padding: '.55rem 1.1rem', borderRadius: 12, border: '1px solid #a78bfa66', background: '#a78bfa22', color: '#c4b5fd', fontWeight: 700, fontSize: 12 }}>باز کردن در مدیریت سبد</button>
    </div>
  )
}
