import { create } from 'zustand'

/**
 * One-shot "open this record" request that crosses a module switch. The module that asks (e.g. a
 * mission finding's «مشاهده در مدیریت Issue») sets it, switches the active module, and the target module
 * consumes it once it has loaded — so no module has to know another module's internal routing.
 */
export interface DeepLink {
  module: 'issues' | 'risk' | 'reporting' | 'missions' | 'change' | 'admin' | 'office' | 'correspondence'
  /** The Issue / Risk / Action id — or, for module 'missions', the mission id; for 'office', a request / meeting / item id; for 'admin', the master-data project whose team opens. */
  recordId: string
  masterProjectId?: string
  /** one document inside the record; for a mission, the later form (return ticket, cancellation, …) */
  sub?: string
  /** no record yet: the module opens its own form with these words in it; nothing is saved until the person registers it there */
  draft?: { title: string; description: string; /** a name as it was said; the form looks for it among its own people */ owner?: string; due?: string | null; level?: 'critical' | 'high' | 'medium' | 'low' }
}

interface DeepLinkState {
  pending: DeepLink | null
  request: (link: DeepLink) => void
  clear: () => void
}

/** A request nobody consumed (target not found, no access…) must not hijack a later, unrelated visit. */
const EXPIRE_MS = 20_000

export const useDeepLinkStore = create<DeepLinkState>()((set, get) => ({
  pending: null,
  request: (link) => {
    set({ pending: link })
    setTimeout(() => {
      if (get().pending === link) set({ pending: null })
    }, EXPIRE_MS)
  },
  clear: () => set({ pending: null }),
}))
