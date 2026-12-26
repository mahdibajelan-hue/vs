import type { Gray } from '../lib/detect'
import { featVec } from '../lib/learn'
import type { Feat } from '../lib/detect'
import type { Found } from './engine'
import { makeNet, pack, random, runner, trainNet, unpack, type Example, type Net, type Shape } from './net'

/**
 * The film network of the organisation: it looks at the small picture of every find together with its measures and says how
 * likely it is a flaw. It learns only from films people have decided about. How good it is, is always measured on films it
 * was not taught (whole films are left out, never single finds), beside the engine alone on the same films.
 */
export const PATCH = 24
export const JUDGE: Shape = { side: PATCH, c1: 8, c2: 14, hidden: 20, out: 2, extra: 11 }
export const NEED = { films: 8, real: 25, false: 25 }
/** the find in the middle, as large as it needs: 6 to 34 mm of film */
export function patchOf(g: Gray, f: Pick<Found, 'axis' | 'lengthPx'>, pxPerMm: number, turned = false): string {
  const span = Math.max(6 * pxPerMm, Math.min(34 * pxPerMm, f.lengthPx * 1.7)), k = span / PATCH, cx = (f.axis[0] + f.axis[2]) / 2, cy = (f.axis[1] + f.axis[3]) / 2, v = new Float32Array(PATCH * PATCH), n = Math.max(1, Math.min(5, Math.round(k)))
  let m = 0; for (let j = 0; j < PATCH; j++) for (let i = 0; i < PATCH; i++) { let s = 0; for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const p = (i + (a + 0.5) / n - PATCH / 2) * k, q = (j + (b + 0.5) / n - PATCH / 2) * k, x = Math.max(0, Math.min(g.w - 1, Math.floor(cx + (turned ? q : p)))), y = Math.max(0, Math.min(g.h - 1, Math.floor(cy + (turned ? p : q)))); s += g.d[y * g.w + x] } v[j * PATCH + i] = s / n / n; m += v[j * PATCH + i] }
  m /= v.length; let sd = 0; for (const x of v) sd += (x - m) ** 2; sd = Math.sqrt(sd / v.length) || 1; let t = ''; for (const x of v) t += String.fromCharCode(Math.max(0, Math.min(255, Math.round(128 + ((x - m) / Math.max(3, sd)) * 40)))); return btoa(t)
}
const open = (p: string) => { const s = atob(p), o = new Float32Array(PATCH * PATCH); for (let i = 0; i < o.length; i++) o[i] = (s.charCodeAt(i) - 128) / 60; return o }

export interface Taught { film: string; patch: string; f: Feat; real: boolean; code: string | null; /** the engine alone would have shown it */ shown: boolean }
export interface Score { /** share of the real flaws kept */ kept: number; /** false alarms per film */ alarms: number }
export interface Metrics { films: number; real: number; false: number; engine: Score; net: Score; /** chance that a real one is ranked above a false one, on unseen films */ auc: number; cut: number; better: boolean }
export interface Weights { net: ReturnType<typeof pack>; mean: number[]; sd: number[]; cut: number }

const flip = (x: Float32Array, a: number) => { const o = new Float32Array(x.length); for (let j = 0; j < PATCH; j++) for (let i = 0; i < PATCH; i++) o[j * PATCH + i] = x[(a & 1 ? PATCH - 1 - j : j) * PATCH + (a & 2 ? PATCH - 1 - i : i)]; return o }
function fit(rows: Taught[], epochs: number, seed: number, onEpoch?: (e: number) => void): { net: Net; mean: number[]; sd: number[] } {
  const v = rows.map((r) => featVec(r.f)), n = v[0].length, mean = Array.from({ length: n }, (_, j) => v.reduce((s, x) => s + x[j], 0) / v.length), sd = mean.map((m, j) => Math.sqrt(v.reduce((s, x) => s + (x[j] - m) ** 2, 0) / v.length) || 1), pos = rows.filter((r) => r.real).length, wp = rows.length / 2 / Math.max(1, pos), wn = rows.length / 2 / Math.max(1, rows.length - pos)
  const data: Example[] = rows.map((r, i) => ({ x: open(r.patch), extra: v[i].map((x, j) => (x - mean[j]) / sd[j]), y: r.real ? 1 : 0, weight: r.real ? wp : wn })), net = makeNet(JUDGE, seed)
  // the same flaw may lie the other way round, a little brighter, a little beside: it is still the same flaw
  trainNet(net, data, { epochs, rate: 0.0015, batch: 16, seed, decay: 0.002, onEpoch, vary: (e, r) => { const x = flip(e.x, Math.floor(r() * 4)), dx = Math.floor(r() * 3) - 1, dy = Math.floor(r() * 3) - 1, k = 0.8 + r() * 0.4, o = new Float32Array(x.length); for (let j = 0; j < PATCH; j++) for (let i = 0; i < PATCH; i++) { const a = j + dy, b = i + dx; o[j * PATCH + i] = (a < 0 || b < 0 || a >= PATCH || b >= PATCH ? 0 : x[a * PATCH + b]) * k + (r() - 0.5) * 0.15 } return { ...e, x: o, extra: e.extra!.map((q) => q + (r() - 0.5) * 0.2) } } })
  return { net, mean, sd }
}
const ask = (m: { net: Net; mean: number[]; sd: number[] }) => { const run = runner(m.net); return (patch: string, f: Feat) => run(open(patch), featVec(f).map((x, j) => (x - m.mean[j]) / m.sd[j]))[1] }

