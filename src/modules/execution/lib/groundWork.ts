import type { JointRec, Labelled, SectionView, StrungPipe } from './sections'
import { registerKey } from './registers'

/**
 * The ground work over a lowered section, layer by layer from the pipe up: sand padding («خاک سرندی»), rock shield
 * where the ground is rocky («راکشیلد», only in the zones the user marks), backfill of the trench («بکفیل») and the
 * bund over it («گرده‌ماهی»). Each is recorded as a chainage range of a section on that day's minute of its form; what
 * a section still needs is its length minus the ranges already recorded.
 */
export type GroundLayer = 'sand' | 'rock' | 'geotex' | 'backfill' | 'bund' | 'geogrid'
export const LAYER_FORM: Record<GroundLayer, string> = { sand: 'sand', rock: 'rock_shield', geotex: 'geotextile', backfill: 'backfill', bund: 'backfill', geogrid: 'geogrid' }
export const LAYER_FA: Record<GroundLayer, string> = { sand: 'خاک سرندی', rock: 'راکشیلد', geotex: 'ژئوتکستایل', backfill: 'بکفیل', bund: 'گرده‌ماهی', geogrid: 'ژئوگرید' }
/**
 * The layers laid only where the ground asks for them, in zones marked on the chainage: rock shield on rocky ground,
 * and for the bed — by the kind of ground — geotextile, geogrid or both (bed zones).
 */
export const ZONED: GroundLayer[] = ['rock', 'geotex', 'geogrid']
/** the bed reinforcement a zone needs */
export type BedMethod = 'geotex' | 'geogrid' | 'both'
export const BED_METHOD_FA: Record<BedMethod, string> = { geotex: 'ژئوتکستایل', geogrid: 'ژئوگرید', both: 'ژئوتکستایل و ژئوگرید' }

interface LineLite { id: string; reportId: string; status: string; detail: Record<string, unknown> }
interface ReportLite { id: string; formKey: string; reportDate: string; status: string; reportNo?: string }

export interface Span { from: number; to: number }
export interface GroundDone extends Span { layer: GroundLayer; sec: string; reportId: string; reportNo: string; approved: boolean; rejected: boolean; date: string }
/** a zone marked by the user on the chainage: rock shield, or bed reinforcement (with its method and the ground) */
export interface RockZone { id: string; fromKm: number; toKm: number; note: string; method?: BedMethod; soil?: string }

const num = (v: unknown) => { const x = Number(v); return v === '' || v == null || !Number.isFinite(x) ? null : x }

/** every recorded ground range (a rejected result is kept but marked: it does not cover the line) */
export function groundDone(lines: LineLite[], reports: ReportLite[]): GroundDone[] {
  const rep = new Map(reports.map((r) => [r.id, r])), out: GroundDone[] = []
  for (const l of lines) {
    const r = rep.get(l.reportId); if (!r || l.status === 'rejected') continue
    const d = l.detail
    const layer: GroundLayer | null = r.formKey === 'sand' ? 'sand' : r.formKey === 'rock_shield' ? 'rock' : r.formKey === 'geotextile' ? 'geotex' : r.formKey === 'geogrid' ? 'geogrid' : r.formKey === 'backfill' ? (d.kind === 'bund' ? 'bund' : 'backfill') : null
    if (!layer) continue
    const a = num(d.kmFrom), b = num(d.kmTo); if (a == null || b == null || a === b) continue
    out.push({ layer, from: Math.min(a, b), to: Math.max(a, b), sec: String(d.sec ?? ''), reportId: r.id, reportNo: r.reportNo || r.id, approved: r.status === 'approved', rejected: d.result === 'rej', date: r.reportDate })
  }
  return out
}

