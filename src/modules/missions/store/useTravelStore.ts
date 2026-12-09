import { create } from 'zustand'
import * as repo from '../repo/travelRepo'
import type { TravelData } from '../repo/travelRepo'

/**
 * Travellers, trips, tickets and allowances of the open mission. Kept apart from useMissionStore so the debrief and
 * report flow is untouched; every write reloads the mission's travel data, which is small.
 */
interface TravelState {
  missionId: string | null
  data: TravelData | null
  loading: boolean
  error: string | null
  load: (missionId: string) => Promise<TravelData | null>
  /** run a write, then reload; returns false (and keeps the message in `error`) when it failed */
  run: (fn: () => Promise<unknown>) => Promise<boolean>
  clearError: () => void
}

/** a stable empty list for selectors (a fresh [] on every read makes React re-render forever) */
export const NONE: never[] = []

export const useTravelStore = create<TravelState>((set, get) => ({
  missionId: null,
  data: null,
  loading: false,
  error: null,
  load: async (missionId) => {
    if (get().missionId !== missionId) set({ data: null })
    set({ missionId, loading: true })
    try {
      const data = await repo.loadTravel(missionId)
      if (get().missionId === missionId) set({ data, loading: false, error: null })
      return data
    } catch (e) {
      set({ loading: false, error: e instanceof Error ? e.message : String(e) })
      return null
    }
  },
  run: async (fn) => {
    try {
      await fn()
      const id = get().missionId
      if (id) await get().load(id)
      return true
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) })
      return false
    }
  },
  clearError: () => set({ error: null }),
}))
