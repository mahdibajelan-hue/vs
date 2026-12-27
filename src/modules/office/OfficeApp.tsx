import { useCallback, useEffect, useState } from 'react'
import { BarChart3, type LucideIcon, CalendarDays, CalendarHeart, ClipboardList, Gavel, LayoutDashboard, PhoneIncoming, Plus, Settings2, UsersRound } from 'lucide-react'
import { useTabIndicator } from '../../components/common/useTabIndicator'
import { ModuleHeaderActions } from '../../components/common/ModuleHeaderActions'
import { NavScroller } from '../../components/common/NavScroller'
import { useRemembered } from '../../lib/navMemory'
import { useDeepLinkStore } from '../../store/useDeepLinkStore'
import { useOfficeStore, type OfcMeeting, type OfcItem } from './store/useOfficeStore'
import { dayKey } from './lib/schedule'
import { DashboardPage } from './pages/DashboardPage'
import { RequestsPage } from './pages/RequestsPage'
import { MeetingsPage } from './pages/MeetingsPage'
import { ItemsPage } from './pages/ItemsPage'
import { SettingsPage } from './pages/SettingsPage'
import { ReportsPage } from './pages/ReportsPage'
import { CommitteesPage } from './pages/CommitteesPage'
import { MyMeetingsPage } from './pages/MyMeetingsPage'
import { RequestForm } from './components/RequestForm'
import { MeetingForm } from './components/MeetingForm'
import { ItemForm } from './components/ItemForm'
import { OfficeMark } from './components/ui'
import { MinutesCenter } from './minutes/MinutesCenter'
import './office.css'

type Tab = 'dash' | 'requests' | 'meetings' | 'committees' | 'mine' | 'minutes' | 'items' | 'reports' | 'settings'
const TABS: Tab[] = ['dash', 'requests', 'meetings', 'committees', 'mine', 'minutes', 'items', 'reports', 'settings']
const NAV: { key: Tab; label: string; icon: LucideIcon }[] = [
  { key: 'dash', label: 'داشبورد دفتر', icon: LayoutDashboard },
  { key: 'requests', label: 'تماس‌ها و درخواست‌ها', icon: PhoneIncoming },
  { key: 'meetings', label: 'جلسات و تقویم', icon: CalendarDays },
  { key: 'committees', label: 'کارگروه‌ها و کمیته‌ها', icon: UsersRound },
  { key: 'mine', label: 'جلسات من', icon: CalendarHeart },
  { key: 'minutes', label: 'صورت‌جلسات و مصوبات', icon: Gavel },
  { key: 'items', label: 'امور مهم و پیگیری‌ها', icon: ClipboardList },
  { key: 'reports', label: 'گزارش‌ها', icon: BarChart3 },
  { key: 'settings', label: 'تنظیمات ارتباطات', icon: Settings2 },
]
const ROLE_FA = { executive: 'مجری طرح', manager: 'مسئول دفتر', admin: 'مدیر سامانه' } as const

type Open =
  | { kind: 'request'; id?: string; /** open on «تعیین وقت» */ ask?: boolean }
  | { kind: 'meeting'; id?: string; initial?: Partial<OfcMeeting> }
  | { kind: 'item'; id?: string; initial?: Partial<OfcItem> }

/**
 * «سامانه هوشمند مدیریت دفاتر و صورت‌جلسات»: one office — the project executive and the office managers named in the settings.
 * Three working tables (calls and meeting requests, meetings and commitments, important items), the Jalali calendar
 * with conflict checks and free-slot suggestions, and in-app reminders through the bell. The rules (who confirms and
 * moves a meeting, closing with a result, history of changes) are kept by the database; see supabase/office/001_core.sql.
 */
