import { useMemo } from 'react'
import { useAccessData, useUserAccess } from './useAccessModel'
import { permissionCell } from './access'
import { usePersonOverview, type RoleModule } from './people'
import type { UcUser } from '../types'

/** modules everyone signed in can open (the office: «جلسات من» and invitations), whatever the matrix says */
export const OPEN_TO_ALL: Record<string, string> = { office: 'جلسات من و دعوت‌ها برای همه باز است' }

/** project-module roles → the access-catalog key of that module */
export const ROLE_MODULE_KEY: Record<RoleModule, string> = { issues: 'issues', risk: 'risk', landacq: 'landacq', execution: 'execution', materials: 'material' }

/**
 * The modules a person can really open: admin → all; otherwise not closed for them AND either the permission matrix
 * lets them view it or they hold a role in it on some project (mostly from their position, usermgmt/006–007).
 * One answer for the header, the ring and «چه می‌بیند و چرا», so the three never disagree.
 */
export function useOpenModules(user: UcUser) {
  const { modules } = useAccessData()
  const access = useUserAccess(user.id)
  const { data: ov } = usePersonOverview(user.id)
  return useMemo(() => {
    const byPosition = new Map<string, number>()
    for (const r of ov?.moduleRoles ?? []) { const k = ROLE_MODULE_KEY[r.module]; byPosition.set(k, (byPosition.get(k) ?? 0) + 1) }
    if ((ov?.signing ?? []).some((s) => s.kind === 'supervision')) byPosition.set('supervision', (byPosition.get('supervision') ?? 0) + 1)
    for (const k of Object.keys(OPEN_TO_ALL)) byPosition.set(k, (byPosition.get(k) ?? 0) + 1)
    const open = new Set<string>()
    for (const m of modules.filter((x) => x.isActive)) {
      const key = m.key as string
      if (user.isAdmin) { open.add(key); continue }
      if (access.blockedModules.has(m.key)) continue
      if (permissionCell(access.permCtx, m.key, 'view').granted || byPosition.has(key)) open.add(key)
    }
    return { open, byPosition, loaded: !!ov }
  }, [modules, access, ov, user.isAdmin])
}
