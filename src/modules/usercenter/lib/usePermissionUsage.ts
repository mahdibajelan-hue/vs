import { useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabaseClient'

/**
 * Which module × action cells any check really reads (rasta_permission_usage, usermgmt/010). Every «view» cell opens
 * its module; the other cells count only when a database function or policy asks for them by name. The rest have no
 * effect anywhere, so the matrix hides them by default. Loaded once per session.
 */
export interface PermissionUsage { used: Set<string>; usedIn: Map<string, string[]>; loaded: boolean; total: number }
const EMPTY: PermissionUsage = { used: new Set(), usedIn: new Map(), loaded: false, total: 0 }
let cache: PermissionUsage | null = null
let pending: Promise<PermissionUsage> | null = null

export const cellKey = (module: string, action: string) => `${module}:${action}`

function load(): Promise<PermissionUsage> {
  pending ??= Promise.resolve(supabase.rpc('rasta_permission_usage')).then(({ data, error }) => {
    // before the server has the function, treat every cell as in use (the old behaviour)
    if (error || !data) return { ...EMPTY, loaded: false }
    const rows = data as { module_key: string; action: string; used: boolean; used_in: string[] }[]
    const u: PermissionUsage = { used: new Set(), usedIn: new Map(), loaded: true, total: rows.length }
    for (const r of rows) if (r.used) { u.used.add(cellKey(r.module_key, r.action)); u.usedIn.set(cellKey(r.module_key, r.action), r.used_in ?? []) }
    cache = u
    return u
  })
  return pending
}

export function usePermissionUsage(): PermissionUsage & { isUsed: (module: string, action: string) => boolean } {
  const [u, setU] = useState<PermissionUsage>(cache ?? EMPTY)
  useEffect(() => { if (!cache) void load().then(setU) }, [])
  return { ...u, isUsed: (m, a) => !u.loaded || u.used.has(cellKey(m, a)) }
}
