/**
 * What stands on every stretch of the line on a given day — pure, no I/O. Everything comes from the site minutes of the
 * execution module: by chainage (route preparation, stringing, trench, lowering, backfill, bund) and by joint (welding,
 * placed by its pipes, fieldJoints.ts). Joints recorded in the twin itself before it read them there are still shown.
 * The line is cut into short bins; each bin keeps the day every work reached it, so the state of any past day is a lookup.
 */
import type { Joint, JointStatusField } from '../types'
import type { FieldJoint } from './fieldJoints'

/** the works in the order they follow each other on site */
export type Work = 'graded' | 'strung' | 'welded' | 'dug' | 'lowered' | 'filled' | 'bund'
export const WORKS: Work[] = ['graded', 'strung', 'welded', 'dug', 'lowered', 'filled', 'bund']
export const WORK_FA: Record<Work, string> = { graded: 'مسیرسازی', strung: 'ریسهٔ لوله', welded: 'جوشکاری', dug: 'حفاری کانال', lowered: 'پایین‌آوری', filled: 'خاک‌ریزی', bund: 'گرده‌ماهی' }
/** a stretch in km from the start of the route, and the day (days since 1970) it was reported */
export interface Span { from: number; to: number; day: number }
export interface Ground { from: number; to: number }
/** `soft` = where a measured trench found hardly any rock; everywhere else the ground is rocky or not known yet */
export type Field = Partial<Record<Work, Span[]>> & { soft?: Ground[]; joints?: FieldJoint[]; unplaced?: number }

/** the pictures of the strip: 0 land not touched, 1 graded, 2 strung, 3 welded, 4 trench, 5 trench beside the welded pipe, 6 lowered, 7 filled, 8 bund */
export type Layer = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
export const LAYER_FA: Record<Layer, string> = { 0: 'هنوز شروع نشده', 1: 'مسیر ساخته شده', 2: 'لولهٔ ریسه‌شده', 3: 'جوش‌شده، روی سکو', 4: 'کانال کنده شده', 5: 'جوش‌شده، کنار کانال', 6: 'لوله در کانال باز', 7: 'خاک‌ریزی‌شده', 8: 'گرده‌ماهی زده شده' }

export interface Line { km: number; bins: number; step: number; at: Record<Work, Float64Array>; soft: Ground[]; first: number | null; last: number | null }
export const dayOf = (iso: string) => Math.floor(Date.parse(iso.slice(0, 10)) / 86400000)
export const isoOfDay = (d: number) => new Date(Math.floor(d) * 86400000).toISOString().slice(0, 10)

const JOINT_WORK: { work: Work[]; field: JointStatusField; done: (j: Joint) => boolean }[] = [
  { work: ['welded'], field: 'weldingStatus', done: (j) => j.weldingStatus !== 'not_started' },
  { work: ['lowered'], field: 'loweringStatus', done: (j) => j.loweringStatus === 'completed' },
  // the twin has one word for the whole of the earth over the pipe, so a joint backfilled there has its bund too
  { work: ['filled', 'bund'], field: 'backfillStatus', done: (j) => j.backfillStatus === 'completed' },
]
/** done but written without a date: known to be done, from before everything else */
const UNDATED = 0

export function buildLine(km: number, joints: Joint[], field: Field, today: number): Line {
  const bins = Math.max(1, Math.min(1500, Math.round(km / .05))), step = km / bins
  const at = Object.fromEntries(WORKS.map((w) => [w, new Float64Array(bins).fill(Infinity)])) as Record<Work, Float64Array>
  if (joints.length && km > 0) for (const { work, field: f, done } of JOINT_WORK) {
    const per: number[][] = Array.from({ length: bins }, () => [])
    for (const j of joints) {
      const b = Math.min(bins - 1, Math.floor((j.chainageMeters / 1000 - 1e-6) / step))
      if (b >= 0) { const e = done(j) ? j.history.findLast((h) => h.field === f) : null; per[b].push(!done(j) ? Infinity : e ? dayOf(e.at) : UNDATED) }
    }
    // a bin is reached once half of its joints are; a bin shorter than a pipe takes the state of the joint before it
    let prev = Infinity
    per.forEach((v, b) => { if (v.length) prev = v.sort((x, y) => x - y)[Math.floor(v.length / 2)]; for (const w of work) at[w][b] = prev })
  }
  for (const w of WORKS) for (const s of field[w] ?? []) {
    if (s.day > today) continue
    for (let b = Math.max(0, Math.ceil(s.from / step - .5)); b < bins && (b + .5) * step <= s.to; b++) at[w][b] = Math.min(at[w][b], s.day)
  }
  let first = Infinity, last = -Infinity
  for (const w of WORKS) for (const d of at[w]) if (d !== Infinity && d !== UNDATED) { first = Math.min(first, d); last = Math.max(last, d) }
  return { km, bins, step, at, soft: field.soft ?? [], first: first === Infinity ? null : first, last: last === -Infinity ? null : last }
}

export function layerAt(l: Line, b: number, day: number): Layer {
  const on = (w: Work) => l.at[w][b] <= day
  return on('bund') ? 8 : on('filled') ? 7 : on('lowered') ? 6 : on('welded') ? (on('dug') ? 5 : 3) : on('dug') ? 4 : on('strung') ? 2 : on('graded') ? 1 : 0
}
export interface Run { layer: Layer; from: number; to: number }
export function runsAt(l: Line, day: number): Run[] {
  const out: Run[] = []
  for (let b = 0; b < l.bins; b++) { const layer = layerAt(l, b, day), last = out[out.length - 1]; if (last?.layer === layer) last.to = (b + 1) * l.step; else out.push({ layer, from: b * l.step, to: (b + 1) * l.step }) }
  return out
}
/** km in each state */
export function kmByLayer(runs: Run[]): Record<Layer, number> {
  const k: Record<Layer, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0 }
  for (const r of runs) k[r.layer] += r.to - r.from
  return k
}