/** the parts of [from, to] the spans cover, merged and clipped */
export function covered(spans: Span[], from: number, to: number): Span[] {
  const s = spans.map((x) => ({ from: Math.max(from, x.from), to: Math.min(to, x.to) })).filter((x) => x.to > x.from).sort((a, b) => a.from - b.from)
  const out: Span[] = []
  for (const x of s) { const last = out[out.length - 1]; if (last && x.from <= last.to + 1e-9) last.to = Math.max(last.to, x.to); else out.push({ ...x }) }
  return out
}
/** the parts of [from, to] still open (not covered) */
export function gaps(spans: Span[], from: number, to: number): Span[] {
  const out: Span[] = []; let at = from
  for (const c of covered(spans, from, to)) { if (c.from > at + 1e-9) out.push({ from: at, to: c.from }); at = Math.max(at, c.to) }
  if (to > at + 1e-9) out.push({ from: at, to })
  return out
}
/** metres of a list of spans (km) */
export const metres = (xs: Span[]) => xs.reduce((t, x) => t + (x.to - x.from) * 1000, 0)
/** a range counts as done when less than half a metre of it is open */
export const isDone = (open: Span[]) => metres(open) < 0.5

/** the parts of a section a layer is due on: the whole section, or (rock shield) where it meets a rock zone */
export function dueSpans(layer: GroundLayer, v: { fromKm: number; toKm: number }, zones: RockZone[]): Span[] {
  if (!ZONED.includes(layer)) return [{ from: v.fromKm, to: v.toKm }]
  if (layer !== 'rock') zones = zones.filter((z) => z.method === 'both' || z.method === layer)
  return covered(zones.map((z) => ({ from: Math.min(z.fromKm, z.toKm), to: Math.max(z.fromKm, z.toKm) })), v.fromKm, v.toKm)
}

export interface GroundInput { fromKm: number; toKm: number; result: 'acc' | 'rej'; remark: string; sheetNo: number | null
  /** the material's own facts: geotextile weight (g/m²), geogrid tensile strength both ways (kN/m), product */ extra?: Record<string, number | string | null> }
/** the joints inside a range of a section, in chainage order: the first and the last are the row's «Joint From / To» */
export function jointsIn(v: SectionView, from: number, to: number): string[] {
  return v.slots.filter((s) => s.joint && s.km >= Math.min(from, to) - 1e-6 && s.km <= Math.max(from, to) + 1e-6).sort((a, b) => a.km - b.km).map((s) => s.joint!.no)
}
/** the minute's row of one ground range */
export function groundRow(layer: GroundLayer, v: SectionView, x: GroundInput): Record<string, unknown> {
  const from = Math.min(x.fromKm, x.toKm), to = Math.max(x.fromKm, x.toKm), js = jointsIn(v, from, to)
  const row: Record<string, unknown> = { sec: String(v.sec), kmFrom: Math.round(from * 1000) / 1000, kmTo: Math.round(to * 1000) / 1000, lengthM: Math.round((to - from) * 100000) / 100 }
  if (js.length) { row.jointFrom = js[0]; row.jointTo = js[js.length - 1] }
  if (layer === 'backfill' || layer === 'bund') row.kind = layer
  if (ZONED.includes(layer)) {
    if (x.sheetNo != null) row[layer === 'rock' ? 'sheetNo' : 'rollNo'] = x.sheetNo
    for (const [k, v] of Object.entries(x.extra ?? {})) if (v != null && String(v).trim() !== '') row[k] = typeof v === 'string' ? v.trim() : v
  } else row.result = x.result
  if (x.remark.trim()) row.remark = x.remark.trim()
  return row
}

/** how many lowered sections a step still has work on (rock shield: only where a zone is) */
export function sectionsLeft(layers: GroundLayer[], sections: { sec: number; fromKm: number; toKm: number; pipes: { km: number; lengthM: number }[] }[], lowered: Set<string>, done: GroundDone[], zones: RockZone[]): number {
  return sections.filter((v) => lowered.has(String(v.sec))).filter((v) => { const e = laidExtent(v); return !!e && layers.some((layer) => {
    const ok = done.filter((d) => d.layer === layer && !d.rejected)
    return !isDone(dueSpans(layer, e, zones).flatMap((s) => gaps(ok, s.from, s.to)))
  }) }).length
}

