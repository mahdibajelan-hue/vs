import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ChefHat, ClipboardCheck, FileBarChart2, Loader2, MapPin, Settings2, UsersRound, UtensilsCrossed } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useMasterDataStore } from '../masterdata/store/useMasterDataStore'
import { useProjectContextStore } from '../../store/useProjectContextStore'
import { StorageErrorBanner } from '../../components/Layout/StorageErrorBanner'
import { ModuleHeaderActions } from '../../components/common/ModuleHeaderActions'
import { resetModuleScroll, revealTab } from '../../lib/revealTab'
import '../issues/issues.css'
import './supervision.css'
import { useSupervisionStore } from './store/useSupervisionStore'
import { thisMonth, type Ym } from './lib/svMonth'
import { MonthPage } from './pages/MonthPage'
import { MyCheckinPage, loadMyLinks, type MyLink } from './pages/MyCheckinPage'
import { useRemembered } from '../../lib/navMemory'
import { NavScroller } from '../../components/common/NavScroller'
import { supabase } from '../../lib/supabaseClient'

const FacilitiesPage = lazy(() => import('./pages/FacilitiesPage').then((m) => ({ default: m.FacilitiesPage })))
const ReportPage = lazy(() => import('./pages/ReportPage').then((m) => ({ default: m.ReportPage })))
const MenuPage = lazy(() => import('./pages/MenuPage').then((m) => ({ default: m.MenuPage })))
const RosterPage = lazy(() => import('./pages/RosterPage').then((m) => ({ default: m.RosterPage })))
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })))

type Tab = 'me' | 'month' | 'facilities' | 'menu' | 'report' | 'roster' | 'settings'
const NAV: { id: Tab; label: string; icon: LucideIcon; color: string }[] = [
  { id: 'me', label: 'ورود و خروج من', icon: MapPin, color: '#4ade80' },
  { id: 'month', label: 'حضور و غیاب', icon: CalendarDays, color: '#22d3ee' },
  { id: 'facilities', label: 'تسهیلات', icon: UtensilsCrossed, color: '#f59e0b' },
  { id: 'menu', label: 'منوی غذا', icon: ChefHat, color: '#fb7185' },
  { id: 'report', label: 'گزارش ماه', icon: FileBarChart2, color: '#a78bfa' },
  { id: 'roster', label: 'نفرات و خودروها', icon: UsersRound, color: '#34d399' },
  { id: 'settings', label: 'تنظیمات', icon: Settings2, color: '#94a3b8' },
]
const PROJECT_KEY = 'sv.project'
const safeGet = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const safeSet = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