/** the end of a finished stretch, where its crew works; `day` = when it last moved */
export interface Front { work: Work; from: number; km: number; day: number }
const GAP = .3
export function frontsAt(l: Line, day: number): Front[] {
  const out: Front[] = []
  for (const w of WORKS) {
    const a = l.at[w], found: Front[] = []
    let start = -1, end = -1, last = -Infinity
    const close = () => { if (start >= 0) found.push({ work: w, from: start * l.step, km: (end + 1) * l.step, day: last }); start = -1; last = -Infinity }
    for (let b = 0; b < l.bins; b++) if (a[b] <= day) { if (start >= 0 && (b - end - 1) * l.step > GAP) close(); if (start < 0) start = b; end = b; last = Math.max(last, a[b]) }
    close()
    // short gaps of a kilometre between two stretches are holes in the record, not another crew
    for (let i = found.length - 2; i >= 0; i--) if (found[i + 1].from - found[i].km < 1) found.splice(i, 2, { ...found[i], km: found[i + 1].km, day: Math.max(found[i].day, found[i + 1].day) })
    // the two stretches that moved last, and none at the very end of the route: nothing is left to do there
    out.push(...found.filter((f) => f.km < l.km - l.step).sort((x, y) => y.day - x.day).slice(0, 2))
  }
  // earth and bund finished together are one front
  return out.filter((f) => f.work !== 'filled' || !out.some((g) => g.work === 'bund' && Math.abs(g.km - f.km) < .15))
}

/** the last day each work moved (null: nothing of it is recorded) */
export function lastMoves(l: Line): { work: Work; day: number }[] {
  return WORKS.map((work) => ({ work, day: l.at[work].reduce((m, d) => (d !== Infinity && d !== UNDATED && d > m ? d : m), -1) })).filter((x) => x.day > 0)
}

export type Machine = 'dozer' | 'haul' | 'weld' | 'exc' | 'pick' | 'side' | 'loader'
/** where a machine stands: `km` along the line, `lane` across it */
export interface Placed { m: Machine; km: number; lane: 'mid' | 'on' | 'track'; key: string }
/** a stretch drawn only to give the crews ground to work on: no minute says it is done, so it is never counted */
export type Hint = Run
/**
 * The crews of a day. `unit` = km per metre of the drawing. Where the minutes do not say how far the route is prepared or the
 * trench dug, both must still be a little ahead of the pipe, or it could not be there: that little is drawn as a hint.
 */
export function crewsAt(l: Line, fronts: Front[], day: number, unit: number): { machines: Placed[]; hints: Hint[] } {
  const machines: Placed[] = [], hints: Hint[] = [], u = (n: number) => n * unit
  const put = (f: string, m: Machine, kms: number[], lane: Placed['lane']) => kms.forEach((km, i) => { if (km > 0 && km < l.km) machines.push({ m, km, lane, key: `${f}-${m}-${i}` }) })
  const rocky = (km: number) => !l.soft.some((r) => km >= r.from - .1 && km <= r.to + .1)
  const dig = (id: string, km: number) => { put(id, 'exc', [km - u(4), km - u(24)], 'track'); if (rocky(km)) put(id, 'pick', [km + u(8), km + u(19)], 'track') }
  const layer = (km: number): Layer | null => (km >= l.km ? null : layerAt(l, Math.min(l.bins - 1, Math.floor(km / l.step)), day))
  fronts.forEach((f) => {
    const id = `${f.work}${Math.round(f.from)}`, km = f.km
    if (f.work === 'bund') put(id, 'loader', [km - u(3), km - u(17), km - u(31)], 'track')
    if (f.work === 'filled') { put(id, 'loader', [km - u(3)], 'track'); put(id, 'exc', [km - u(16)], 'track') }
    if (f.work === 'lowered') put(id, 'side', [-26, -15, -4, 7, 18, 29].map((n) => km + u(n)), 'track')
    if (f.work === 'dug') dig(id, km)
    if (f.work === 'welded') put(id, 'weld', [km - u(2), km - u(20), km - u(38)], 'on')
    if (f.work === 'strung') put(id, 'haul', [km + u(4), km - u(24)], 'track')
    if (f.work === 'graded') put(id, 'dozer', [km + u(2), km - u(14), km - u(30)], 'mid')
    const next = layer(km + l.step * 1.5)
    if (f.work === 'lowered' && next === 3) { const to = Math.min(l.km, km + u(62)); hints.push({ layer: 5, from: km, to }); dig(`${id}h`, to) }
    if (f.work !== 'graded' && next === 0) { const to = Math.min(l.km, km + u(48)); hints.push({ layer: 1, from: km, to }); put(`${id}g`, 'dozer', [to + u(1), to - u(14), to - u(27)], 'mid') }
  })
  return { machines, hints }
}
/** the runs with the hints laid over them, where the hint says more than the record */
export function withHints(runs: Run[], hints: Hint[]): Run[] {
  let out = runs
  for (const h of hints) out = out.flatMap((r) => (r.to <= h.from || r.from >= h.to || r.layer >= h.layer ? [r] : [{ ...r, to: h.from }, { layer: h.layer, from: Math.max(r.from, h.from), to: Math.min(r.to, h.to) }, { ...r, from: h.to }].filter((x) => x.to - x.from > 1e-6)))
  return out
}
