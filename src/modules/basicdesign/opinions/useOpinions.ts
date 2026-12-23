import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'
import { explainEsign } from '../../../lib/esign'

/**
 * The employer's opinions in detailed design: beside the circulation, never in its way. The consultant answers one or
 * takes it into the comments; the contractor sees only what became a comment (the database decides who sees what).
 */
export interface Opinion {
  id: string; doc_id: string; cycle_id: string; rev: string; body: string; page: number | null; file_path: string | null; file_name: string | null
  by_name: string; at: string; state: 'new' | 'taken' | 'answered'; reply: string; reply_name: string; reply_at: string | null; comment_id: string | null; mine: boolean
}
interface State {
  projectId: string | null; mayAdd: boolean; mayAnswer: boolean; list: Opinion[]
  load: (projectId: string) => Promise<void>
  add: (a: { cycleId: string; body: string; page: number | null; path?: string; name?: string }) => Promise<string | null>
  act: (id: string, act: 'take' | 'answer' | 'delete', text?: string) => Promise<string | null>
}
const why = (m: string) => (/row-level|not_allowed/i.test(m) ? 'برای این کار دسترسی ندارید.' : explainEsign(m))
export const useOpinions = create<State>()((set, get) => ({
  projectId: null, mayAdd: false, mayAnswer: false, list: [],
  load: async (projectId) => {
    if (get().projectId !== projectId) set({ projectId, mayAdd: false, mayAnswer: false, list: [] })
    const { data } = await supabase.rpc('ex_dd_opinion_list', { p_project: projectId }), r = data as { may_add: boolean; may_answer: boolean; list: Opinion[] } | null
    if (get().projectId === projectId && r) set({ mayAdd: r.may_add, mayAnswer: r.may_answer, list: r.list })
  },
  add: async (a) => {
    const { error } = await supabase.rpc('ex_dd_opinion_add', { p_cycle: a.cycleId, p_body: a.body, p_page: a.page, p_file_path: a.path ?? null, p_file_name: a.name ?? null })
    if (error) return why(error.message)
    const p = get().projectId; if (p) await get().load(p)
    return null
  },
  act: async (id, act, text) => {
    const { error } = await supabase.rpc('ex_dd_opinion_act', { p_id: id, p_act: act, p_text: text ?? '' })
    if (error) return why(error.message)
    const p = get().projectId; if (p) await get().load(p)
    return null
  },
}))
