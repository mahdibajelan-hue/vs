/** The voices of the pieces of a long meeting put together: which voice of this piece is which voice of the ones before. */
import { cosine, unit } from './diarize.ts'
import { named, plain, type Person } from '../../../../../supabase/functions/office-voice/mind.ts'

export interface Voice { part: string; voice: number; vector: number[]; seconds: number; speaker: string | null }
/** alike enough to be one person · so little speech that it only joins, never opens a new one */
export const SAME = 0.5, FAINT = 2.5
export function centre(voices: Voice[]): number[] | null {
  if (!voices.length) return null
  const s = new Float64Array(voices[0].vector.length); for (const v of voices) { const u = unit(v.vector), w = Math.min(60, Math.max(0.5, v.seconds)); for (let i = 0; i < s.length; i++) s[i] += (u[i] ?? 0) * w }
  return unit(s)
}
/** for each voice of a new piece: the speaker it belongs to, or null for a voice not heard before */
export function belongs(known: { id: string; voices: Voice[] }[], fresh: { vector: number[]; seconds: number }[]): (string | null)[] {
  const c = known.map((k) => ({ id: k.id, v: centre(k.voices) })).filter((k): k is { id: string; v: number[] } => !!k.v), out: (string | null)[] = fresh.map(() => null), taken = new Set<string>()
  const pairs = fresh.flatMap((f, i) => c.map((k) => ({ i, id: k.id, s: cosine(f.vector, k.v) }))).sort((a, b) => b.s - a.s)
  for (const p of pairs) {
    if (out[p.i] || p.s < (fresh[p.i].seconds < FAINT ? SAME - 0.12 : SAME)) continue
    // two voices of one piece were already told apart: they are one person only when both are very close to him
    if (taken.has(p.id) && p.s < SAME + 0.12) continue
    out[p.i] = p.id; taken.add(p.id)
  }
  return out
}
/** speakers so alike that they may be one person */
export function twins(speakers: { id: string; voices: Voice[] }[]): [string, string, number][] {
  const c = speakers.map((s) => ({ id: s.id, v: centre(s.voices) })), out: [string, string, number][] = []
  for (let i = 0; i < c.length; i++) for (let j = 0; j < i; j++) { const a = c[i].v, b = c[j].v; if (!a || !b) continue; const s = cosine(a, b); if (s >= 0.42) out.push([c[j].id, c[i].id, s]) }
  return out.sort((a, b) => b[2] - a[2])
}
const INTRO = /هستم|بنده |اینجانب|در خدمت|معرفی میکنم|معرفی می کنم|من .{3,60} از /
/** who introduced himself: a person of the list named by the voice itself near the start. A guess for the secretary, never a certainty. */
export function introduced(turns: { speaker: string | null; at: number; text: string }[], people: Person[], start: number): Map<string, { person: number; words: string }> {
  const by = new Map<string, { person: number; words: string }>(), used = new Map<number, string[]>()
  for (const t of turns) {
    if (!t.speaker || by.has(t.speaker) || t.at - start > 15 * 60_000 || !INTRO.test(`${plain(t.text)} `)) continue
    const who = people.flatMap((p, i) => (named(p, t.text, people) ? [i] : [])); if (who.length !== 1) continue
    by.set(t.speaker, { person: who[0], words: t.text.slice(0, 120) }); used.set(who[0], [...(used.get(who[0]) ?? []), t.speaker])
  }
  for (const ids of used.values()) if (ids.length > 1) for (const id of ids) by.delete(id)
  return by
}
