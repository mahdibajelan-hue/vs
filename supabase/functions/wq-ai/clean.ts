// What a model read on a scanned radiography report, held to what such a report can say. Pure; tested in clean.test.mjs
export const CODES = ['IP', 'IPD', 'ICP', 'IF', 'IFD', 'IC', 'BT', 'ESI', 'ISI', 'P', 'CP', 'HB', 'C', 'EU', 'IU', 'HL']
const ALIAS: Record<string, string> = { LP: 'IP', LOP: 'IP', IPR: 'IP', LF: 'IF', LOF: 'IF', LCP: 'ICP', SI: 'ISI', SL: 'ESI', SLAG: 'ESI', EL: 'ESI', WT: 'ESI', ST: 'ESI', PO: 'P', POR: 'P', GP: 'P', SP: 'P', CR: 'C', CRACK: 'C', UC: 'EU', UCE: 'EU', EUC: 'EU', UCI: 'IU', IUC: 'IU', HILO: 'HL', RC: 'IC', CONCAVITY: 'IC', BURNTHROUGH: 'BT' }
const latin = (t: string) => t.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.')
export const num = (v: unknown, max: number): number | null => { if (v == null || v === '') return null; const m = /-?\d+(\.\d+)?/.exec(latin(String(v))), x = m ? Number(m[0]) : NaN; return Number.isFinite(x) && x >= 0 && x <= max ? x : null }
export const codeOf = (v: unknown): string => { const t = String(v ?? '').toUpperCase().replace(/[^A-Z]/g, ''); return CODES.includes(t) ? t : ALIAS[t] ?? '' }
export interface Row { code: string; cm: number | null; clock: number | null; length_mm: number | null; result: '' | 'accept' | 'reject'; note: string }
export function cleanReport(r: Record<string, unknown>): { rows: Row[]; clean: boolean } {
  const rows = (Array.isArray(r.rows) ? r.rows : []).slice(0, 60).flatMap((x): Row[] => { if (!x || typeof x !== 'object') return []; const o = x as Record<string, unknown>, res = String(o.result ?? '').toLowerCase(), raw = String(o.code ?? '').trim(), code = codeOf(raw), row: Row = { code, cm: num(o.cm, 700), clock: num(o.clock, 12), length_mm: num(o.length_mm, 5000), result: /^(acc|ok|a$)/.test(res) ? 'accept' : /^(rej|rep|r$)/.test(res) ? 'reject' : '', note: `${code || !raw ? '' : `${raw} `}${String(o.note ?? '')}`.replace(/[<>]/g, '').trim().slice(0, 160) }; return row.code || row.cm != null || row.length_mm != null ? [row] : [] })
  return { rows, clean: !rows.length && r.clean === true }
}
/** pages as they were sent: small enough, and pictures */
export function pagesOf(v: unknown): string[] | null { if (!Array.isArray(v) || !v.length || v.length > 4) return null; const p = v.map(String); return p.every((x) => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(x) && x.length < 3_500_000) ? p : null }
