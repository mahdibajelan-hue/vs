import { useEffect } from 'react'
import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'
import type { Truth } from './truthText'

/** What each person can really do, as the modules' own rules answer (usermgmt/017). Kept per person; read again after a change. */
interface Store { by: Record<string, Truth>; error: string; fetch: (id: string) => Promise<void> }
export const useTruth = create<Store>()((set) => ({
  by: {},
  error: '',
  fetch: async (id) => {
    const { data, error } = await supabase.rpc('um_access_truth', { p_user: id })
    if (error || !data) set({ error: error?.message.includes('Could not find') ? 'به‌روزرسانی پایگاه داده هنوز روی سرور نصب نشده است.' : 'دسترسی واقعی خوانده نشد؛ دوباره تلاش کنید.' })
    else set((s) => ({ by: { ...s.by, [id]: data as Truth }, error: '' }))
  },
}))
export function usePersonTruth(id: string, signal: unknown): Truth | null {
  const t = useTruth((s) => s.by[id]) ?? null
  const fetch = useTruth((s) => s.fetch)
  useEffect(() => { void fetch(id) }, [fetch, id, signal])
  return t
}
/** everyone, in batches one after another, so the map fills as the answers come and the server is never crowded; returns a stop function */
export function readAll(ids: string[], onDone: () => void): () => void {
  let stop = false
  void (async () => {
    let left = ids, failed = 0
    await new Promise((r) => setTimeout(r)) // a list replaced at once (or the page closed) asks nothing
    while (left.length && !stop && failed < 3) {
      const { data, error } = await supabase.rpc('um_access_truth_many', { p_users: left })
      const got = (data ?? {}) as Record<string, Truth>
      if (error || !Object.keys(got).length) { failed++; if (failed === 3) useTruth.setState({ error: 'دسترسی همهٔ افراد خوانده نشد؛ دوباره تلاش کنید.' }); continue }
      failed = 0
      left = left.filter((id) => !got[id])
      useTruth.setState((s) => ({ by: { ...s.by, ...got }, error: '' }))
    }
    if (!stop) onDone()
  })()
  return () => { stop = true }
}

export interface LastCheck { at: string; users: number; compared: number; diffs: number }
export async function lastCheck(): Promise<LastCheck | null> {
  const { data } = await supabase.from('um_access_runs').select('at, users, compared, diffs').order('at', { ascending: false }).limit(1).maybeSingle()
  return (data as LastCheck | null) ?? null
}
