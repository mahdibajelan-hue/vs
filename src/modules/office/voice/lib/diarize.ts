/**
 * Who spoke when, inside the system: no sound leaves the browser for this. A small model finds where there is speech, another turns
 * every 1.5 seconds of it into a voice vector (192 numbers); vectors of one voice lie close together. What comes out are turns — from
 * when to when, and which voice — that are then written down one by one, so the time and the speaker of every sentence are known
 * whatever engine writes the words.
 */
import { BANDS, fbank, RATE } from './fbank.ts'

export interface Engine {
  /** the chance of speech in every 32 ms of 16 kHz sound */ speech: (samples: Float32Array) => Promise<Float32Array>
  /** the voice vector of one window of frames × 80 mel values */ voice: (window: Float32Array, frames: number) => Promise<Float32Array>
}
export interface Turn { /** milliseconds from the start of the sound */ from: number; to: number; /** the voice, numbered in this piece of sound */ voice: number; /** how much closer to this voice than to the next one: 0…1 */ sure: number }
export interface Pieces { turns: Turn[]; /** the mean vector of each voice, length one, and the seconds it rests on */ voices: { vector: number[]; seconds: number }[] }

/** a turn that has gone on this long ends at the next breath, and at the very latest here: a line one can read, a sound an engine can take */
const ENOUGH = 25_000, LONG = 45_000
/** a pause of one speaker shorter than this does not end his turn: engines write a whole sentence far better than its scraps */
const BREATH = 1500
const DIM = 192, WIN = 150, STEP = 75, FRAME = 512
export const cosine = (a: ArrayLike<number>, b: ArrayLike<number>) => { let s = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i] } return x && y ? s / Math.sqrt(x * y) : 0 }
export function unit(v: ArrayLike<number>): number[] { let n = 0; for (let i = 0; i < v.length; i++) n += v[i] * v[i]; n = Math.sqrt(n) || 1; return Array.from(v, (x) => x / n) }

/** stretches of speech in samples: a gap shorter than 0.35 s does not end one, a sound shorter than 0.25 s is none */
export function speechOf(chance: Float32Array, length: number): [number, number][] {
  const out: [number, number][] = []; let on = -1, quiet = 0
  for (let i = 0; i <= chance.length; i++) {
    const p = i < chance.length ? chance[i] : 0
    if (on < 0) { if (p >= 0.5) { on = i; quiet = 0 } continue }
    if (p >= 0.35) quiet = 0; else quiet++
    if (quiet >= 11 || i === chance.length) { const end = i - quiet + 1; if (end - on >= 8) out.push([Math.max(0, on * FRAME - 1200), Math.min(length, end * FRAME + 1200)]); on = -1 }
  }
  return out.reduce<[number, number][]>((a, r) => { const l = a[a.length - 1]; if (l && r[0] <= l[1]) l[1] = r[1]; else a.push([...r]); return a }, [])
}

/** voices put together while the closest two groups are alike enough (average of all pairs) */
export function group(vectors: number[][], alike: number, weight: number[] = vectors.map(() => 1)): number[] {
  const n = vectors.length, of = vectors.map((_, i) => i); if (n < 2) return of
  const sim = Array.from({ length: n }, (_, i) => Float64Array.from({ length: n }, (_, j) => (i === j ? -2 : cosine(vectors[i], vectors[j])))), size = [...weight], live = new Set(of)
  const best = of.map((i) => { let b = -1; for (let j = 0; j < n; j++) if (j !== i && (b < 0 || sim[i][j] > sim[i][b])) b = j; return b })
  for (;;) {
    let a = -1; for (const i of live) if (a < 0 || sim[i][best[i]] > sim[a][best[a]]) a = i
    if (a < 0 || live.size < 2 || sim[a][best[a]] < alike) break
    const b = best[a]
    for (const k of live) if (k !== a && k !== b) sim[a][k] = sim[k][a] = (sim[a][k] * size[a] + sim[b][k] * size[b]) / (size[a] + size[b])
    size[a] += size[b]; live.delete(b); for (let i = 0; i < n; i++) if (of[i] === b) of[i] = a
    if (live.size < 2) break
    for (const i of live) if (i === a || best[i] === a || best[i] === b) { let m = -1; for (const j of live) if (j !== i && (m < 0 || sim[i][j] > sim[i][m])) m = j; best[i] = m }
  }
  const names = new Map<number, number>(); return of.map((x) => { if (!names.has(x)) names.set(x, names.size); return names.get(x)! })
}

