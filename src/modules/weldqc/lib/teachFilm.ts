import type { ReportRow } from '../repo'
import type { Found, Guess, Plan } from '../film/engine'
import { runEngine } from '../film/run'
import { patchOf, type Taught } from '../film/judge'
import type { Feat, Gray } from './detect'
import { CODE_TYPE, type Code } from './api1104'
import { clockOfMm, circOf, mmOfClock } from './filmplan'

type Box = { x: number; y: number; w: number; h: number }
export const featOf = (m: Found['m'], beadMm: number): Feat => ({ cnr: m.z, area: m.lenMm * m.widMm, len: m.lenMm, wid: m.widMm, elong: m.elong, angle: m.angle, pos: m.pos, fill: m.fill, voidLike: 1, lenRel: m.lenMm / beadMm, widRel: m.widMm / beadMm, through: m.through })
const fam = (c: string) => CODE_TYPE[c as Code] ?? c
/** where a row of the report lies along the film, in its points; null when the report gives no place */
export function placeOf(r: ReportRow, f: { zeroPx: number; pxPerMm: number; beltFrom: number; odMm: number | null }): number | null {
  if (r.cm != null) return f.zeroPx + (r.cm - f.beltFrom) * 10 * f.pxPerMm
  if (r.clock != null && f.odMm) return f.zeroPx + (mmOfClock(r.clock, circOf(f.odMm)) - f.beltFrom * 10) * f.pxPerMm
  return null
}
export const clockOf = (cm: number, odMm: number) => clockOfMm(cm * 10, circOf(odMm))
/** which find is which row: near enough along the film, of a like length and kind; each find once, the surest first */
export function matchRows(rows: ReportRow[], finds: Found[], f: { zeroPx: number; pxPerMm: number; beltFrom: number; odMm: number | null }): ReportRow[] {
  const pairs: { r: number; i: number; cost: number }[] = []
  rows.forEach((r, ri) => { if (r.box) return; const at = placeOf(r, f); if (at == null) return; finds.forEach((q, i) => { if (q.stray) return
    const reach = Math.max(15, (r.lengthMm ?? 0) * 0.6), d = Math.abs(q.x + q.w / 2 - at) / f.pxPerMm / reach, len = r.lengthMm ? Math.min(1, Math.abs(q.m.lenMm - r.lengthMm) / Math.max(5, r.lengthMm)) : 0.3, kind = !r.code ? 0.2 : fam(q.code) === fam(r.code) ? 0 : q.also.some((a: Guess) => fam(a) === fam(r.code)) ? 0.15 : 0.45, cost = d + 0.5 * len + kind + (1 - q.confidence) * 0.3; if (d <= 1.15 && cost < 1.5) pairs.push({ r: ri, i, cost }) }) })
  const out = rows.map((r) => ({ ...r })), used = new Set<number>(), got = new Set<number>(); for (const p of pairs.sort((a, b) => a.cost - b.cost)) { if (used.has(p.i) || got.has(p.r)) continue; used.add(p.i); got.add(p.r); const q = finds[p.i]; out[p.r].box = { x: q.x, y: q.y, w: q.w, h: q.h }; out[p.r].byEngine = true }
  return out
}
export const over = (a: Box, b: Box) => { const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)), i = x * y; return i / Math.max(1e-9, Math.min(a.w * a.h, b.w * b.h)) }
/** a place a person drew, measured: the engine looks once more, much more eagerly, and takes what lies there; else the box itself */
export async function measureBox(g: Gray, b: Box, plan: Plan): Promise<Found> {
  const r = await runEngine(g, { pxPerMm: plan.pxPerMm, eager: 3 }), hit = r.items.map((i) => ({ i, o: over(i, b) })).filter((x) => x.o > 0.35).sort((x, y) => y.o * y.i.m.lenMm - x.o * x.i.m.lenMm)[0]; if (hit) return { ...hit.i, usual: false }
  const mm = plan.pxPerMm, along = b.w >= b.h, i = Math.min(plan.bead.top.length - 1, Math.floor((b.x + b.w / 2) / plan.bead.block)), t = plan.bead.top[i], e = plan.bead.bottom[i], len = Math.max(b.w, b.h) / mm, wid = Math.max(0.3, Math.min(b.w, b.h) / mm)
  return { ...b, code: 'ISI', also: [], why: '', confidence: 0.2, stray: false, usual: false, lengthPx: len * mm, widthPx: wid * mm, axis: along ? [b.x, b.y + b.h / 2, b.x + b.w, b.y + b.h / 2] : [b.x + b.w / 2, b.y, b.x + b.w / 2, b.y + b.h], m: { z: 3, dark: 0.03, lenMm: len, widMm: wid, angle: along ? 0 : 90, pos: Math.max(0, Math.min(1, (b.y + b.h / 2 - t) / Math.max(1, e - t))), elong: len / wid, fill: 0.5, bend: 0, through: 0 } as unknown as Found['m'] }
}
/** the examples of one film: what the report names is real; what it does not name is a false alarm, when the report is complete */
export function samplesOf(o: { film: string; g: Gray; plan: Plan; rows: ReportRow[]; finds: Found[]; drawn: Map<string, Found>; complete: boolean }): Taught[] {
  const { g, plan, rows, finds } = o, beadMm = plan.bead.width / plan.pxPerMm, out: Taught[] = [], put = (q: Found, real: boolean, code: string | null) => out.push({ film: o.film, patch: patchOf(g, q, plan.pxPerMm), f: featOf(q.m, beadMm), real, code, shown: q.usual })
  const taken = new Set<Found>(), near = (q: Found) => rows.some((r) => r.box && Math.abs(q.x + q.w / 2 - r.box.x - r.box.w / 2) < Math.max(r.box.w, (r.lengthMm ?? 0) * plan.pxPerMm) / 2 + 4 * plan.pxPerMm) // the other pores of a cluster the report names once are not false
  for (const r of rows) { if (!r.box) continue; const q = finds.filter((x) => over(x, r.box!) > 0.5); q.forEach((x) => taken.add(x)); const best = o.drawn.get(r.id) ?? q.sort((a, b) => over(b, r.box!) * b.m.lenMm - over(a, r.box!) * a.m.lenMm)[0]; if (best) put(best, true, r.code || best.code) }
  if (o.complete && rows.every((r) => r.box)) for (const q of finds) if (!q.stray && !taken.has(q) && !near(q)) put(q, false, null)
  return out
}
