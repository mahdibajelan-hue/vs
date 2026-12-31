import type { VRecord, VSegment } from '../useVoice'

/** in the order of the meeting: recordings one after another */
export const baseOf = (records: VRecord[], id: string) => { let b = 0; for (const r of [...records].sort((a, c) => a.created_at.localeCompare(c.created_at))) { if (r.id === id) break; b += r.ms } return b }
export interface Bar { h: number; speaker: string | null; heard: boolean }
const LONG = [2, 5, 10, 20, 40, 60, 90, 120, 180, 240, 360, 480, 720].map((m) => m * 60_000)
/** a length with room to grow, so that the bars of a running recording do not shift at every second */
export const roomFor = (ms: number) => LONG.find((x) => ms < x * 0.96) ?? ms * 1.1

/** The meeting as `n` bars. Height: how loud it was where that is known, otherwise how much was said in that time. Colour: who spoke longest in it. */
export function barsOf(segments: VSegment[], records: VRecord[], total: number, n: number, /** how loud each half second of a recording was, where that is known */ sound: Map<string, number[]> = new Map()): Bar[] {
  const step = Math.max(1, total / n), said = Array.from({ length: n }, () => ({ ms: 0, chars: 0, by: new Map<string, number>() })), level: number[] = Array.from({ length: n }, () => -1)
  for (const s of segments) {
    if (!s.part_id) continue; const dur = Math.max(1, s.to_ms - s.from_ms), end = s.ord + dur
    for (let i = Math.max(0, Math.floor(s.ord / step)); i < n && i * step < end; i++) { const over = Math.min(end, (i + 1) * step) - Math.max(s.ord, i * step); if (over <= 0) continue; const b = said[i]; b.ms += over; b.chars += s.text.length * over / dur; b.by.set(s.speaker_id ?? '', (b.by.get(s.speaker_id ?? '') ?? 0) + over) }
  }
  for (const r of records) { const base = baseOf(records, r.id); sound.get(r.id)?.forEach((l, k) => { const i = Math.floor((base + k * 500) / step); if (i < n) level[i] = Math.max(level[i], l ?? 0) }) }
  return said.map((b, i) => {
    const cover = Math.min(1, b.ms / step), rate = b.ms ? Math.min(1, b.chars / (b.ms / 1000) / 16) : 0, top = [...b.by].sort((x, y) => y[1] - x[1])[0]?.[0]
    return { h: level[i] >= 0 ? 8 + 92 * level[i] : cover ? 10 + cover * (b.chars ? 14 + 76 * rate : 34) : 0, speaker: top || null, heard: level[i] >= 0 || cover > 0 }
  })
}
export const lengthOf = (segments: VSegment[], records: VRecord[]) => Math.max(records.reduce((a, r) => a + r.ms, 0), ...segments.filter((s) => s.part_id).map((s) => s.ord + s.to_ms - s.from_ms), 0)