export interface Tune { alike: number; /** the least share of windows a voice of its own needs */ least: number; /** what a change of speaker costs */ change: number }
export const TUNE: Tune = { alike: 0.35, least: 2, change: 0.1 }

export async function diarize(samples: Float32Array, engine: Engine, tune: Tune = TUNE): Promise<Pieces> {
  const speech = speechOf(await engine.speech(samples), samples.length); if (!speech.length) return { turns: [], voices: [] }
  const m = fbank(samples), frames = m.length / BANDS
  // a window every 0.75 s; it stays inside its stretch of speech, and a short stretch is one window of its own length
  const at: number[] = [], own: number[] = [], vec: number[][] = []
  for (const [k, [a, b]] of speech.entries()) {
    const lo = Math.min(frames - 1, Math.floor(a / 160)), hi = Math.min(frames, Math.ceil(b / 160)), n = Math.max(1, Math.round((hi - lo - WIN) / STEP) + 1)
    for (let j = 0; j < n; j++) {
      const s = hi - lo <= WIN ? lo : Math.round(lo + (j * (hi - lo - WIN)) / Math.max(1, n - 1)), e = Math.min(hi, s + WIN)
      if (e - s < 25) continue
      at.push((s + e) / 2); own.push(k); vec.push(Array.from(await engine.voice(m.slice(s * BANDS, e * BANDS), e - s)))
    }
  }
  if (!vec.length) return { turns: [], voices: [] }
  let of = group(vec, tune.alike)
  const centres = () => { const k = Math.max(...of) + 1; return Array.from({ length: k }, (_, c) => { const s = new Float64Array(DIM); let n = 0; of.forEach((x, i) => { if (x === c) { n++; for (let d = 0; d < DIM; d++) s[d] += vec[i][d] } }); return { v: unit(s), n } }) }
  // a handful of odd windows (a cough, two people at once) is not a voice of its own
  let cs = centres(); if (cs.some((c) => c.n >= tune.least)) cs = cs.filter((c) => c.n >= tune.least)
  // each window again to the closest voice, with a price for every change: the cheapest way through the talk
  for (let round = 0; round < 2; round++) {
    const cost = vec.map((v) => cs.map((c) => 1 - cosine(v, c.v))), back: number[][] = []; let sum = cost[0].slice()
    for (let i = 1; i < vec.length; i++) { const lead = sum.indexOf(Math.min(...sum)), step = own[i] === own[i - 1] ? tune.change : tune.change / 2, b: number[] = []; sum = cost[i].map((c, k) => { const move = sum[lead] + step < sum[k]; b.push(move ? lead : k); return c + (move ? sum[lead] + step : sum[k]) }); back.push(b) }
    let k = sum.indexOf(Math.min(...sum)); of = new Array(vec.length); of[vec.length - 1] = k; for (let i = vec.length - 2; i >= 0; i--) { k = back[i][k]; of[i] = k }
    const next = centres(), kept = next.map((c, i) => (c.n ? i : -1)).filter((i) => i >= 0); of = of.map((x) => kept.indexOf(x)); cs = kept.map((i) => next[i])
  }
  const turns: Turn[] = []
  speech.forEach(([a, b], k) => {
    const idx = own.flatMap((x, i) => (x === k ? [i] : []))
    if (!idx.length) return
    idx.forEach((i, j) => {
      const from = j === 0 ? a : ((at[idx[j - 1]] + at[i]) / 2) * 160, to = j === idx.length - 1 ? b : ((at[i] + at[idx[j + 1]]) / 2) * 160, l = turns[turns.length - 1]
      const near = cs.map((c) => cosine(vec[i], c.v)), mine = near[of[i]], other = Math.max(...near.filter((_, x) => x !== of[i]), mine - 0.3), sure = Math.max(0, Math.min(1, (mine - other) / 0.3))
      const ms = (x: number) => Math.round((x / RATE) * 1000)
      const more = l && l.voice === of[i] && (j ? ms(to) - l.from < LONG : ms(from) - l.to < BREATH && l.to - l.from < ENOUGH)
      if (l && more) { const w = l.to - l.from, n = ms(to) - ms(from); l.sure = (l.sure * w + sure * n) / (w + n); l.to = ms(to) } else turns.push({ from: ms(from), to: ms(to), voice: of[i], sure })
    })
  })
  const seconds = cs.map(() => 0); for (const t of turns) seconds[t.voice] += (t.to - t.from) / 1000
  return { turns, voices: cs.map((c, i) => ({ vector: c.v, seconds: seconds[i] })) }
}