export function OfficeApp({ onExitToHub }: { onExitToHub: () => void; onBackToRadar?: () => void }) {
  const st = useOfficeStore()
  const [tab, setTab] = useRemembered<Tab>('tab', 'dash', (v) => typeof v === 'string' && TABS.includes(v as Tab), 'tab')
  const [open, setOpen] = useState<Open | null>(null)
  const [focusDay, setFocusDay] = useState<string | null>(null)
  const [minutesOpen, setMinutesOpen] = useState<string | null>(null)
  const [minutesFrom, setMinutesFrom] = useState<string | null>(null)
  const clearMinutesFrom = useCallback(() => setMinutesFrom(null), [])
  const tabs = useTabIndicator<HTMLElement>(tab)
  useEffect(() => { void st.load() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [])
  // keep the page current: Google's changes and other people's work show up without reloading
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') void useOfficeStore.getState().refresh() }
    const t = setInterval(tick, 60_000)
    window.addEventListener('focus', tick)
    return () => { clearInterval(t); window.removeEventListener('focus', tick) }
  }, [])
  // back from Google's sign-in: the settings page shows the result
  useEffect(() => { if (new URLSearchParams(window.location.search).has('gcal')) setTab('settings') /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [])

  // a bell item / search hit names a record of this module: open it once the data is here
  const pending = useDeepLinkStore((s) => s.pending)
  useEffect(() => {
    if (!st.loaded || pending?.module !== 'office') return
    const id = pending.recordId
    useDeepLinkStore.getState().clear()
    if (st.requests.some((r) => r.id === id)) { setTab('requests'); setOpen({ kind: 'request', id }) }
    else if (st.meetings.some((m) => m.id === id)) { const m = st.meetings.find((x) => x.id === id)!; setTab('meetings'); setFocusDay(dayKey(new Date(m.starts_at))); setOpen({ kind: 'meeting', id }) }
    else if (st.items.some((i) => i.id === id)) { setTab('items'); setOpen({ kind: 'item', id }) }
    else { setTab('minutes'); setMinutesOpen(id) }   // the bell's minutes items (approve, sign, published)
  }, [st.loaded, pending, st.requests, st.meetings, st.items, setTab])

  const close = useCallback(() => setOpen(null), [])
  const clearMinutesOpen = useCallback(() => setMinutesOpen(null), [])
  const openRec = (kind: 'request' | 'meeting' | 'item', id: string) => setOpen({ kind, id } as Open)
  const newRec = (kind: 'request' | 'meeting' | 'item') => setOpen({ kind } as Open)

  const role = st.role
  // people outside the office reach «جلسات من» and «صورت‌جلسات و مصوبات» (what they may see is decided by the database)
  const minutesOnly = st.loaded && !role
  // «جلسات من» only for those allowed to set up meetings (the office and the unit heads)
  const nav = (minutesOnly ? NAV.filter((n) => n.key === 'mine' || n.key === 'minutes') : NAV).filter((n) => n.key !== 'mine' || st.canOwn)
  const shown: Tab = minutesOnly ? (tab === 'mine' && st.canOwn ? 'mine' : st.canOwn && tab !== 'minutes' ? 'mine' : 'minutes') : tab === 'mine' && !st.canOwn ? 'dash' : tab
  return (
    <div className="ofc" dir="rtl" data-tab={shown}>
      <header className="ofc-top">
        <div className="ofc-brand">
          <span className="ofc-brand-ico"><OfficeMark size={21} /></span>
          <span><b>سامانه هوشمند مدیریت دفاتر و صورت‌جلسات</b><small>{role ? `نقش شما: ${ROLE_FA[role]}` : minutesOnly ? 'جلسات من، صورت‌جلسات و مصوبات' : 'تماس‌ها، جلسات، تقویم و پیگیری‌ها'}</small></span>
        </div>
        <div className="ofc-top-end"><ModuleHeaderActions onExitToHub={onExitToHub} hideModuleHome /></div>
      </header>
      {(role || minutesOnly) && <NavScroller label="بخش‌ها"><nav className="ofc-tabs" aria-label="بخش‌ها" ref={tabs.list}>
        <span className="ofc-tab-ind" ref={tabs.indicator} aria-hidden />
        {nav.map(({ key, label, icon: I }) => <button key={key} type="button" className={`ofc-tab ${shown === key ? 'is-on' : ''}`} data-k={key} aria-current={shown === key ? 'page' : undefined} onClick={() => setTab(key)}><I size={15} aria-hidden />{label}</button>)}
      </nav></NavScroller>}
      <main className="ofc-main" key={st.loaded ? shown : 'loading'}>
        {st.loading && !st.loaded ? <Skeleton />
          : st.error ? <div className="ofc-empty"><b>اطلاعات دفتر خوانده نشد</b><p>{st.error}</p><button type="button" className="ofc-btn" onClick={() => void st.load()}>تلاش دوباره</button></div>
          : shown === 'mine' ? <MyMeetingsPage onMinutes={(id) => { setTab('minutes'); setMinutesFrom(id) }} />
          : shown === 'minutes' ? <MinutesCenter openId={minutesOpen} onOpened={clearMinutesOpen} fromMeeting={minutesFrom} onFromMeeting={clearMinutesFrom} />
          : !role ? <div className="ofc-empty"><b>این بخش ویژهٔ دفتر مجری طرح است</b><p>فقط مجری طرح و مسئولان دفتر که مدیر سامانه در تنظیمات این ماژول تعیین کرده است، به تماس‌ها و جلسات دسترسی دارند.</p></div>
          : !st.settings ? null
          : tab === 'dash' ? <DashboardPage onOpen={openRec} onNew={newRec} onTab={setTab} />
          : tab === 'requests' ? <RequestsPage onOpen={(id) => openRec('request', id)} onAsk={(id) => setOpen({ kind: 'request', id, ask: true })} onNew={() => newRec('request')} />
          : tab === 'meetings' ? <MeetingsPage focusDay={focusDay} onOpen={(id) => openRec('meeting', id)} onRequest={(id) => openRec('request', id)}
            onNew={(iso, extra) => setOpen({ kind: 'meeting', initial: iso || extra ? { ...(iso ? { starts_at: iso, ends_at: new Date(new Date(iso).getTime() + 3600000).toISOString() } : {}), ...extra } : undefined })} />
          : tab === 'committees' ? <CommitteesPage onOpenMeeting={(id) => { const m = st.meetings.find((x) => x.id === id); setTab('meetings'); if (m) setFocusDay(dayKey(new Date(m.starts_at))); setOpen({ kind: 'meeting', id }) }} />
          : tab === 'items' ? <ItemsPage onOpen={(id) => openRec('item', id)} onNew={() => newRec('item')} />
          : tab === 'reports' ? <ReportsPage />
          : <SettingsPage />}
      </main>
      {role && st.settings && tab !== 'settings' && tab !== 'reports' && tab !== 'minutes' && tab !== 'committees' && tab !== 'mine' && <QuickAdd onPick={newRec} />}

      {open?.kind === 'request' && <RequestForm key={open.id ?? 'new'} ask={open.ask} request={open.id ? st.requests.find((r) => r.id === open.id) : undefined} onClose={close}
        onOpenMeeting={(id) => { setTab('meetings'); const m = useOfficeStore.getState().meetings.find((x) => x.id === id); if (m) setFocusDay(dayKey(new Date(m.starts_at))); setOpen({ kind: 'meeting', id }) }} />}
      {open?.kind === 'meeting' && <MeetingForm key={open.id ?? 'new'} meeting={open.id ? st.meetings.find((m) => m.id === open.id) : undefined} initial={open.initial} onClose={close}
        onMinutes={(id) => { setOpen(null); setTab('minutes'); setMinutesFrom(id) }} />}
      {open?.kind === 'item' && <ItemForm key={open.id ?? 'new'} item={open.id ? st.items.find((i) => i.id === open.id) : undefined} initial={open.initial} onClose={close} />}
    </div>
  )
}

