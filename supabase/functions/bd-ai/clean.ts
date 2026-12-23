// What the model may give back: known values only, bounded texts. Shared with the tests.
export const KINDS = ['error', 'standard', 'contract', 'unclear', 'improve', 'drawing', 'calc', 'operation', 'other']
type J = Record<string, unknown>
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const list = (v: unknown, n: number, max = 300) => (Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, n) : [])
export function redact(text: string, max: number): string {
  return text.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]').replace(/(?:\+98|0098|0)9\d{9}\b/g, '[phone]').replace(/\b\d{16}\b/g, '[card]').slice(0, max)
}
/** a standard is passed on only when the comment itself, or the list given with it, names it */
export function cleanPolish(r: J, source: string, known: string[]): J {
  const std = str(r.standard, 120), flat = (t: string) => t.toLowerCase().replace(/[^a-z0-9.]/g, ''), ok = !!std && [source, ...known].some((t) => flat(t).includes(flat(std)) && flat(std).length > 3)
  return { fa: str(r.fa, 3000), en: str(r.en, 3000), kind: KINDS.includes(String(r.kind)) ? r.kind : null, discipline: str(r.discipline, 60), standard: ok ? std : '', issues: list(r.issues, 4) }
}
export const cleanCheck = (r: J): J => ({ verdict: r.verdict === 'enough' ? 'enough' : 'needs_review', reasons: list(r.reasons, 5) })
export function cleanSimilar(r: J, ids: string[]): J {
  const seen = new Set(ids), groups = Array.isArray(r.groups) ? (r.groups as J[]).map((g) => ({ ids: [...new Set(Array.isArray(g.ids) ? g.ids.map(String).filter((x) => seen.has(x)) : [])], kind: g.kind === 'conflict' ? 'conflict' : 'same', why: str(g.why, 240) })).filter((g) => g.ids.length > 1).slice(0, 12) : []
  return { groups }
}
export const cleanText = (r: J): J => ({ text: str(r.text, 6000) })
