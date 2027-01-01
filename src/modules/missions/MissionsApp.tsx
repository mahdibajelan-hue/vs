import { useEffect, useRef, useState } from 'react'
import { BarChart3, Calculator, ClipboardList, FileSearch, LayoutDashboard, ListTree, Loader2, MessageSquareText, Route, Sparkles, Users } from 'lucide-react'
import { BUILD_ID, ModuleHeaderActions, StorageErrorBanner, useDeepLinkStore } from './platform'
import { urlInit, useUrlBind } from '../../lib/urlState'
import { useMissionStore } from './store/useMissionStore'
import { useMsTheme } from './store/useMsTheme'
import type { MissionRepo } from './repo/types'
import { NavContext, type View } from './nav'
import { useModuleStore } from '../../store/useModuleStore'
import { TopNav } from './components/TopNav'
import { ErrorBanner } from './components/ui'
import { PhotoPrompt } from './components/PhotoPrompt'
import { DashboardPage } from './pages/DashboardPage'
import { MissionListPage } from './pages/MissionListPage'
import { MissionFormPage } from './pages/MissionFormPage'
import { MissionDetailPage } from './pages/MissionDetailPage'
import { InterviewPage } from './pages/InterviewPage'
import { SummaryPage } from './pages/SummaryPage'
import { ReportPage } from './pages/ReportPage'
import { FindingsPage } from './pages/FindingsPage'
import { QuestionSetsPage } from './pages/QuestionSetsPage'
import { PlanTemplatesPage } from './pages/PlanTemplatesPage'
import { RolesPage } from './pages/RolesPage'
import { AllowanceRulesPage } from './pages/AllowanceRulesPage'
import { CostReportPage } from './pages/CostReportPage'
import { PrintPage } from './pages/PrintPage'
import { BaleHistory } from '../../components/bale/BaleHistory'
import './missions.css'

interface Props {
  onExitToHub: () => void
  onBackToRadar?: () => void
  /** Injected for demos/tests; the product uses the Supabase repository. */
  repo?: MissionRepo
  initialView?: View
  /** Hide the global header actions (used when embedded in a preview harness). */
  embedded?: boolean
}

const NAV: { key: View['kind']; label: string; icon: typeof LayoutDashboard; view: View; adminOnly?: boolean; staff?: boolean }[] = [
  { key: 'dashboard', label: 'داشبورد', icon: LayoutDashboard, view: { kind: 'dashboard' } },
  { key: 'list', label: 'مأموریت‌ها', icon: ClipboardList, view: { kind: 'list' } },
  { key: 'findings', label: 'یافته‌ها', icon: FileSearch, view: { kind: 'findings' } },
  { key: 'plans', label: 'الگوهای بازدید', icon: Route, view: { kind: 'plans' } },
  { key: 'sets', label: 'سؤال‌ها', icon: ListTree, view: { kind: 'sets' } },
  { key: 'roles', label: 'نقش‌ها', icon: Users, view: { kind: 'roles' }, adminOnly: true },
  { key: 'costs', label: 'گزارش هزینه‌ها', icon: BarChart3, view: { kind: 'costs' }, staff: true },
  { key: 'rules', label: 'تنظیمات', icon: Calculator, view: { kind: 'rules' }, staff: true },
  { key: 'bale', label: 'تاریخچهٔ بله', icon: MessageSquareText, view: { kind: 'bale' }, staff: true },
]

/** The section a deeper page belongs to, so the nav stays lit while inside a mission. */
function sectionOf(v: View): View['kind'] {
  if (v.kind === 'form' || v.kind === 'mission' || v.kind === 'interview' || v.kind === 'summary' || v.kind === 'report' || v.kind === 'print') return 'list'
  return v.kind
}

