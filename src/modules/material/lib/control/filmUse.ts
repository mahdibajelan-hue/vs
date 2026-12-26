import { jalaliMonthKey } from './consumption'
import { filmUse, type UseFilm, type UseRow } from '../../../weldqc/lib/filmuse'

export interface FilmMonth { key: string; issued: number; use: UseRow | null }
/**
 * Radiography film, both sides of it: what the store issued (vouchers, less returns) and what was exposed (the films
 * quality control recorded, by reason). The films themselves stay in quality control, next to their weld.
 */
export function filmBalance(films: UseFilm[], issues: { date: string; qty: number }[]): { months: FilmMonth[]; issued: number; total: UseRow } {
  const { rows, total } = filmUse(films, (f) => jalaliMonthKey(f.date)), out = new Map<string, number>()
  for (const i of issues) { const k = jalaliMonthKey(i.date); out.set(k, (out.get(k) ?? 0) + i.qty) }
  const keys = [...new Set([...rows.map((r) => r.key), ...out.keys()])].sort()
  return { months: keys.map((key) => ({ key, issued: out.get(key) ?? 0, use: rows.find((r) => r.key === key) ?? null })), issued: [...out.values()].reduce((s, x) => s + x, 0), total }
}
/** an item of the bank that is radiography film */
export const isFilm = (x: { description: string; materialCode?: string | null }) => /فیلم|\bfilm\b/i.test(`${x.description} ${x.materialCode ?? ''}`)
/** counted in metres (a roll), not in pieces */
export const byMetre = (unit: string) => /^(m|meter|metre|متر)$/i.test(unit.trim())