/** the part of a section the pipe actually lies on (from its first pipe to the end of its last), within the section */
export function laidExtent(v: { fromKm: number; toKm: number; pipes: { km: number; lengthM: number }[] }): { fromKm: number; toKm: number } | null {
  if (!v.pipes.length) return null
  const a = Math.min(...v.pipes.map((p) => p.km)), b = Math.max(...v.pipes.map((p) => p.km + (p.lengthM || 0) / 1000))
  const from = Math.max(v.fromKm, a), to = Math.min(v.toKm, b)
  return to > from ? { fromKm: from, toKm: to } : null
}

export interface LowerSpan extends Span { reportNo: string; reportId: string; approved: boolean; date: string }
/** the chainage ranges lowered into the trench (the «Main» rows of the lowering minutes) */
export function loweringSpans(lines: LineLite[], reports: ReportLite[]): LowerSpan[] {
  const rep = new Map(reports.map((r) => [r.id, r])), out: LowerSpan[] = []
  for (const l of lines) {
    const r = rep.get(l.reportId)
    if (r?.formKey !== 'lowering' || l.status === 'rejected' || l.detail.kind === 'crossing') continue
    const a = num(l.detail.kmFrom), b = num(l.detail.kmTo); if (a == null || b == null || a === b) continue
    out.push({ from: Math.min(a, b), to: Math.max(a, b), reportNo: r.reportNo || r.id, reportId: r.id, approved: r.status === 'approved', date: r.reportDate })
  }
  return out
}
/**
 * The lowering of a section read from the chainage: a minute may name its own sections (another grid than the
 * workbench's), so a section counts as lowered when the lowered ranges cover the pipe laid on it — but for a few
 * metres (the open ends kept for the tie-in). Gives the last minute that lowered part of it.
 */
export function loweredByKm(v: { fromKm: number; toKm: number; pipes: { km: number; lengthM: number }[] }, spans: LowerSpan[]): LowerSpan | null {
  const e = laidExtent(v); if (!e) return null
  const hit = spans.filter((s) => s.to > e.fromKm && s.from < e.toKm); if (!hit.length) return null
  const open = metres(gaps(hit, e.fromKm, e.toKm)), len = (e.toKm - e.fromKm) * 1000
  return open <= Math.max(0.5, len * 0.03) ? [...hit].sort((a, b) => b.date.localeCompare(a.date))[0] : null
}

/**
 * Everything recorded on the line with a section number written on it, for checking a change of the sections: the
 * joints (by their two pipes), the ground and lowering ranges, and the tie-ins (the start of the section after them).
 */
export function recordedItems(joints: JointRec[], pipes: StrungPipe[], lines: LineLite[], reports: ReportLite[]): Labelled[] {
  const byKey = new Map(pipes.map((p) => [p.key, p])), rep = new Map(reports.map((r) => [r.id, r])), out: Labelled[] = []
  for (const j of joints) {
    const a = byKey.get(j.before), b = byKey.get(j.after), label = registerKey(j.sec).replace(/^SEC[\s.:-]*/, '')
    if (a && b && label) out.push({ kind: 'joint', no: j.no, label, fromKm: Math.min(a.km, b.km), toKm: Math.max(a.km, b.km) })
  }
  for (const l of lines) {
    const r = rep.get(l.reportId); if (!r || l.status === 'rejected') continue
    const d = l.detail
    if (r.formKey === 'tie_in') { const km = num(d.km), to = num(d.tieTo); if (km != null && to != null && to > 0) out.push({ kind: 'tie', no: String(d.weldNo ?? ''), label: String(to), fromKm: km, toKm: km, where: r.reportNo }); continue }
    if (!['sand', 'rock_shield', 'geotextile', 'geogrid', 'backfill', 'lowering'].includes(r.formKey) || d.kind === 'crossing') continue
    const a = num(d.kmFrom), b = num(d.kmTo), label = registerKey(r.formKey === 'lowering' ? d.lineSec : d.sec).replace(/^SEC[\s.:-]*/, '')
    if (a != null && b != null && a !== b && label) out.push({ kind: 'range', no: r.reportNo || r.id, label, fromKm: Math.min(a, b), toKm: Math.max(a, b), where: r.reportNo })
  }
  return out
}