/** حضور و غیاب دستگاه نظارت — daily attendance of supervisors and employer representatives, meals, rented cars, monthly payroll report. */
export function SupervisionApp({ onExitToHub, onBackToRadar }: { onExitToHub: () => void; onBackToRadar: () => void }) {
  const projects = useMasterDataStore((s) => s.projects)
  const mdLoaded = useMasterDataStore((s) => s.loaded)
  const fetchMasterData = useMasterDataStore((s) => s.fetchAll)
  const contextProjectId = useProjectContextStore((s) => s.projectId)
  const load = useSupervisionStore((s) => s.load)
  const loading = useSupervisionStore((s) => s.loading)
  const error = useSupervisionStore((s) => s.error)
  const [tab, setTab] = useRemembered<Tab>('tab', 'month', (v) => typeof v === 'string' && NAV.some((x) => x.id === v), 'tab')
  const [projectId, setProjectId] = useRemembered<string | null>('projectId', null, (v) => v === null || typeof v === 'string', 'p')
  const [month, setMonth] = useState<Ym>(thisMonth())
  // people linked to the signed-in account check in with their phone; for them that page comes first
  const [links, setLinks] = useState<MyLink[] | null>(null)
  // re-read whenever an account is linked or unlinked in «تنظیمات», so the tab appears without leaving the module
  const linkKey = useSupervisionStore((s) => s.people.filter((p) => p.userId).map((p) => `${p.id}:${p.userId}:${p.active}`).join(','))
  const firstLinks = useRef(true)
  const picked = useRef(false)
  const lastLinkKey = useRef<string | null>(null)
  useEffect(() => {
    // the first people load turns the key from '' into the real list: that is not a change worth a second request
    const prev = lastLinkKey.current
    lastLinkKey.current = linkKey
    if (prev !== null && (prev === '' || linkKey === '' || prev === linkKey)) return
    void loadMyLinks().then((l) => {
      setLinks(l)
      // the phone page comes first for linked people — unless they already picked a tab while this was loading
      if (firstLinks.current && l.length && !picked.current) setTab('me')
      firstLinks.current = false
    })
  }, [linkKey])

  useEffect(() => { if (!mdLoaded) void fetchMasterData() }, [mdLoaded, fetchMasterData])
  useEffect(() => {
    if (!projects.length || projectId) return
    const saved = safeGet(PROJECT_KEY)
    setProjectId([contextProjectId, saved].find((id) => id && projects.some((p) => p.id === id)) ?? projects[0].id)
  }, [projects, projectId, contextProjectId])
  // who runs this project's supervision sees the whole module; a supervisor sees only their own check-in
  const [access, setAccess] = useState<{ manage: boolean } | null>(null)
  useEffect(() => {
    if (!projectId) return
    let live = true
    setAccess(null)
    void supabase.rpc('sv_my_access', { p_project: projectId }).then(({ data, error }) => {
      // an older server without the function: keep the module as it was
      if (live) setAccess(error ? { manage: true } : { manage: !!(data as { manage?: boolean } | null)?.manage })
    })
    return () => { live = false }
  }, [projectId])
  const manage = access?.manage ?? false
  const linkedHere = (links ?? []).some((l) => l.project_id === projectId)
  // a supervisor of this project (not running it) sees their own attendance, facilities and the menu; the server gives
  // them only their own rows
  const OWN_TABS: Tab[] = ['me', 'month', 'facilities', 'menu']
  useEffect(() => { useSupervisionStore.setState({ manage }) }, [manage])
  useEffect(() => { if (projectId && access && (manage || linkedHere)) { safeSet(PROJECT_KEY, projectId); void load(projectId) } }, [projectId, access, manage, linkedHere, load])
  useEffect(() => { if (access && !access.manage && !(linkedHere && OWN_TABS.includes(tab)) && tab !== 'me') setTab('me') }, [access, tab, linkedHere]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { resetModuleScroll(); revealTab('.im-nav-tab[aria-selected="true"]') }, [tab])

  const project = useMemo(() => projects.find((p) => p.id === projectId), [projects, projectId])
  const body = () => {
    if (tab === 'me') return links === null ? null : links.length === 0 && access && !access.manage
      ? <div className="im-card im-empty">حساب شما به نفری از دستگاه نظارت این پروژه وصل نیست و به اطلاعات حضور و غیاب دیگران هم دسترسی ندارید. اگر ناظر کارگاهی هستید، از مدیر سامانه بخواهید حساب شما را در «ساختار و تیم» پروژه جلوی نامتان ثبت کند؛ اگر سمت دیگری دارید، در «تنظیمات ← چه کسی حضور همه را می‌بیند؟» شما را به فهرست حضور اضافه کند.</div>
      : <MyCheckinPage links={links} onGoMonth={manage ? () => { picked.current = true; setTab('month') } : undefined} />
    if (projectId && !access) return <div className="im-skeleton" style={{ height: 240 }} />
    if (!projectId) return <div className="im-card im-empty">{mdLoaded && !projects.length ? 'ابتدا از «اطلاعات پایه» یک پروژه تعریف کنید.' : 'در حال بارگذاری پروژه‌ها…'}</div>
    switch (tab) {
      case 'month': return <MonthPage month={month} onMonth={setMonth} onGoRoster={() => setTab('roster')} onGoReport={() => setTab('report')} />
      case 'facilities': return <FacilitiesPage month={month} onMonth={setMonth} onGoReport={() => setTab('report')} />
      case 'menu': return <MenuPage />
      case 'report': return <ReportPage month={month} onMonth={setMonth} projectName={project?.officialName ?? ''} />
      case 'roster': return <RosterPage />
      case 'settings': return <SettingsPage month={month} onMonth={setMonth} />
      default: return null
    }
  }

  return (
    <div className="im-root sv-root" dir="rtl">
      <header className="im-head no-print">
        <div className="im-head-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
            <span className="im-logo" aria-hidden style={{ background: 'linear-gradient(135deg, #22d3ee, #0e7490 70%, #155e75)', boxShadow: '0 10px 22px -10px #0891b2, inset 0 1px 0 rgba(255,255,255,.35)' }}><ClipboardCheck size={22} /></span>
            <div style={{ minWidth: 0, lineHeight: 1.3 }}>
              <h1 className="im-head-title">حضور و غیاب دستگاه نظارت</h1>
              <p className="im-head-eyebrow">Site Supervision Attendance</p>
            </div>
          </div>
          <div className="im-actions" style={{ minWidth: 0 }}>
            {projects.length > 0 && (manage || projects.length > 1) && (
              <select className="im-select-pill" value={projectId ?? ''} onChange={(e) => setProjectId(e.target.value || null)} aria-label="پروژه">
                {projects.map((p) => <option key={p.id} value={p.id}>{p.officialName}</option>)}
              </select>
            )}
            <ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} />
          </div>
        </div>
        <NavScroller label="بخش‌های حضور و غیاب دستگاه نظارت"><nav className="im-nav" role="tablist" aria-label="بخش‌های حضور و غیاب دستگاه نظارت">
          {(!manage ? NAV.filter((n) => n.id === 'me' || (linkedHere && OWN_TABS.includes(n.id))).sort((a, b) => (a.id === 'me' ? -1 : b.id === 'me' ? 1 : 0)) : (links?.length ?? 0) > 0 ? NAV : [...NAV.filter((n) => n.id !== 'me'), NAV[0]]).map((n) => (
            <button key={n.id} role="tab" aria-selected={tab === n.id} className="im-nav-tab" style={{ ['--c' as string]: n.color }} onClick={() => { picked.current = true; setTab(n.id) }}>
              <n.icon size={15} aria-hidden />{n.label}
            </button>
          ))}
        </nav></NavScroller>
      </header>
      <StorageErrorBanner />
      <main className="im-main" id="im-main">
        <div className="im-page" key={tab}>
          {error && <div className="im-card" role="alert" style={{ marginBottom: 12, color: 'var(--im-coral)', fontWeight: 700 }}>{error}</div>}
          {loading ? (
            <div style={{ display: 'grid', gap: 10 }}>
              <div className="im-skeleton" style={{ height: 120, borderRadius: 18 }} />
              {Array.from({ length: 4 }, (_, k) => <div key={k} className="im-skeleton" style={{ height: 62, borderRadius: 14 }} />)}
              <div style={{ display: 'flex', justifyContent: 'center' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--im-accent)' }} aria-label="در حال بارگذاری" /></div>
            </div>
          ) : <Suspense fallback={<div className="im-skeleton" style={{ height: 240 }} />}>{body()}</Suspense>}
        </div>
      </main>
    </div>
  )
}
