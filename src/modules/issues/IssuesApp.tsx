import { useModuleStore } from '../../store/useModuleStore'
import { useAuthStore } from '../../store/useAuthStore'
import { PortfolioViewButton } from '../../components/common/PortfolioViewButton'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Plus, Bell, CalendarDays, ClipboardCheck, Gauge, ListChecks, Loader2, OctagonAlert, Scale, Settings2, Workflow } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useProjectContextStore } from '../../store/useProjectContextStore'
import { useDeepLinkStore } from '../../store/useDeepLinkStore'
import { StorageErrorBanner } from '../../components/Layout/StorageErrorBanner'
import { ModuleHeaderActions } from '../../components/common/ModuleHeaderActions'
import { fetchModuleProjectMappings } from '../masterdata/lib/hierarchyRollup'
import { useIssuesStore } from './store/useIssuesStore'
import { useIssuesMembersStore } from './store/useIssuesMembersStore'
import { useIssueWorkStore } from './store/useIssueWorkStore'
import { useIssueConfigStore } from './store/useIssueConfigStore'
import { useDecisionStore } from './store/useDecisionStore'
import { DashboardPage } from './pages/DashboardPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { RegisterPage } from './pages/RegisterPage'
import { TrackingPage } from './pages/TrackingPage'
import { CalendarPage } from './pages/CalendarPage'
import { MyWorkPage } from './pages/MyWorkPage'
import { KpiReportPage } from './pages/KpiReportPage'
import { ReportPage } from './pages/ReportPage'
import { WeeklyReportPage } from './pages/WeeklyReportPage'
import { PortfolioInsightsPage } from './pages/PortfolioInsightsPage'
import { DecisionsPage } from './pages/DecisionsPage'
import { KnowledgePage } from './pages/KnowledgePage'
import { NotificationsPage } from './pages/NotificationsPage'
import { SettingsPage } from './pages/SettingsPage'
import { HelpPage } from './pages/HelpPage'
import { NewIssueModal } from './components/NewIssueModal'
import { IssueDrawer } from './components/IssueDrawer'
import { HelpButton } from './components/Help'
import type { HelpKey } from './lib/help'
import type { IssueFilter } from './lib/imRegister'
import './issues.css'
import { resetModuleScroll, revealTab } from '../../lib/revealTab'
import { useRemembered } from '../../lib/navMemory'
import { NavScroller } from '../../components/common/NavScroller'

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
  const [rawTab, setRawTab] = useRemembered<Tab>('tab', () => { const t = useModuleStore.getState().takeEntryTab(); return KNOWN(t) ? t : 'mywork' }, KNOWN, 'tab')
  const [towerView, setTowerView] = useState<'manage' | 'kpi' | 'insights'>(() => (MOVED[rawTab]?.sub as 'kpi' | 'insights') ?? 'manage')
  const [trackView, setTrackView] = useState<'all' | 'late' | 'weekly'>(() => (MOVED[rawTab]?.sub === 'late' ? 'late' : 'all'))
  const tab: Tab = MOVED[rawTab]?.tab ?? rawTab
  const setTab = (t: Tab) => { const m = MOVED[t]; if (m?.sub && m.tab === 'tower') setTowerView(m.sub as 'kpi' | 'insights'); if (m?.sub === 'late') setTrackView('late'); setRawTab(m?.tab ?? t) }
  const [newIssueProjectId, setNewIssueProjectId] = useState<string | null | 'pick'>(null)
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null)
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('overview')
  const [registerFilter, setRegisterFilter] = useState<Partial<IssueFilter> | undefined>(undefined)
  const [registerKey, setRegisterKey] = useState(0)

  const openIssue = (id: string, t: DrawerTab = 'overview') => { setDrawerTab(t); setSelectedIssueId(id) }
  const goRegister = (f?: Partial<IssueFilter>) => { setRegisterFilter(f); setRegisterKey((k) => k + 1); setTab('issues') }
  const openNew = (projectId?: string) => setNewIssueProjectId(projectId ?? 'pick')

  // Everything the module needs is requested at once on entry (no waterfall); tasks and decisions are re-read when the
  // number of issues changes afterwards (a new issue may bring template tasks with it).
  useEffect(() => { void fetchDecisions() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [])
  useEffect(() => { if (!cfgLoaded) fetchCfg() }, [cfgLoaded, fetchCfg])
  const seenCount = useRef<number | null>(null)
  useEffect(() => {
    if (loading) return
    if (seenCount.current !== null && seenCount.current !== issuesCount) { void fetchWork(); void fetchDecisions() }
    seenCount.current = issuesCount
  }, [loading, issuesCount, fetchWork, fetchDecisions])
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
      if (resolved) { setScope(resolved); if (first) setTab('tracking'); setLocked(true) }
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
    if (!loading && pendingLink?.module === 'issues') { openIssue(pendingLink.recordId); clearLink() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, pendingLink, clearLink])

  const cur = useMemo(() => NAV.find((n) => n.id === tab) ?? HIDDEN.find((n) => n.id === tab) ?? NAV[0], [tab])
  // settings are for the people who run a project here (and the system admin)
  const me = useAuthStore((st) => st.profile?.id)
  const platformAdmin = useAuthStore((st) => !!st.profile?.isAdmin)
  const isManager = platformAdmin || Object.values(membersByProject).some((ms) => ms.some((m) => m.userId === me && m.role === 'admin'))
  useEffect(() => { resetModuleScroll(); revealTab('.im-nav-tab[aria-selected="true"]') }, [tab])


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
            {!locked && projects.length > 1 && (
              <select className="im-select-pill" value={scope} onChange={(e) => setScope(e.target.value)} aria-label="پروژه">
                <option value="all">همهٔ پروژه‌ها</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.shortCode ? p.shortCode + ' · ' : ''}{p.name}</option>)}
              </select>
            )}
            {locked && <PortfolioViewButton module="issues" tab="portfolio" />}
            {tab !== 'help' && <HelpButton topic={cur.help} label="راهنمای این بخش" />}
            <button className="im-btn im-btn-primary im-btn-lg im-head-new" onClick={() => openNew()}><Plus size={18} strokeWidth={2.6} /> مسئلهٔ جدید</button>
            <ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} onGuide={() => setTab(tab === 'help' ? 'mywork' : 'help')} guideActive={tab === 'help'} />
          </div>
        </div>
        <NavScroller label="بخش‌های مدیریت موانع و اقدامات"><nav className="im-nav" role="tablist" aria-label="بخش‌های مدیریت موانع و اقدامات">
          {/* inside one project the portfolio-wide tabs live in the portfolio view instead */}
          {NAV.filter((n) => !n.managers || isManager).map((n) => (
            <button key={n.id} role="tab" aria-selected={tab === n.id} className="im-nav-tab" style={{ ['--c' as string]: n.color }} onClick={() => setTab(n.id)}>
              <n.icon size={15} aria-hidden />{n.label}
            </button>
          ))}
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
        ) : (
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
        )}
      </main>

      <button className="im-fab" onClick={() => openNew()} aria-label="مسئلهٔ جدید"><Plus size={26} /></button>

      {newIssueProjectId !== null && (
        <NewIssueModal defaultProjectId={newIssueProjectId === 'pick' ? null : newIssueProjectId} onClose={() => setNewIssueProjectId(null)} onCreated={(id) => openIssue(id)} />
      )}
      {selectedIssueId && <IssueDrawer key={selectedIssueId + drawerTab} issueId={selectedIssueId} initialTab={drawerTab} onClose={() => setSelectedIssueId(null)} />}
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
