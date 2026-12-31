import { create } from 'zustand'
import { supabase } from './supabaseClient'

/**
 * What the table of positions gives the signed-in person in a module that follows it (usermgmt/025, um_my_levels): letters per project —
 * v see · e enter · r review · a approve · g manage. Nothing is known (undefined) while the module follows its own rule: then the page offers what it always did.
 */
const ASKED = new Set(['landacq', 'stagegate', 'stakeholders', 'pipelinedigitaltwin', 'pssr', 'testing', 'stationpiping'])
interface Levels { by: Record<string, Record<string, string> | null>; load: (module: string) => Promise<void> }
export const useTableLevels = create<Levels>()((set, get) => ({
  by: {},
  load: async (module) => {
    if (!ASKED.has(module) || module in get().by) return
    const { data, error } = await supabase.rpc('um_my_levels', { p_module: module })
    const d = data as { rule?: boolean; projects?: Record<string, string> } | null
    if (!error) set((s) => ({ by: { ...s.by, [module]: d?.rule ? d.projects ?? {} : null } }))
  },
}))
supabase.auth.onAuthStateChange((e) => { if (e === 'SIGNED_IN' || e === 'SIGNED_OUT') useTableLevels.setState({ by: {} }) })
/** he may look here and nothing more */
export const onlyLooks = (levels: Record<string, string> | null | undefined, project: string | null | undefined) => !!levels && !!project && (levels[project] ?? '') === 'v'
