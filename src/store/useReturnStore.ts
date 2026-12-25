import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { navStorage } from '../lib/navMemory'
import { useModuleStore, type ModuleKey, type Workspace } from './useModuleStore'
import { useProjectContextStore } from './useProjectContextStore'

/**
 * A record of one module opened from the list of another: one tap back to that list, as it was. It lasts while the person stays in the
 * module he was sent to; leaving it in any other way ends it.
 */
export interface Back { to: ModuleKey; from: ModuleKey; label: string; ctx: string | null; w: Workspace; /** remembered values of the first module (lib/navMemory) to open it on */ keep: Record<string, string> }
interface S { back: Back | null; set: (b: Back | null) => void }
export const useReturnStore = create<S>()(persist((set) => ({ back: null, set: (back) => set({ back }) }), { name: 'rasta.nav.return', storage: createJSONStorage(() => sessionStorage) }))
useModuleStore.subscribe((s) => { const b = useReturnStore.getState().back; if (b && s.activeModule !== b.to) useReturnStore.getState().set(null) })

/** runs `open` (which enters another module) and remembers the way back from it */
export function openWithReturn(label: string, keep: Record<string, string>, open: () => void) {
  const m = useModuleStore.getState(), from = m.activeModule, w = m.workspace, ctx = useProjectContextStore.getState().projectId
  open()
  const to = useModuleStore.getState().activeModule
  if (from && to && to !== from) useReturnStore.getState().set({ to, from, label, ctx, w, keep })
}
export function goBack() {
  const b = useReturnStore.getState().back; if (!b) return
  if (useProjectContextStore.getState().projectId !== b.ctx) useProjectContextStore.getState().setProject(b.ctx)
  useModuleStore.getState().enterModule(b.from, b.w)
  for (const [k, v] of Object.entries(b.keep)) navStorage.set(k, v)
}