/** the always-reachable «ثبت سریع» button: a call, a meeting or an item in two taps */
function QuickAdd({ onPick }: { onPick: (k: 'request' | 'meeting' | 'item') => void }) {
  const [on, setOn] = useState(false)
  // once the page moves, the button folds to its «+» so it covers as little as possible; back at the top it says its name again
  const [mini, setMini] = useState(false)
  useEffect(() => {
    const f = (e: Event) => { const t = e.target as HTMLElement | Document; const y = t instanceof Document ? window.scrollY : t.scrollTop; setMini(y > 40) }
    document.addEventListener('scroll', f, { capture: true, passive: true })
    return () => document.removeEventListener('scroll', f, { capture: true })
  }, [])
  useEffect(() => { if (!on) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOn(false) }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [on])
  return (
    <div className={`ofc-fab-wrap${mini && !on ? ' is-mini' : ''}`}>
      {on && <div className="ofc-fab-menu" role="menu">
        <button type="button" role="menuitem" onClick={() => { setOn(false); onPick('request') }}><PhoneIncoming size={16} aria-hidden /> تماس یا درخواست</button>
        <button type="button" role="menuitem" onClick={() => { setOn(false); onPick('meeting') }}><CalendarDays size={16} aria-hidden /> جلسه</button>
        <button type="button" role="menuitem" onClick={() => { setOn(false); onPick('item') }}><ClipboardList size={16} aria-hidden /> مورد مهم</button>
      </div>}
      <button type="button" className="ofc-fab" aria-label="ثبت سریع" title="ثبت سریع" aria-expanded={on} aria-haspopup="menu" onClick={() => setOn((v) => !v)}><Plus size={20} aria-hidden /><span>ثبت سریع</span></button>
    </div>
  )
}

function Skeleton() {
  return (
    <div className="ofc-dash" aria-busy="true">
      <span className="ofc-sr">در حال بارگذاری دفتر…</span>
      <div className="ofc-skel" style={{ height: 180 }} />
      <div className="ofc-kpis">{[0, 1, 2, 3].map((i) => <div key={i} className="ofc-skel" style={{ height: 72 }} />)}</div>
      <div className="ofc-skel" style={{ height: 220 }} />
    </div>
  )
}
