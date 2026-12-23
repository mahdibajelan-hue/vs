import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'
import { explainEsign } from '../../../lib/esign'
import type { BankItem, Checklist, CheckMark } from './library'
import type { EngStream } from '../../execution/epcTypes'
import { curStream, T } from '../words'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
interface State {
  /** of which register */ stream: EngStream; projectId: string | null; loaded: boolean; bank: BankItem[]; lists: Checklist[]; marks: CheckMark[]
  load: (projectId: string, force?: boolean) => Promise<void>
  call: (fn: 'ex_bd_bank_save' | 'ex_bd_checklist_save' | 'ex_bd_check_set' | 'ex_bd_bank_used', args: Record<string, unknown>) => Promise<string | null>
}
/** the comment bank, the checklists and their findings; read when a page first needs them */
export const useLibrary = create<State>()((set, get) => ({
  stream: 'basic', projectId: null, loaded: false, bank: [], lists: [], marks: [],
  load: async (projectId, force) => {
    const stream = curStream(), same = get().projectId === projectId && get().stream === stream
    if (same && get().loaded && !force) return
    if (!same) set({ stream, projectId, loaded: false, marks: [] })
    const [b, l, m] = await Promise.all([supabase.from(T('ex_bd_bank')).select('*').or(`project_id.is.null,project_id.eq.${projectId}`), supabase.from(T('ex_bd_checklists')).select('*').or(`project_id.is.null,project_id.eq.${projectId}`), supabase.from(T('ex_bd_check_marks')).select('*').eq('project_id', projectId)])
    if (get().projectId !== projectId || get().stream !== stream) return
    set({ loaded: true, bank: ((b.data ?? []) as Row[]).map((r) => ({ id: r.id, projectId: r.project_id, discipline: r.discipline, docType: r.doc_type, kind: r.kind, topic: r.topic, bodyFa: r.body_fa, bodyEn: r.body_en, stdRef: r.std_ref, mandatory: r.mandatory, active: r.active, uses: r.uses })),
      lists: ((l.data ?? []) as Row[]).map((r) => ({ projectId: r.project_id, docType: r.doc_type, titleFa: r.title_fa, titleEn: r.title_en, items: r.items ?? [] })), marks: ((m.data ?? []) as Row[]).map((r) => ({ cycleId: r.cycle_id, docType: r.doc_type, item: r.item, state: r.state, note: r.note, byName: r.by_name, at: r.at })) })
  },
  call: async (fn, args) => {
    const { error } = await supabase.rpc(T(fn), args)
    if (error) return /row-level|not_allowed/.test(error.message) ? 'برای این کار دسترسی ندارید.' : explainEsign(error.message)
    const p = get().projectId; if (p && fn !== 'ex_bd_bank_used') await get().load(p, true)
    return null
  },
}))
