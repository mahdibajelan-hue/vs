import { create } from 'zustand'
import { supabase } from '../lib/supabaseClient'

/**
 * Everyone's identity level (0-3, esign/003 esg_levels) for the small mark beside profile photos. Read once and kept
 * for five minutes; a change made on «احراز هویت من» or the officer's desk calls refresh().
 */
interface S { levels: Map<string, number>; at: number; busy: boolean; ensure: () => void; refresh: () => Promise<void> }
export const useIdentityLevels = create<S>()((set, get) => ({
  levels: new Map(), at: 0, busy: false,
  ensure: () => { const s = get(); if (!s.busy && Date.now() - s.at > 5 * 60_000) void s.refresh() },
  refresh: async () => {
    set({ busy: true })
    const { data, error } = await supabase.rpc('esg_levels')
    set({ busy: false, at: Date.now(), ...(error ? {} : { levels: new Map(((data ?? []) as { user_id: string; level: number }[]).map((r) => [r.user_id, r.level])) }) })
  },
}))
