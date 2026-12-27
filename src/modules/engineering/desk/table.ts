import type { EngDocRow } from '../../execution/epcTypes'
import { courtOf, docOverdue } from '../../execution/lib/docDue'
import { canonDiscipline } from '../lib/disciplines'

/** the models that stand on the drawing: the disciplines of a gas project, close ones together */
export type Model = 'pipeline' | 'piping' | 'process' | 'civil' | 'electrical' | 'instrument' | 'cp' | 'general'
export const MODELS: [Model, string][] = [['pipeline', 'خط لوله'], ['piping', 'پایپینگ'], ['process', 'فرایند'], ['civil', 'سیویل'], ['electrical', 'برق'], ['instrument', 'ابزار دقیق'], ['cp', 'کاتدی'], ['general', 'ایمنی و عمومی']]
const OF: Record<string, Model> = { Pipeline: 'pipeline', Welding: 'pipeline', Coating: 'pipeline', Piping: 'piping', Process: 'process', Mechanical: 'process', Civil: 'civil', Geotechnical: 'civil', 'Surveying of Land': 'civil', Electrical: 'electrical', Instrument: 'instrument', 'Cathodic Protection': 'cp' }
export const modelOf = (d: Pick<EngDocRow, 'discipline' | 'docNo'>): Model => OF[canonDiscipline(d.discipline, d.docNo)] ?? 'general'

export interface Place { key: Model; name: string; n: number; done: number; late: number; /** critical ones that are not approved */ critical: number }
/** every discipline with its documents: approved, late by the shared rule, critical and open — only the disciplines the list has */
export function tableOf(docs: EngDocRow[], today: string): Place[] {
  const by = new Map(MODELS.map(([key, name]): [Model, Place] => [key, { key, name, n: 0, done: 0, late: 0, critical: 0 }]))
  for (const d of docs) {
    if (d.status === 'superseded') continue
    const p = by.get(modelOf(d))!, done = courtOf(d.status) === 'done'
    p.n++; if (done) p.done++; else if (d.critical) p.critical++
    if (docOverdue(d, today) > 0) p.late++
  }
  return [...by.values()].filter((p) => p.n)
}
