import { PhotoRotator } from '../../../modules/execution/photos/PhotoParts'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useModuleStore, type ModuleKey } from '../../../store/useModuleStore'
import { hasModuleAccess, useModuleAccessStore } from '../../../store/useModuleAccessStore'
import { useMasterDataStore } from '../../../modules/masterdata/store/useMasterDataStore'
import { useProjectContextStore } from '../../../store/useProjectContextStore'
import { useNotificationStore } from '../../../store/useNotificationStore'
import { RadarProjectPicker } from './RadarProjectPicker'
import { ProjectNetwork } from './network/ProjectNetwork'
import { useDesktop } from '../launchpad/home/useDesktop'
import { ProjectLine } from './line/ProjectLine'
import { RadarSidebar } from './RadarSidebar'
import { MobileRadar } from './MobileRadar'
import { projectBadges, rememberProject, type ProjectNavItem } from './projectNav'
import { useInboxWork } from '../../../modules/inbox/store/useInboxWork'
import { recordVisit } from './projectVisits'
import './radarShell.css'
import { RadarCockpit } from './RadarCockpit'
import { LandCockpit } from './land/LandCockpit'
import { useRadarPeek } from './radarPeek'

const MENU_KEY = 'farin.workspace.sidebar'
import { blankRadarData, buildRadarData } from './radarLiveData'
import { DEFAULT_RADAR_DATA, buildMockRadarData, type RadarData } from './radarTypes'

