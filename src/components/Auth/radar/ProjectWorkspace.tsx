import { useEffect, useState, type ReactNode } from 'react'
import { PanelRightOpen } from 'lucide-react'
import { useModuleStore, type ModuleKey } from '../../../store/useModuleStore'
import { useProjectContextStore } from '../../../store/useProjectContextStore'
import { hasModuleAccess, useModuleAccessStore } from '../../../store/useModuleAccessStore'
import { useNotificationStore } from '../../../store/useNotificationStore'
import { useInboxWork } from '../../../modules/inbox/store/useInboxWork'
import { useMasterDataStore } from '../../../modules/masterdata/store/useMasterDataStore'
import { useDesktop } from '../launchpad/home/useDesktop'
import { ProjectLine } from './line/ProjectLine'
import { RadarSidebar } from './RadarSidebar'
import { PROJECT_NAV, navModule, projectBadges, type ProjectNavItem } from './projectNav'
import './radarShell.css'

const KEY = 'farin.workspace.sidebar'
const wide = () => typeof window !== 'undefined' && window.innerWidth >= 1024

/**
 * اتاق فرمان پروژه — a project module opened from the radar keeps the radar's sidebar beside it, with the project fixed.
 * The module itself already scopes to `useProjectContextStore`; its own project picker is hidden here (see .pws-main in radarShell.css).
 */
export function ProjectWorkspace({ children }: { children: ReactNode }) {
  const active = useModuleStore((s) => s.activeModule)
  const projectId = useProjectContextStore((s) => s.projectId)
  const project = useMasterDataStore((s) => s.projects.find((p) => p.id === projectId) ?? null)
  const access = useModuleAccessStore((s) => s.accessibleModules)
  const notifications = useNotificationStore((s) => s.items)
  const projectOf = useNotificationStore((s) => s.projectOf)
  const work = useInboxWork()
  /** a computer has the project line; tablets and phones keep the menu below */
  const computer = useDesktop()
  const [desktop, setDesktop] = useState(wide)
  // desktop: the strip is always there; pinned keeps the full panel open (remembered). Below 1024px: a drawer.
  const [pinned, setPinned] = useState(() => { try { return localStorage.getItem(KEY) === 'pinned' } catch { return false } })
  const [drawer, setDrawer] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const on = (e: MediaQueryListEvent) => { setDesktop(e.matches); setDrawer(false) }
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const pin = (v: boolean) => { setPinned(v); try { localStorage.setItem(KEY, v ? 'pinned' : 'rail') } catch { /* private mode */ } }

  // the module keeps its place in the page while the project list is still arriving: leaving it out of this frame until then
  // mounted every module twice, and read its data twice
  if (!project) return <div>{children}</div>

  const activeId = PROJECT_NAV.flatMap((g) => g.items).find((i) => active && !i.entry && i.module === navModule(active))?.id ?? ''
  const onItem = (item: ProjectNavItem) => {
    if (!desktop) setDrawer(false)
    const store = useModuleStore.getState()
    if (item.id === 'overview') store.backToRadar()
    else if (item.module && (item.entry || item.module !== (active && navModule(active)))) store.enterModule(item.module, 'project', item.entry)
  }

  const menu = {
    project, active: activeId, canSee: (k: ModuleKey) => hasModuleAccess(access, k), badgeFor: projectBadges(notifications, projectOf, projectId, work), onItem,
    onSwitch: () => { useProjectContextStore.getState().clear(); useModuleStore.getState().backToRadar() }, onHome: () => useModuleStore.getState().exitToHub(),
  }

  return (
    <div className={`pws-main ${computer ? 'is-rail' : desktop ? (pinned ? 'is-pinned' : 'is-rail') : ''}`}>
      {children}
      {computer ? <ProjectLine {...menu} /> : <>
      {!desktop && !drawer && (
        <button type="button" className="pws-tab" onClick={() => setDrawer(true)} title={`منوی پروژه — ${project.officialName}`} aria-label="باز کردن منوی پروژه">
          <PanelRightOpen size={15} aria-hidden />
          <span>منوی پروژه</span>
        </button>
      )}
      <RadarSidebar
        {...menu}
        desktop={desktop}
        pinned={pinned}
        onPin={pin}
        mobileOpen={drawer}
        onMobileClose={() => setDrawer(false)}
      />
      </>}
    </div>
  )
}
