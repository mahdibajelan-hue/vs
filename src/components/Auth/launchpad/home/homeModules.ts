import { useEffect } from 'react'
import { useAuthStore } from '../../../../store/useAuthStore'
import type { ModuleKey } from '../../../../store/useModuleStore'
import { useNotificationStore } from '../../../../store/useNotificationStore'
import { hasModuleAccess, useModuleAccessStore } from '../../../../store/useModuleAccessStore'
import { useOfficeMembership } from '../../../../store/useOfficeMembership'
import { useProjectContextStore } from '../../../../store/useProjectContextStore'
import { useMasterDataStore } from '../../../../modules/masterdata/store/useMasterDataStore'
import { useInboxStore } from '../../../../modules/inbox/store/useInboxStore'
import { useInboxWork } from '../../../../modules/inbox/store/useInboxWork'
import { PROJECT_MODULES } from '../../radar/projectNav'

/**
 * The home page holds only organization-wide tools. Everything that belongs to one project (schedule, finance,
 * risk, issues, material, execution, land, …) is reached through Project Radar, after the project is chosen —
 * see `PROJECT_NAV` in radar/projectNav.ts. Project Radar itself is not RBAC-gated and always comes first.
 * User management is deliberately always the last one.
 */
export const HOME_MODULES = ['executive', 'reporting', 'estimator', 'routeplanner', 'office', 'correspondence', 'missions', 'supervision', 'competency', 'admin'] as const satisfies readonly ModuleKey[]
export type HomeModule = (typeof HOME_MODULES)[number]

/** What this person finds on the home page, and how much waits in each: shared by the phone's tiles and the desktop's scene. */
export function useHomeModules() {
  const isAuthed = useAuthStore((s) => s.isAuthed)
  const accessibleModules = useModuleAccessStore((s) => s.accessibleModules)
  const isAdmin = useAuthStore((s) => !!s.profile?.isAdmin)
  const userId = useAuthStore((s) => s.profile?.id ?? null)
  const officeMember = useOfficeMembership((s) => s.member)
  useEffect(() => { if (userId) void useOfficeMembership.getState().check(userId) }, [userId])
  // users and master data are for the system admin only: nobody else sees the tile
  // the office tile follows its own access (the office's people, and anyone with minutes to write, approve or carry out)
  const visible = HOME_MODULES.filter((k) => (k === 'office' ? officeMember : hasModuleAccess(accessibleModules, k)) && (k !== 'admin' || isAdmin))
  // The bell's items, counted per module so every tile shows its own share of the bell's total.
  const notifications = useNotificationStore((s) => s.items)
  // …and the waiting work of «کارتابل من»: a module shows the larger of the two (some things reach both lists)
  const work = useInboxWork()
  // Badges wait until both lists have arrived once: a count that climbs from a half-loaded total reads as real.
  const notesReady = useNotificationStore((s) => s.loadedOnce)
  const workReady = useInboxStore((s) => s.loadedOnce)
  const countsReady = notesReady && workReady
  const countFor = (key: ModuleKey) => !countsReady ? 0 : Math.max(notifications.filter((n) => n.module === key).length, work.filter((w) => w.module === key).length)
  const projectCount = [...PROJECT_MODULES].reduce((n, k) => n + countFor(k), 0)
  const mdLoaded = useMasterDataStore((s) => s.loaded)
  useEffect(() => { if (isAuthed && !mdLoaded) useMasterDataStore.getState().fetchAll() }, [isAuthed, mdLoaded])
  return { visible, countFor, projectCount }
}
/** null = open the radar on its project picker */
export function aimRadar(projectId: string | null) {
  const p = projectId ? useMasterDataStore.getState().projects.find((x) => x.id === projectId) : null
  useProjectContextStore.setState({ portfolioId: p?.portfolioId ?? null, programId: p?.programId ?? null, projectId: p?.id ?? null, phaseId: null })
}