export function ProjectRadarPage({ onBack }: { onBack: () => void }) {
  const onComputer = useDesktop()
  const accessibleModules = useModuleAccessStore((s) => s.accessibleModules)

  const mdLoaded = useMasterDataStore((s) => s.loaded)
  const fetchMasterData = useMasterDataStore((s) => s.fetchAll)
  const masterProjects = useMasterDataStore((s) => s.projects)
  const contextProjectId = useProjectContextStore((s) => s.projectId)
  // the whole context follows the chosen project, so modules that filter by portfolio/program agree with it
  const pickProject = (id: string | null) => {
    const p = id ? masterProjects.find((x) => x.id === id) : null
    if (p) { rememberProject(p.id); recordVisit(p.id) }
    useProjectContextStore.setState({ portfolioId: p?.portfolioId ?? null, programId: p?.programId ?? null, projectId: p?.id ?? null, phaseId: null })
  }
  const notifications = useNotificationStore((s) => s.items)
  const projectOf = useNotificationStore((s) => s.projectOf)
  const work = useInboxWork()
  const badgeFor = useMemo(() => projectBadges(notifications, projectOf, contextProjectId, work), [notifications, projectOf, contextProjectId, work])

  useEffect(() => {
    if (!mdLoaded) fetchMasterData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const selectedProject = useMemo(() => masterProjects.find((p) => p.id === contextProjectId) ?? null, [masterProjects, contextProjectId])

  const [data, setData] = useState<RadarData>(() => blankRadarData(DEFAULT_RADAR_DATA))
  const [reloadKey, setReloadKey] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const quiet = useRef(false) // read again behind the figures that are on the page
  useEffect(() => {
    if (!selectedProject) {
      setData(blankRadarData(DEFAULT_RADAR_DATA))
      setRefreshing(false)
      return
    }
    const projectIdCode = selectedProject.projectIdCode || selectedProject.projectCode
    // nothing until the modules answer: an empty picture, never sample figures
    const empty = blankRadarData(buildMockRadarData(selectedProject.id, selectedProject.officialName, projectIdCode))
    if (!quiet.current) setData({ ...empty, reportDateFa: '—', reportDateEn: '—' })
    quiet.current = false
    setRefreshing(true)
    let cancelled = false, later = 0
    buildRadarData(selectedProject.id, selectedProject.officialName, projectIdCode).then((live) => {
      if (cancelled) return
      setData(live); useRadarPeek.getState().put(selectedProject.id, live)
      // an index measured on an earlier day is measured again once the page stands, then the radar is read anew
      const asOf = live.healthDetail && 'asOf' in live.healthDetail ? String(live.healthDetail.asOf) : null
      later = window.setTimeout(() => { void import('../../../modules/healthcenter/lib/healthLoader').then((m) => m.refreshIfOld(selectedProject.id, asOf)).then((fresh) => { if (fresh && !cancelled) { quiet.current = true; setReloadKey((k) => k + 1) } }).catch((e) => console.warn('[radar] health refresh failed', e)) }, 4000)
    }).catch((error) => {
      console.warn('[radar] refresh failed', error)
      if (!cancelled) setData({ ...empty, availability: 'error', reportDateFa: '—', reportDateEn: '—' })
    }).finally(() => { if (!cancelled) setRefreshing(false) })
    return () => {
      cancelled = true; clearTimeout(later)
    }
  }, [selectedProject, reloadKey])

  // Below the `lg` breakpoint the sidebar overlays the page instead of pushing it, and starts closed
  const [isDesktop, setIsDesktop] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 1024)
  // same menu as inside the modules: a strip on desktop (pinned = full panel, remembered), a drawer below 1024px
  const [pinned, setPinned] = useState(() => { try { return localStorage.getItem(MENU_KEY) === 'pinned' } catch { return false } })
  const pin = (v: boolean) => { setPinned(v); try { localStorage.setItem(MENU_KEY, v ? 'pinned' : 'rail') } catch { /* private mode */ } }
  const [drawer, setDrawer] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const onChange = (e: MediaQueryListEvent) => { setIsDesktop(e.matches); setDrawer(false) }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  // phones get their own one-column radar (MobileRadar); the cockpit below is for wider screens
  const [isPhone, setIsPhone] = useState(() => typeof window !== 'undefined' && window.innerWidth < 768)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const on = (e: MediaQueryListEvent) => setIsPhone(e.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  const isVisible = (key: ModuleKey) => hasModuleAccess(accessibleModules, key)
  const handleNavClick = (item: ProjectNavItem) => {
    if (!isDesktop) setDrawer(false)
    if (!item.module) { window.scrollTo({ top: 0, behavior: 'smooth' }); return }
    useModuleStore.getState().enterModule(item.module, 'project', item.entry)
  }

  if (!contextProjectId || (mdLoaded && !selectedProject)) {
    return onComputer ? <ProjectNetwork onPick={pickProject} onBack={onBack} /> : <RadarProjectPicker onPick={pickProject} onBack={onBack} />
  }

  if (isPhone && selectedProject) {
    return (
      <MobileRadar project={selectedProject} data={data} canSee={isVisible} badgeFor={badgeFor} onItem={handleNavClick} onSwitch={() => pickProject(null)} onHome={onBack} />
    )
  }

  // a computer gets the land of problems; a tablet keeps the cards
  const Cockpit = onComputer ? LandCockpit : RadarCockpit
  return (
    <div className="relative min-h-screen w-screen overflow-x-clip" style={{ background: 'var(--bg-app)' }}>
      <div className="relative z-10 transition-[margin] duration-300" style={{ marginRight: onComputer ? 88 : isDesktop ? (pinned ? 'var(--pm-pinned, 320px)' : 'var(--pm-rail, 88px)') : 0 }}>
        <Cockpit
          data={data}
          projectName={selectedProject?.officialName ?? data.projectName}
          projectCode={selectedProject ? selectedProject.projectIdCode || selectedProject.projectCode : data.projectIdCode}
          sidebarOpen={onComputer || isDesktop || drawer}
          onOpenSidebar={() => setDrawer(true)}
          onBack={onBack}
          onOpen={(m) => useModuleStore.getState().enterModule(m, 'project')}
          onRefresh={() => setReloadKey((k) => k + 1)}
          refreshing={refreshing}
          canSee={isVisible}
        />
        {selectedProject && <div className="rc-photos"><PhotoRotator projectId={selectedProject.id} height={300} onOpenGallery={() => { useModuleStore.getState().enterModule('execution', 'project', 'photos') }} /></div>}
      </div>
      {selectedProject && (onComputer ? <ProjectLine project={selectedProject} active="overview" canSee={isVisible} badgeFor={badgeFor} onItem={handleNavClick} onSwitch={() => pickProject(null)} onHome={onBack} /> :
        <RadarSidebar project={selectedProject} active="overview" canSee={isVisible} badgeFor={badgeFor} desktop={isDesktop} pinned={pinned} onPin={pin}
          mobileOpen={drawer} onMobileClose={() => setDrawer(false)} onItem={handleNavClick} onSwitch={() => pickProject(null)} onHome={onBack} />
      )}
    </div>
  )
}
