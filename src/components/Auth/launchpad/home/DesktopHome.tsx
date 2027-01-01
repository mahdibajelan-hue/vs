import { lazy, Suspense, useMemo, useState } from 'react'
import { ArrowLeft, Inbox, Mail, Radar, Search } from 'lucide-react'
import type { ModuleKey } from '../../../../store/useModuleStore'
import { useSearchStore } from '../../../search/GlobalSearch'
import { MODULE_CATALOG } from '../../../search/moduleCatalog'
import { useCorStore } from '../../../../modules/correspondence/store/useCorStore'
import { computeStats } from '../../../../modules/inbox/lib/stats'
import { selectVisible, useInboxStore } from '../../../../modules/inbox/store/useInboxStore'
import { SOURCE_LABEL_FA } from '../../../../modules/inbox/types'
import { useAssistant } from '../../../../modules/assistant/store'
import { IcAttendance, IcCompetency, IcEstimate, IcMission, IcOffice, IcPortfolio, IcRoutePlanner, IcSmartReport, IcUsersAdmin } from '../hubIcons'
import { IcLetter } from '../../radar/industryIcons'
import { Header } from '../Header'
import { FlareFlames } from './FlareFlames'
import { aimRadar, type HomeModule, useHomeModules } from './homeModules'
import scene from './scene.webp'
import './desktopHome.css'

// the picture of the assistant is fetched only for its members
const AvidHome = lazy(() => import('../../../../modules/assistant/figure/AvidHome').then((m) => ({ default: m.AvidHome })))
const fa = (n: number) => n.toLocaleString('fa-IR')
const TOOL: Record<HomeModule, { name: string; Icon: typeof IcLetter }> = {
  executive: { name: 'سبد پروژه‌ها', Icon: IcPortfolio }, reporting: { name: 'گزارش هوشمند', Icon: IcSmartReport }, routeplanner: { name: 'مسیریابی', Icon: IcRoutePlanner }, estimator: { name: 'برآورد', Icon: IcEstimate },
  correspondence: { name: 'مکاتبات', Icon: IcLetter }, office: { name: 'جلسات', Icon: IcOffice }, missions: { name: 'مأموریت', Icon: IcMission }, supervision: { name: 'حضور نظارت', Icon: IcAttendance }, competency: { name: 'شایستگی', Icon: IcCompetency }, admin: { name: 'کاربران', Icon: IcUsersAdmin },
}
/** the dock's groups: steering, planning, daily work, people */
const GROUPS: HomeModule[][] = [['executive', 'reporting'], ['routeplanner', 'estimator'], ['correspondence', 'office', 'missions', 'supervision'], ['competency', 'admin']]
/** the tips of the two flares in scene.webp (per cent), printed by scripts/home-scene/render.cjs */
const FLAMES: { at: [number, number]; size: number }[] = [{ at: [90.73, 30.37], size: 6.4 }, { at: [28.1, 37.53], size: 3.6 }]

/**
 * The home page on a computer: one evening scene with every kind of project in it (offshore platform, pipeline, compressor
 * and metering station, telecom mast, refinery), the way to any place at its centre and the tools in a dock below. It is
 * always dark; the light and dark themes belong to the modules. Phones and tablets keep the tiles (ModuleLaunchpad).
 */
export function DesktopHome({ onSelect }: { onSelect: (key: 'radar' | ModuleKey) => void }) {
  const { visible, countFor, projectCount } = useHomeModules()
  const items = useInboxStore((s) => s.items), snoozed = useInboxStore((s) => s.snoozed), loaded = useInboxStore((s) => s.loadedOnce), setOpen = useInboxStore((s) => s.setOpen), setFilter = useInboxStore((s) => s.setFilter)
  const letters = useCorStore((s) => s.work.length)
  const st = useMemo(() => computeStats(selectVisible({ items, snoozed })), [items, snoozed])
  const [shown, setShown] = useState(false), member = useAssistant((s) => !!s.me)
  const inbox = (source = 'all') => { setFilter({ source: source as never, group: 'all', bucket: 'all', urgentOnly: false, project: '', q: '' }); setOpen(true, null, 'inbox') }
  const top = st.bySource.slice(0, 4), rest = st.total - top.reduce((n, [, v]) => n + v, 0), groups = GROUPS.map((g) => g.filter((k) => visible.includes(k))).filter((g) => g.length)
  return (
    <div className="dh">
      <div className="dh-scene" data-shown={shown || undefined}>
        <img src={scene} alt="" width={2880} height={1620} decoding="async" onLoad={() => setShown(true)} />
        <FlareFlames flames={FLAMES} />
        <div className="dh-sign"><button type="button" className="dh-press" onClick={() => { aimRadar(null); onSelect('radar') }}>
          <Radar size={34} aria-hidden /><span><b>رادار پروژه‌ها</b><small>{projectCount ? `${fa(projectCount)} مورد در پروژه‌ها` : 'اتاق فرمان هر پروژه'}</small></span><ArrowLeft size={18} aria-hidden />
        </button></div>
      </div>
      <Header scene />
      <main className="dh-main">
        <h1>{!loaded ? 'از کجا شروع کنیم؟' : st.urgent ? <><em>{fa(st.urgent)} کار فوری</em> دارید. از کجا شروع کنیم؟</> : st.total ? <>{fa(st.total)} کار باز دارید. از کجا شروع کنیم؟</> : 'کار بازی ندارید. کجا برویم؟'}</h1>
        <div className="dh-cmd">
          <button type="button" className="dh-find" onClick={() => useSearchStore.getState().setOpen(true)}><Search size={22} aria-hidden /><span>ابزار، پروژه یا کار خود را پیدا کنید</span><kbd dir="ltr">Ctrl K</kbd></button>
          <button type="button" className="dh-go dh-press" onClick={() => inbox()}><Inbox size={20} aria-hidden /> باز کردن کارتابل</button>
        </div>
        <div className="dh-work" aria-label="کارهای باز شما">
          {letters > 0 && <button type="button" className="dh-press" onClick={() => setOpen(true, null, 'letters')}><Mail size={16} aria-hidden /><b>{fa(letters)}</b> نامه</button>}
          {loaded && top.map(([k, v]) => <button key={k} type="button" className="dh-press" onClick={() => inbox(k)}><b>{fa(v)}</b> {SOURCE_LABEL_FA[k]}</button>)}
          {loaded && rest > 0 && <button type="button" className="dh-press" onClick={() => inbox()}><b>{fa(rest)}</b> سایر</button>}
        </div>
      </main>
      {member && <Suspense fallback={null}><AvidHome /></Suspense>}
      {groups.length > 0 && <nav className="dh-dock" aria-label="ابزارهای سازمانی">{groups.map((g) => <div key={g[0]}>{g.map((k) => { const { name, Icon } = TOOL[k], full = MODULE_CATALOG.find((m) => m.key === k)?.fa ?? name, n = countFor(k); return (
        <button key={k} type="button" className="dh-press" onClick={() => onSelect(k)} aria-label={n ? `${full}، ${fa(n)} مورد منتظر شما` : full}><Icon size={30} aria-hidden /><span>{name}</span>{n > 0 && <i>{fa(n)}</i>}{full !== name && <small role="presentation">{full}</small>}</button>) })}</div>)}</nav>}
    </div>
  )
}
