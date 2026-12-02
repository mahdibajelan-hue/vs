import { registerKey } from './registers'
import type { SectionView, StrungPipe } from './sections'

/**
 * Connection and tie-in («کانکشن و تای‌این»), both on the day's «TIE-IN & CONNECTION» minute (CONE REP): each section is
 * laid with its two ends open (for the radiography crawler); once its neighbours are in the trench, the end of one
 * section is joined to the start of the next — a CONNECTION — often with a cut pipe or a pup. A TIE-IN joins the new
 * line to a line already carrying gas, at one of its ends (shown as section 0 on that side: «0-1», «12-0»).
 */
interface LineLite { id: string; reportId: string; status: string; detail: Record<string, unknown> }
interface ReportLite { id: string; formKey: string; reportDate: string; status: string; reportNo?: string }

export interface TieDone { weldNo: string; reportNo: string; reportId: string; approved: boolean; date: string }
export interface TieBoundary { from: number; to: number; km: number; last: StrungPipe; first: StrungPipe; done?: TieDone
  /** a tie-in to the gas-filled line, before the section's start or after its end (no `live`: a connection of two sections) */ live?: 'start' | 'end' }
/** «کانکشن سکشن ۳ به ۴» / «تای‌این خط گازدار به سکشن ۱» */
export const tieTitle = (b: Pick<TieBoundary, 'from' | 'to' | 'live'>, fa: (n: number) => string) =>
  b.live === 'start' ? `تای‌این خط گازدار به سکشن ${fa(b.to)}` : b.live === 'end' ? `تای‌این سکشن ${fa(b.from)} به خط گازدار` : `کانکشن سکشن ${fa(b.from)} به سکشن ${fa(b.to)}`
/** a tie-in to the gas-filled line at a section's start or end */
export function liveBoundary(sections: SectionView[], sec: number, side: 'start' | 'end', done?: TieDone): TieBoundary | null {
  const v = sections.find((x) => x.sec === sec && x.pipes.length); if (!v) return null
  const ps = [...v.pipes].sort((a, b) => a.km - b.km), p = side === 'start' ? ps[0] : ps[ps.length - 1]
  return side === 'start' ? { from: 0, to: sec, km: p.km, last: p, first: p, live: 'start', done } : { from: sec, to: 0, km: p.km + (p.lengthM || 0) / 1000, last: p, first: p, live: 'end', done }
}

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
  // the tie-ins to the gas-filled line recorded so far
  for (const [k, d] of done) {
    const [f, t] = k.split('-').map(Number)
    const b = f === 0 ? liveBoundary(sections, t, 'start', d) : t === 0 ? liveBoundary(sections, f, 'end', d) : null
    if (b) out.push(b)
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
  const row: Record<string, unknown> = { sec: b.live ? `LIVE-${b.live === 'start' ? b.to : b.from}` : `${b.from}-${b.to}`, kind: b.live ? 'tiein' : 'connection', weldNo: x.weldNo.trim(), pipeNo: x.pipeNo.trim() || b.first.raw, tieFrom: b.from, tieTo: b.to, km: b.km }
  if (x.lengthM != null) row.lengthM = x.lengthM
  if (x.thkIn != null) row.thkIn = x.thkIn
  if (x.cutM != null && x.cutM > 0) row.cutM = x.cutM
  if (x.bend.trim()) row.bendDeg = x.bend.trim()
  const ids = [x.rootR, x.rootL, x.capR, x.capL].map((s) => s.trim())
  const welders = new Set(ids.flatMap((s) => s.split(/[,،\s]+/)).map((s) => registerKey(s)).filter(Boolean))
  const data: Record<string, unknown> = { km: b.km, workPlace: b.live ? `Sec: ${b.live === 'start' ? `LIVE LINE-${b.to}` : `${b.from}-LIVE LINE`}` : `Sec: ${b.from}-${b.to}`, workType: b.live ? 'TIE-IN' : 'CONNECTION', tieSecFrom: b.live === 'start' ? 'LIVE' : String(b.from), tieSecTo: b.live === 'end' ? 'LIVE' : String(b.to),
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
