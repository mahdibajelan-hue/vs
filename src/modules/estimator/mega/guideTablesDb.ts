/** loading and saving the admin's changes to the guide tables (est_guide_tables), and a hook that re-renders on change */
import { useSyncExternalStore } from 'react'
import { supabase } from '../../../lib/supabaseClient'
import { applyOverrides, currentOverrides, guideVersion, subscribeGuide, type Overrides, type RootKey } from './guideTables'

let loaded: Promise<void> | null = null

/** read the overrides once per session (a missing table just leaves the seed values) */
export function loadGuideOverrides(force = false): Promise<void> {
  if (loaded && !force) return loaded
  loaded = (async () => {
    const { data, error } = await supabase.from('est_guide_tables').select('key, data')
    if (error || !data) return
    const o: Overrides = {}
    for (const r of data as { key: RootKey; data: Record<string, number | null> }[]) o[r.key] = r.data ?? {}
    applyOverrides(o)
  })()
  return loaded
}

/** save one table group's changes (an empty map removes the row: back to the guide) */
export async function saveGuideGroup(key: RootKey, changes: Record<string, number | null>, note?: string): Promise<string | null> {
  const empty = Object.keys(changes).length === 0
  const { error } = empty
    ? await supabase.from('est_guide_tables').delete().eq('key', key)
    : await supabase.from('est_guide_tables').upsert({ key, data: changes, note: note ?? null, updated_at: new Date().toISOString() })
  if (error) return error.message
  const next = { ...currentOverrides() }
  if (empty) delete next[key]; else next[key] = changes
  applyOverrides(next)
  return null
}

/** the guide tables' version: put it in the deps of anything computed from them */
export const useGuideVersion = () => useSyncExternalStore(subscribeGuide, guideVersion, guideVersion)