export function MissionsApp({ onExitToHub, onBackToRadar, repo, initialView, embedded }: Props) {
  // Arrived through an «از بازدید MIS-…» chip on an Issue / Risk / Action: open that mission directly.
  const [view, setView] = useState<View>(() => {
    const p = useDeepLinkStore.getState().pending
    if (p?.module === 'missions') return { kind: 'mission', id: p.recordId, req: p.sub }
    // an address that names a mission (a link from Bale: /missions/mission/plan?r=<id>)
    const r = urlInit('r'), tab = urlInit('tab'), sub = urlInit('sub')
    if (r && tab === 'mission') return { kind: 'mission', id: r, focus: sub === 'plan' ? 'plan' : undefined }
    // a page asked for by name; the pages of a few people are not opened this way
    const asked = useModuleStore.getState().entryTab
    return initialView ?? NAV.find((n) => n.key === asked && !n.adminOnly && !n.staff)?.view ?? { kind: 'dashboard' }
  })
  // also while the module is already open: a notice clicked in the bell goes to its mission
  const link = useDeepLinkStore((s) => s.pending)
  useEffect(() => {
    if (link?.module !== 'missions') return
    setView({ kind: 'mission', id: link.recordId, req: link.sub })
    useDeepLinkStore.getState().clear()
  }, [link])
  // asked for by name (the assistant) while the module is open
  const entry = useModuleStore((s) => s.entryTab)
  useEffect(() => {
    if (!entry) return
    useModuleStore.setState({ entryTab: null })
    const to = NAV.find((n) => n.key === entry && !n.adminOnly && !n.staff); if (to) setView(to.view)
  }, [entry])
  const dark = useMsTheme((s) => s.dark)
  const init = useMissionStore((s) => s.init)
  const setRepo = useMissionStore((s) => s.setRepo)
  const ready = useMissionStore((s) => s.ready)
  const loading = useMissionStore((s) => s.loading)
  const error = useMissionStore((s) => s.error)
  const clearError = useMissionStore((s) => s.clearError)
  const ai = useMissionStore((s) => s.ai)
  const user = useMissionStore((s) => s.user)
  // «staff»: the system admin, Administrative Affairs and the project executives (the rates and the money of the missions)
  const nav = NAV.filter((n) => (!n.adminOnly || user?.isAdmin) && (!n.staff || user?.isAdmin || user?.isAdminAffairs || user?.isManager))

  useEffect(() => {
    if (repo) setRepo(repo)
    init()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const go = (v: View) => {
    setView(v)
    document.getElementById('ms-main')?.scrollTo({ top: 0 })
  }
  // the open mission is part of the address: a refresh stays on it and a copied link opens it
  useUrlBind('tab', view.kind === 'mission' ? 'mission' : '', (v) => { if (!v && view.kind === 'mission') setView({ kind: 'list' }) })
  useUrlBind('r', view.kind === 'mission' ? view.id : '', (v) => { if (v && (view.kind !== 'mission' || view.id !== v)) setView({ kind: 'mission', id: v }) })
  const section = sectionOf(view)
  const immersive = view.kind === 'interview'
  const rootRef = useRef<HTMLDivElement>(null)
  // track the visual viewport (it shrinks when the phone keyboard opens) and give its height to the layout
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    // The module scrolls inside itself (#ms-main), so the page never needs its own scrollbars. Without this, a module
    // a fraction of a pixel taller than the window (the news bar above it has a fractional height at some zoom levels)
    // showed the page's scrollbars, which shrank the visible area, which shrank the module, which hid the scrollbars
    // again: the whole screen shook. The phone's address bar did the same when the page could scroll.
    const html = document.documentElement, body = document.body
    const prev = [html.style.overflow, body.style.overflow]
    html.style.overflow = 'hidden'; body.style.overflow = 'hidden'
    // --ms-vvh: from the module's top (below the host's bars) to the bottom of what is visible; --ms-vvh-full: the whole visible height
    let last = -1
    const recent: { h: number; t: number }[] = []
    const set = () => {
      const top = Math.max(0, rootRef.current?.getBoundingClientRect().top ?? 0)
      const h = Math.floor(vv.height - top)
      if (h === last) return
      // a value that keeps coming back within a second and a half is a loop, not a real change: keep the larger one
      const now = performance.now()
      while (recent.length && now - recent[0].t > 1500) recent.shift()
      if (recent.filter((r) => r.h === h).length >= 2) { if (h < last) return }
      recent.push({ h, t: now })
      last = h
      html.style.setProperty('--ms-vvh', `${h}px`)
      html.style.setProperty('--ms-vvh-full', `${Math.floor(vv.height)}px`)
      // the on-screen keyboard is open: secondary rows of the answer box step aside (see .ms-kb-hide)
      rootRef.current?.toggleAttribute('data-kb', vv.height < window.innerHeight - 140)
    }
    set()
    const later = window.setTimeout(set, 400)
    vv.addEventListener('resize', set)
    window.addEventListener('resize', set)
    return () => {
      window.clearTimeout(later); vv.removeEventListener('resize', set); window.removeEventListener('resize', set)
      html.style.removeProperty('--ms-vvh'); html.style.removeProperty('--ms-vvh-full')
      html.style.overflow = prev[0]; body.style.overflow = prev[1]
    }
  }, [])

  return (
    <NavContext.Provider value={{ view, go }}>
      {/* the visible height of the phone (without the browser bars and the keyboard), not 100vh: the answer box stays on screen */}
      <div ref={rootRef} className={`ms-root ${dark ? 'ms-dark' : ''} ${immersive ? 'is-immersive' : ''} flex w-full flex-col overflow-hidden`} style={{ height: 'var(--ms-vvh, 100dvh)' }} dir="rtl">
        <header className="ms-no-print flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-3 py-2.5 sm:px-5" style={{ borderColor: 'var(--ms-line-2)', background: 'var(--ms-panel)', boxShadow: '0 10px 24px -18px rgba(15,23,42,.5)' }}>
          <button className="flex min-w-0 items-center gap-2.5 text-right" onClick={() => go({ kind: 'dashboard' })} aria-label="داشبورد مأموریت‌ها">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full" style={{ background: '#fff', boxShadow: '0 0 0 1.5px var(--ms-accent-soft)' }}>
              <img src={`${import.meta.env.BASE_URL}missions/mission-logo.png`} alt="" width={36} height={36} style={{ objectFit: 'contain' }} />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[14.5px] font-black">مأموریت و بازدید پروژه</span>
              <span className="ms-muted hidden text-[10.5px] sm:block" dir="ltr">Mission · Visit · Debrief · Insight · {BUILD_ID}</span>
            </span>
          </button>

          <div className="ms-topnav-row order-3 hidden basis-full justify-center md:flex">
            <TopNav items={nav} current={section} onGo={go} />
          </div>

          <div className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2">
            {ai.enhanced && (
              // only on very wide screens: below that it pushes the shortcut bar onto a second row
              <span className="hidden 2xl:inline-flex">
                <span className="ms-pill" title="موتور تحلیل پاسخ‌ها">
                  <Sparkles size={12} aria-hidden /> {ai.label}
                </span>
              </span>
            )}
            {!embedded && <ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} />}
          </div>
        </header>

        <StorageErrorBanner />

        <main id="ms-main" className="ms-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-24 pt-4 sm:px-5 md:pb-8" style={immersive ? { padding: 0, overflow: 'hidden' } : undefined}>
          {error && !immersive && <ErrorBanner message={error} onClose={clearError} />}
          {ready && !immersive && view.kind !== 'print' && <PhotoPrompt />}
          {!ready ? (
            <div className="flex h-64 items-center justify-center">
              {loading ? <Loader2 className="animate-spin" style={{ color: 'var(--ms-accent)' }} /> : <p className="ms-muted text-sm">{error ?? 'در حال بارگذاری…'}</p>}
            </div>
          ) : view.kind === 'dashboard' ? (
            <DashboardPage />
          ) : view.kind === 'list' ? (
            <MissionListPage initialFilter={view.filter} />
          ) : view.kind === 'form' ? (
            <MissionFormPage missionId={view.id} />
          ) : view.kind === 'mission' ? (
            <MissionDetailPage id={view.id} open={view.open} focus={view.focus} req={view.req} />
          ) : view.kind === 'interview' ? (
            <InterviewPage id={view.id} />
          ) : view.kind === 'summary' ? (
            <SummaryPage id={view.id} />
          ) : view.kind === 'report' ? (
            <ReportPage id={view.id} />
          ) : view.kind === 'findings' ? (
            <FindingsPage />
          ) : view.kind === 'roles' ? (
            <RolesPage />
          ) : view.kind === 'costs' ? (
            <CostReportPage />
          ) : view.kind === 'rules' ? (
            <AllowanceRulesPage />
          ) : view.kind === 'bale' ? (
            <BaleHistory bots={['missions']} />
          ) : view.kind === 'plans' ? (
            <PlanTemplatesPage />
          ) : view.kind === 'print' ? (
            <PrintPage id={view.id} doc={view.doc} req={view.req} />
          ) : (
            <QuestionSetsPage />
          )}
        </main>

        {!immersive && (
          <nav className="ms-bottom-nav ms-no-print" aria-label="بخش‌ها">
            {nav.map((n) => (
              <button key={n.key} className={section === n.key ? 'is-on' : ''} onClick={() => go(n.view)}>
                <n.icon size={19} aria-hidden />
                {n.label}
              </button>
            ))}
          </nav>
        )}
      </div>
    </NavContext.Provider>
  )
}
