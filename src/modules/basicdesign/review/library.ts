/** Document types, the comment bank and the checklists. */
import type { Kind } from './reviewCore'
export const TYPES: { k: string; fa: string; en: string }[] = [
  { k: 'PID', fa: 'P&ID', en: 'P&ID' }, { k: 'PLOT', fa: 'Plot Plan', en: 'Plot Plan' }, { k: 'GA', fa: 'General Arrangement', en: 'General Arrangement' }, { k: 'DSH', fa: 'برگهٔ دادهٔ تجهیزات', en: 'Equipment Datasheet' }, { k: 'ALIGN', fa: 'نقشهٔ مسیر خط لوله', en: 'Pipeline Alignment Sheet' },
  { k: 'CALC', fa: 'محاسبات طراحی', en: 'Design Calculation' }, { k: 'HYD', fa: 'محاسبات هیدرولیک', en: 'Hydraulic Calculation' }, { k: 'SLD', fa: 'نمودار تک‌خطی برق', en: 'Single Line Diagram' }, { k: 'INS', fa: 'نمودارهای ابزار دقیق', en: 'Instrumentation Diagram' }, { k: 'CIV', fa: 'نقشه‌های سازه و عمران', en: 'Civil and Structural Drawing' }, { k: 'GEN', fa: 'سایر مدارک', en: 'Other documents' },
]
export const typeFa = (k: string) => TYPES.find((t) => t.k === k)?.fa ?? k
/** the type of a document, read from its number and title; the reviewer can choose another */
export function typeOf(docNo: string, title: string): string {
  const n = docNo.toUpperCase(), t = title.toLowerCase(), has = (...x: string[]) => x.some((k) => n.split(/[-_ ]/).includes(k))
  if (has('PID') || /p&id|p & id|لوله.?کشی و ابزار دقیق/.test(t)) return 'PID'
  if (has('SLD') || /single line|تک.?خطی/.test(t)) return 'SLD'
  if (/hydraulic|هیدرولیک/.test(t)) return 'HYD'
  if (has('DSH', 'DST', 'DS') || /data ?sheet|برگه.? داده|برگهٔ داده/.test(t)) return 'DSH'
  if (has('PLT') || /plot plan|جانمایی کلی|layout|جانمایی/.test(t)) return 'PLOT'
  if (/alignment|پلان و پروفیل|نقشه.? مسیر|نقشهٔ مسیر/.test(t)) return 'ALIGN'
  if (has('CAL') || /calculation|محاسبات/.test(t)) return 'CALC'
  if (has('GA') || /general arrangement|چیدمان/.test(t)) return 'GA'
  if (has('IN', 'INS') || /instrument|ابزار دقیق|cause/.test(t)) return 'INS'
  if (has('CV', 'ST') || /civil|foundation|فونداسیون|سازه|عمران/.test(t)) return 'CIV'
  return 'GEN'
}
export interface BankItem { id: string; projectId: string | null; discipline: string; docType: string; kind: Kind; topic: string; bodyFa: string; bodyEn: string; stdRef: string; mandatory: boolean; active: boolean; uses: number }
export interface CheckItem { id: string; fa: string; en?: string }
export interface Checklist { projectId: string | null; docType: string; titleFa: string; titleEn: string; items: CheckItem[] }
export interface CheckMark { cycleId: string; docType: string; item: string; state: 'ok' | 'issue' | 'na'; note: string; byName: string; at: string }
/** the list that holds for a type: the project's own, else the general one */
export const listOfType = (all: Checklist[], type: string) => all.find((l) => l.docType === type && l.projectId) ?? all.find((l) => l.docType === type) ?? null
/** the bank for a comment being written: matching type and discipline first, then the most used */
export function rankBank(all: BankItem[], q: string, f: { discipline: string; docType: string }, norm: (t: string) => string): BankItem[] {
  const words = norm(q).split(/\s+/).filter(Boolean)
  return all.filter((b) => b.active && (!b.discipline || !f.discipline || b.discipline === f.discipline || words.length) && words.every((w) => norm([b.topic, b.bodyFa, b.bodyEn, b.stdRef, b.discipline, typeFa(b.docType)].join(' ')).includes(w)))
    .sort((a, b) => Number(b.docType === f.docType) - Number(a.docType === f.docType) || Number(b.discipline === f.discipline) - Number(a.discipline === f.discipline) || b.uses - a.uses)
}
