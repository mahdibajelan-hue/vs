import { registerKey } from './registers'
import type { SectionView, StrungPipe } from './sections'

/**
 * Tie-in («اتصال نهایی و تای‌این»): each section is laid with its two ends open (for the radiography crawler); once its
 * neighbours are in the trench, the end of one section is joined to the start of the next by a tie-in weld — often
 * with a cut pipe or a pup — written on the day's «TIE-IN & CONNECTION» minute (CONE REP).
 */
interface LineLite { id: string; reportId: string; status: string; detail: Record<string, unknown> }
interface ReportLite { id: string; formKey: string; reportDate: string; status: string; reportNo?: string }

export interface TieDone { weldNo: string; reportNo: string; reportId: string; approved: boolean; date: string }
export interface TieBoundary { from: number; to: number; km: number; last: StrungPipe; first: StrungPipe; done?: TieDone }

/** the place a tie-in row stands for: «39-40» (or its own tieFrom / tieTo) */
const tieKey = (d: Record<string, unknown>): string => {
  if (d.tieFrom != null && d.tieTo != null) return `${Number(d.tieFrom)}-${Number(d.tieTo)}`
  const m = /^\s*(\d+)\s*[-–/]\s*(\d+)\s*$/.exec(String(d.sec ?? ''))
  return m ? `${Number(m[1])}-${Number(m[2])}` : ''
}

/** the joins between neighbouring sections that both have pipes on the line, with the tie-in made there (if any) */
export function tieBoundaries(sections: SectionView[], lines: LineLite[], reports: ReportLite[]): TieBoundary[] {
  const rep = new Map(reports.map((r) => [r.id, r])), done = new Map<string, TieDone>()
  for (const l of lines) {
    const r = rep.get(l.reportId)
    if (r?.formKey !== 'tie_in' || l.status === 'rejected') continue
    const k = tieKey(l.detail); if (!k) continue
    done.set(k, { weldNo: String(l.detail.weldNo ?? ''), reportNo: r.reportNo || r.id, reportId: r.id, approved: r.status === 'approved', date: r.reportDate })
  }
  const withPipes = sections.filter((s) => s.pipes.length).sort((a, b) => a.sec - b.sec)
  const out: TieBoundary[] = []
  for (let i = 0; i + 1 < withPipes.length; i++) {
    const a = withPipes[i], b = withPipes[i + 1]
    if (b.sec !== a.sec + 1) continue
    const last = a.pipes[a.pipes.length - 1], first = b.pipes[0]
    out.push({ from: a.sec, to: b.sec, km: first.km, last, first, done: done.get(`${a.sec}-${b.sec}`) })
  }
  return out
}

export interface TieInput {
  weldNo: string; pipeNo: string; lengthM: number | null; cutM: number | null; thkIn: number | null; bend: string
  /** welders' stamps: root & hot and filling & cap, on the right half (0–180) and the left half (180–0) */
  rootR: string; rootL: string; capR: string; capL: string
  routeN: number | null; canalN: number | null
}
/** the tie-in row and the minute's header it brings (place, welders of each half, the two sections joined) */
export function tieInRow(b: TieBoundary, x: TieInput): { row: Record<string, unknown>; data: Record<string, unknown> } {
  const row: Record<string, unknown> = { sec: `${b.from}-${b.to}`, weldNo: x.weldNo.trim(), pipeNo: x.pipeNo.trim() || b.first.raw, tieFrom: b.from, tieTo: b.to, km: b.km }
  if (x.lengthM != null) row.lengthM = x.lengthM
  if (x.thkIn != null) row.thkIn = x.thkIn
  if (x.cutM != null && x.cutM > 0) row.cutM = x.cutM
  if (x.bend.trim()) row.bendDeg = x.bend.trim()
  const ids = [x.rootR, x.rootL, x.capR, x.capL].map((s) => s.trim())
  const welders = new Set(ids.flatMap((s) => s.split(/[,،\s]+/)).map((s) => registerKey(s)).filter(Boolean))
  const data: Record<string, unknown> = { km: b.km, workPlace: `Sec: ${b.from}-${b.to}`, workType: 'TIE IN-CONNECTION', tieSecFrom: String(b.from), tieSecTo: String(b.to),
    wid1: ids[0], wid2: ids[1], wid3: ids[2], wid4: ids[3] }
  if (welders.size) data.weldersCount = welders.size
  if (x.routeN != null) data.routeN = x.routeN
  if (x.canalN != null) data.canalN = x.canalN
  return { row, data }
}

/** the field-joint coating of the tie-in welds, by «sec|weld» (the tie-in weld is coated like any other joint) */
export function tieCoats(lines: LineLite[], reports: ReportLite[]): Map<string, TieDone & { result: string }> {
  const rep = new Map(reports.map((r) => [r.id, r])), out = new Map<string, TieDone & { result: string }>()
  for (const l of lines) {
    const r = rep.get(l.reportId)
    if (r?.formKey !== 'fj_coating' || l.status === 'rejected') continue
    out.set(`${registerKey(l.detail.sec)}|${registerKey(l.detail.weldNo)}`, { weldNo: String(l.detail.weldNo ?? ''), reportNo: r.reportNo || r.id, reportId: r.id, approved: r.status === 'approved', date: r.reportDate, result: String(l.detail.result ?? '') })
  }
  return out
}
export const tieCoatKey = (b: TieBoundary) => `${registerKey(`${b.from}-${b.to}`)}|${registerKey(b.done?.weldNo ?? '')}`