export const enough = (rows: Taught[]) => { const real = rows.filter((r) => r.real).length; return new Set(rows.map((r) => r.film)).size >= NEED.films && real >= NEED.real && rows.length - real >= NEED.false }
/** taught, and judged by whole films left out in turn */
export function teach(rows: Taught[], onStep: (share: number) => void = () => undefined, epochs = 24): { weights: Weights; metrics: Metrics } {
  const films = [...new Set(rows.map((r) => r.film))], r = random(5); for (let i = films.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [films[i], films[j]] = [films[j], films[i]] }
  const K = Math.min(5, films.length), p = new Float64Array(rows.length)
  for (let k = 0; k < K; k++) { const out = new Set(films.filter((_, i) => i % K === k)), m = ask(fit(rows.filter((x) => !out.has(x.film)), epochs, 11 + k, (e) => onStep((k + e / epochs) / (K + 1)))); rows.forEach((x, i) => { if (out.has(x.film)) p[i] = m(x.patch, x.f) }) }
  const pos = rows.map((x, i) => ({ x, p: p[i] })).filter((q) => q.x.real), neg = rows.map((x, i) => ({ x, p: p[i] })).filter((q) => !q.x.real)
  let win = 0; for (const a of pos) for (const b of neg) win += a.p > b.p ? 1 : a.p === b.p ? 0.5 : 0; const auc = win / Math.max(1, pos.length * neg.length)
  const eng: Score = { kept: pos.filter((q) => q.x.shown).length / Math.max(1, pos.length), alarms: neg.filter((q) => q.x.shown).length / films.length }
  // where the line is drawn: as many real flaws as possible (95 of 100), then fewer, until the false alarms stay bearable —
  // but never fewer real ones than the engine alone keeps
  const score = (c: number): Score => ({ kept: pos.filter((q) => q.p >= c).length / Math.max(1, pos.length), alarms: neg.filter((q) => q.p >= c).length / films.length }), bear = eng.alarms * 1.6 + 0.5, ps = pos.map((q) => q.p).sort((a, b) => b - a), least = Math.ceil(eng.kept * pos.length)
  let cut = 0.5, net = score(cut); for (let want = Math.max(least, Math.ceil(pos.length * 0.95)); want >= least; want--) { cut = Math.max(0.02, Math.min(0.9, (ps[want - 1] ?? 0.5) - 1e-6)); net = score(cut); if (net.alarms <= bear) break }
  const m = fit(rows, epochs, 3, (e) => onStep((K + e / epochs) / (K + 1)))
  return { weights: { net: pack(m.net), mean: m.mean, sd: m.sd, cut }, metrics: { films: films.length, real: pos.length, false: neg.length, engine: eng, net, auc, cut, better: net.kept >= eng.kept && net.alarms <= bear && (net.alarms < eng.alarms * 0.9 || net.kept > eng.kept + 0.02) && auc > 0.7 } }
}
export type Judge = { p: (patch: string, f: Feat) => number; cut: number }
export const judgeOf = (w: Weights): Judge => ({ p: ask({ net: unpack(w.net), mean: w.mean, sd: w.sd }), cut: w.cut })
