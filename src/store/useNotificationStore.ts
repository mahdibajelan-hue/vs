import { create } from 'zustand'
import { supabase } from '../lib/supabaseClient'
import type { ModuleKey } from './useModuleStore'

/** One thing that needs the signed-in user: a record waiting for their action, or a system message. */
export interface AppNotification {
  id: string
  source: string
  module: ModuleKey
  /** 'action' = waiting for you; 'warn' = overdue or escalated; 'info' = FYI. */
  severity: 'action' | 'warn' | 'info'
  title: string
  body: string
  recordId?: string
  at: string
}

interface NotificationState {
  items: AppNotification[]
  /** item id → master project id (notification_projects()); items of organization-wide modules have none */
  projectOf: Record<string, string>
  loading: boolean
  loadedOnce: boolean
  refresh: () => Promise<void>
  /** refresh unless the list is younger than a minute: every module header asks on mount, so moving between modules does not re-read it */
  refreshIfStale: () => Promise<void>
  lastAt: number
}

/** The bell's data: computed on the server by my_notifications() (the user's own missions, issues, risks) and my_finance_notifications() (guarantees, certificates, claims, retention; RLS + finance permission apply). */
export const useNotificationStore = create<NotificationState>()((set, get) => ({
  items: [],
  projectOf: {},
  loading: false,
  loadedOnce: false,
  lastAt: 0,
  refreshIfStale: async () => { if (Date.now() - get().lastAt > 60_000) await get().refresh() },
  refresh: async () => {
    if (get().loading) return
    set({ loading: true, lastAt: Date.now() })
    try {
      // one round trip (my_notifications_all wraps the nine sources); a server without it yet falls back to nine calls
      const all = await supabase.rpc('my_notifications_all')
      type R = { data: unknown; error: { message: string } | null }
      const part = (k: string): R => { const d = all.data as Record<string, unknown> | null; return d && d[k] != null ? { data: d[k], error: null } : { data: null, error: { message: String(d?.[k + '__error'] ?? 'missing') } } }
      const [mainRaw, fin, land, chg, mat, eng, exe, sv, msn, ofc]: R[] = !all.error && all.data
        ? ['my_notifications', 'my_finance_notifications', 'my_land_notifications', 'cm_my_notifications', 'my_material_notifications', 'my_engineering_notifications', 'my_execution_notifications', 'my_supervision_notifications', 'my_mission_notifications', 'my_office_notifications'].map(part)
        : await Promise.all([supabase.rpc('my_notifications'), supabase.rpc('my_finance_notifications'), supabase.rpc('my_land_notifications'), supabase.rpc('cm_my_notifications'), supabase.rpc('my_material_notifications'), supabase.rpc('my_engineering_notifications'), supabase.rpc('my_execution_notifications'), supabase.rpc('my_supervision_notifications'), supabase.rpc('my_mission_notifications'), supabase.rpc('my_office_notifications')])
      // the missions items come from my_mission_notifications() (by role and stage, with the ticket requests and the nightly
      // report); the older missions block of my_notifications() is dropped while the new function answers
      const main = msn.error ? mainRaw : { ...mainRaw, data: ((mainRaw.data as AppNotification[] | null) ?? []).filter((n) => (n as { source?: string }).source !== 'missions') }
      if (main.error && fin.error) throw main.error
      const rank = { warn: 0, action: 1, info: 2 } as const
      const items = [...((main.data as AppNotification[] | null) ?? []), ...((fin.data as AppNotification[] | null) ?? []), ...((land.data as AppNotification[] | null) ?? []), ...((chg.data as AppNotification[] | null) ?? []), ...((mat.data as AppNotification[] | null) ?? []), ...((eng.data as AppNotification[] | null) ?? []), ...((exe.data as AppNotification[] | null) ?? []), ...((sv.data as AppNotification[] | null) ?? []), ...((msn.error ? [] : (msn.data as AppNotification[] | null)) ?? []), ...((ofc.error ? [] : (ofc.data as AppNotification[] | null)) ?? [])].sort((a, b) => rank[a.severity] - rank[b.severity])
      set({ items, loadedOnce: true })
      // which project each item belongs to — the radar counts only the chosen project's items
      // (an item's project never changes, so only items not seen before are asked about)
      const known = get().projectOf, fresh = items.filter((n) => !(n.id in known)).map((n) => n.id)
      if (fresh.length) {
        const pr = await supabase.rpc('notification_projects', { p_ids: fresh })
        if (!pr.error) {
          const got = Object.fromEntries(((pr.data ?? []) as { id: string; master_project_id: string }[]).map((r) => [r.id, r.master_project_id]))
          // items with no project are remembered as such (''), so they are not asked about again
          set({ projectOf: { ...known, ...Object.fromEntries(fresh.map((id) => [id, got[id] ?? ''])) } })
        }
      }
    } catch {
      // the bell must never break a page: keep what we had
      set({ loadedOnce: true })
    } finally {
      set({ loading: false })
    }
  },
}))
