import { registerKey, type Pipe } from './registers'
import type { JointRec, SectionView, StrungPipe } from './sections'

/**
 * The line workbench («میز کار خط»): site work entered on a picture of the line — strings from the depot, bends on a
 * pipe, fit-ups between pipes, welders on a joint — and written as rows of that day's site minute of the form
 * (stringing, bending, fit-up, welding), which then goes round its signatures like any minute. This file holds the
 * pure parts: what the line looks like from the records, and the rows each act adds.
 */
interface LineLite { id: string; reportId: string; status: string; detail: Record<string, unknown> }
interface ReportLite { id: string; formKey: string; reportDate: string; front: string; status: string; data: Record<string, unknown> | null; reportNo?: string }

const formMap = (reports: ReportLite[]) => new Map(reports.map((r) => [r.id, r.formKey]))
const live = (lines: LineLite[]) => lines.filter((l) => l.status !== 'rejected')

/** every strung pipe with its chainage (from the stringing rows), its facts from the register */
export function strungPipes(lines: LineLite[], reports: ReportLite[], pipes: Pipe[]): StrungPipe[] {
  const formOf = formMap(reports), reg = new Map(pipes.map((p) => [p.key, p])), byKey = new Map<string, StrungPipe>()
  for (const l of live(lines)) {
    if (formOf.get(l.reportId) !== 'string') continue
    const key = registerKey(l.detail.pipeNo), km = Number(l.detail.km)
    if (!key || !Number.isFinite(km) || km <= 0) continue
    const p = reg.get(key)
    byKey.set(key, { key, raw: p?.raw ?? String(l.detail.pipeNo), km, lengthM: Number(l.detail.lengthM) || p?.lengthM || 12, thkIn: p?.wtIn ?? (Number(l.detail.thkIn) || null), odIn: p?.odIn ?? null })
  }
  return [...byKey.values()]
}

/**
 * The fit-ups made, with the state of each joint along the line of work: welded → radiography (accepted, or a repair
 * is needed → repaired → radiographed again) → field-joint coating. `unsigned` lists the minutes behind those steps
 * that are not approved yet (a section is cleared for lowering only when every step is done AND signed off).
 * `extra` = rows of a fit-up record being written.
 */
export function jointRecords(lines: LineLite[], reports: ReportLite[], exclude?: string, extra: Record<string, unknown>[] = []): JointRec[] {
  const rep = new Map(reports.map((r) => [r.id, r])), ls = live(lines)
  const k = (sec: unknown, no: unknown) => `${registerKey(sec)}|${registerKey(no)}`
  interface Ev { date: string; r: ReportLite; d: Record<string, unknown> }
  const welds = new Map<string, Ev>(), rts = new Map<string, Ev[]>(), repairs = new Map<string, Ev[]>(), coats = new Map<string, Ev>(), reqs = new Map<string, Ev[]>()
  const push = (m: Map<string, Ev[]>, key: string, e: Ev) => m.set(key, [...(m.get(key) ?? []), e])
  for (const l of ls) {
    const r = rep.get(l.reportId); if (!r) continue
    const d = l.detail, key = k(d.sec, d.weldNo ?? d.jointNo), e = { date: r.reportDate, r, d }
    if (r.formKey === 'welding') welds.set(key, e)
    else if (r.formKey === 'rt_report' && (d.result === 'acc' || d.result === 'rep')) push(rts, key, e)
    else if (r.formKey === 'weld_repair' && d.repairDone === 'done') push(repairs, key, e)
    else if (r.formKey === 'fj_coating' && d.result !== 'rej') coats.set(key, e)
    else if (r.formKey === 'rt_request' || r.formKey === 'rt_request_rp') push(reqs, key, e)
  }
  const byDate = (a: Ev, b: Ev) => a.date.localeCompare(b.date)
  const no = (r: ReportLite) => r.reportNo || r.id
  const rec = (d: Record<string, unknown>, mine: boolean, fit?: ReportLite): JointRec => {
    const key = k(d.sec, d.jointNo), w = welds.get(key), c = coats.get(key)
    // the last radiography decides; a repair counts when it is not older than the last «repair needed»
    const rt = (rts.get(key) ?? []).sort(byDate), last = rt[rt.length - 1]
    const rtOk = last?.d.result === 'acc', rtRep = last?.d.result === 'rep'
    const fix = rtRep ? (repairs.get(key) ?? []).sort(byDate).filter((x) => x.date >= last.date).pop() : undefined
    // the request that covers the joint as it stands: the last one not older than its weld (or its repair, once repaired)
    const since = fix?.date ?? w?.date ?? ''
    const req = w ? (reqs.get(key) ?? []).sort(byDate).filter((x) => x.date >= since).pop() : undefined
    const unsigned = [...new Set([fit, w?.r, req?.r, last?.r, fix?.r, c?.r].filter((r): r is ReportLite => !!r && r.status !== 'approved').map(no))]
    return { before: registerKey(d.pipeNo2), after: registerKey(d.pipeNo), sec: String(d.sec ?? ''), no: String(d.jointNo ?? ''), mine, welded: !!w, rtOk, rtRep, repaired: !!fix, coated: !!c,
      ...(req ? { requested: true, reqNo: String(req.r.data?.reqNo ?? req.d.rtReqNo ?? '') || no(req.r) } : {}),
      ...(rtRep ? { rtDefect: String(last.d.defect ?? ''), rtRepKind: String(last.d.repairKind ?? ''), rtReport: no(last.r), rtReqNo: String(last.d.rtReqNo ?? '') } : {}),
      ...(fix ? { repStamp: String(fix.d.stamp ?? ''), repLoc: String(fix.d.defectLoc ?? '') } : {}),
      ...(w ? { stamps: Object.fromEntries(Object.entries(w.d).filter(([f, v]) => f.startsWith('stamp') && v).map(([f, v]) => [f, String(v)])) } : {}),
      unsigned }
  }
  return [...ls.filter((l) => l.reportId !== exclude && rep.get(l.reportId)?.formKey === 'fitup').map((l) => rec(l.detail, false, rep.get(l.reportId))), ...extra.filter((d) => d.jointNo || d.pipeNo).map((d) => rec(d, true))]
}

/** where a joint stands in the line of work: the next thing it waits for */
export type JointStage = 'weld' | 'req' | 'rt' | 'repair' | 'rereq' | 'rert' | 'coat' | 'done'
/**
 * The next thing a joint waits for: welded → a radiography request (the contractor's «درخواست رادیوگرافی») → the
 * film's result (the radiography contractor's report) → if a repair is needed: the repair → a request again (RP/RS/RT)
 * → the result again → field-joint coating. A joint whose result is in without a recorded request still moves on.
 */
export function jointStage(j: JointRec): JointStage {
  if (!j.welded) return 'weld'
  if (j.rtRep) return j.repaired ? (j.requested ? 'rert' : 'rereq') : 'repair'
  if (!j.rtOk) return j.requested ? 'rt' : 'req'
  return j.coated ? 'done' : 'coat'
}

/** the bends made, by pipe: their two directions (for the mark on the pipe) */
export function bendsByPipe(lines: LineLite[], reports: ReportLite[]): Map<string, { lr: string; so: string; result: string }> {
  const formOf = formMap(reports), out = new Map<string, { lr: string; so: string; result: string }>()
  for (const l of live(lines)) if (formOf.get(l.reportId) === 'bend') { const key = registerKey(l.detail.pipeNo); if (key) out.set(key, { lr: String(l.detail.dirLR ?? ''), so: String(l.detail.dirSO ?? ''), result: String(l.detail.result ?? '') }) }
  return out
}

/** where the strung line ends today: the next pipe is laid from here */
export function lineEndKm(pipes: StrungPipe[]): number | null {
  let end: number | null = null
  for (const p of pipes) { const e = p.km + p.lengthM / 1000; if (end == null || e > end) end = e }
  return end == null ? null : Math.round(end * 1000) / 1000
}

/** the site minute a day's work goes to: the one of that form, day and front — open for entry or not */
export function dayReport<R extends ReportLite>(reports: R[], formKey: string, date: string, front: string): R | undefined {
  return reports.find((r) => r.formKey === formKey && r.reportDate === date && (r.front ?? '') === (front ?? ''))
}
export const OPEN_FOR_ENTRY = ['draft', 'returned', 'incomplete']
/** the header a new day's minute starts with: the last minute of the form (machine, WPS, pipe spec …), never the date-bound fields */
export function carriedHeader(reports: ReportLite[], formKey: string, front: string): Record<string, unknown> {
  const last = reports.filter((r) => r.formKey === formKey && (r.front ?? '') === (front ?? '')).sort((a, b) => b.reportDate.localeCompare(a.reportDate))[0] ?? reports.filter((r) => r.formKey === formKey).sort((a, b) => b.reportDate.localeCompare(a.reportDate))[0]
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(last?.data ?? {})) if (!['seed', 'uitest', 'reqNo', 'depot'].includes(k) && typeof v !== 'object') out[k] = v
  return out
}

/* ── bending ───────────────────────────────────────────────────────────────────────────── */
export interface BendInput { plan: '' | 'IPR' | 'IPL'; planDeg: number | null; profile: '' | 'SB' | 'OB'; profileDeg: number | null; ovalPct: number | null; ovalMm: number | null; result: 'acc' | 'rej' }
const deg = (dir: string, d: number | null) => (dir && d != null && d > 0 ? `${dir} ${Math.round(d * 10) / 10}°` : '')
export function bendRow(p: StrungPipe, b: BendInput): Record<string, unknown> {
  return { km: p.km, pipeNo: p.raw, ...(p.odIn != null ? { diaIn: p.odIn } : {}), lengthM: p.lengthM, ...(p.thkIn != null ? { wtMm: Math.round(p.thkIn * 2540) / 100 } : {}),
    dirLR: deg(b.plan, b.planDeg), dirSO: deg(b.profile, b.profileDeg), ...(b.ovalPct != null ? { ovalPct: b.ovalPct } : {}), ...(b.ovalMm != null ? { ovalMm: b.ovalMm } : {}), result: b.result }
}

/** a pipe's bend as the sheets write it: «IPR 6° · SB 3°» */
export const bendText = (b?: { lr: string; so: string }) => (b ? [b.lr, b.so].filter(Boolean).join(' · ') : '')

/* ── welding ───────────────────────────────────────────────────────────────────────────── */
/** the eight stamp cells of the welding sheet: four passes, on the pipe's left side (L, stored as «…C») and right side (R) */
export const PASSES = [{ k: 'Root', fa: 'ریشه' }, { k: 'Hot', fa: 'گرم' }, { k: 'Fill', fa: 'پرکن' }, { k: 'Cap', fa: 'روکش' }] as const
export const SIDES = [{ k: 'C', fa: 'L — سمت چپ' }, { k: '', fa: 'R — سمت راست' }] as const
export const stampField = (pass: string, side: string) => `stamp${pass}${side}`
export type Stamps = Record<string, string>
/** one welding row per joint: the joint, the pipe after it with its facts, the welders' stamps and the visual check */
export function weldRow(j: JointRec, after: StrungPipe | undefined, stamps: Stamps, vt: 'acc' | 'rej' | '', bend?: { lr: string; so: string }): Record<string, unknown> {
  const row: Record<string, unknown> = { sec: j.sec, weldNo: j.no, pipeNo: after?.raw ?? j.after }
  if (after) { row.lengthM = after.lengthM; if (after.thkIn != null) row.thkIn = after.thkIn; if (after.odIn != null) row.sizeIn = after.odIn }
  const b = bendText(bend); if (b) row.bendDeg = b
  for (const [f, v] of Object.entries(stamps)) if (v) row[f] = v
  if (vt) row.vt = vt
  return row
}

/* ── radiography request ───────────────────────────────────────────────────────────────── */
/**
 * A radiography request row: the joint, its wall and diameter, the welders' stamps of its welding row (two rows on the
 * paper, L and R), and a remark. A repaired joint goes on the RP / RS / RT request (`rt_request_rp`) with the repair
 * written in the remark; a first shot on the full request (`rt_request`).
 */
export function rtRequestRow(j: JointRec, after: StrungPipe | undefined, remark: string): { form: 'rt_request' | 'rt_request_rp'; row: Record<string, unknown> } {
  const again = j.repaired || j.rtRep
  const row: Record<string, unknown> = { sec: j.sec, weldNo: j.no }
  if (after?.thkIn != null) row.thkIn = after.thkIn
  if (after?.odIn != null) row.odIn = after.odIn
  if (!again) for (const [f, v] of Object.entries(j.stamps ?? {})) if (v) row[f] = v
  // a repaired joint: only its repaired segment is shot again — the request type, the repair welder and the segment
  if (again) {
    const k = (j.rtRepKind ?? '').toUpperCase()
    row.repKind = k === 'RS' || k === 'RT' ? k : 'RP'
    if (j.repStamp) row.stNo = j.repStamp
    if (j.repLoc) row.segment = j.repLoc.replace(/^\s*cm\s*[:.]?\s*/i, '').replace(/[()]/g, '').trim()
  }
  const note = [again ? j.rtDefect ?? '' : '', remark.trim()].filter(Boolean).join(' — ')
  if (note) row.remark = note
  return { form: again ? 'rt_request_rp' : 'rt_request', row }
}

/** the repair radiography request as the crew confirms it: the request type, the repair welder, the segment shot again */
export interface RtRepairInput { repKind: 'RP' | 'RS' | 'RT'; stNo: string; segment: string; remark: string }
/** a row of the RP / RS / RT request: the repaired joint with the corrected type, welder and segment */
export function rtRepairRequestRow(j: JointRec, after: StrungPipe | undefined, x: RtRepairInput): Record<string, unknown> {
  const row = rtRequestRow({ ...j, repaired: true }, after, x.remark).row
  row.repKind = x.repKind
  if (x.stNo.trim()) row.stNo = x.stNo.trim(); else delete row.stNo
  const seg = x.segment.replace(/^\s*cm\s*[:.]?\s*/i, '').replace(/[()]/g, '').trim()
  if (seg) row.segment = seg; else delete row.segment
  return row
}

/* ── radiography, repair, field-joint coating ──────────────────────────────────────────── */
export interface RtInput { result: 'acc' | 'rep'; repairKind: string; defect: string; rtReqNo: string }
/** a radiography report row: the joint, the pipe's size and wall, the film's verdict */
export function rtRow(j: JointRec, after: StrungPipe | undefined, x: RtInput): Record<string, unknown> {
  const row: Record<string, unknown> = { sec: j.sec, weldNo: j.no, result: x.result }
  if (x.rtReqNo.trim()) row.rtReqNo = x.rtReqNo.trim()
  if (after?.odIn != null) row.odIn = after.odIn
  if (after?.thkIn != null) row.thkIn = after.thkIn
  if (x.result === 'rep') { if (x.repairKind) row.repairKind = x.repairKind; if (x.defect.trim()) row.defect = x.defect.trim() }
  return row
}
/**
 * The radiography report row a film interpretation gives (quality module, once the NDT inspector signs the round): the
 * joint, its request number, size and wall, the verdict — accepted, repair, or cut-out (written as repair «CO») — and
 * the rejected indications with their place («IF 25mm @3h»). `round` > 0 is the film of a repair.
 */
export interface RtResultInput {
  sec: string; weldNo: string; reqNo?: string; odIn?: number | null; thkIn?: number | null; round: number
  verdict: 'accept' | 'repair' | 'cut_out'
  defects: { code: string; lengthMm: number; clock: number | null; positionMm?: number | null; verdict: string | null }[]
}
export function rtResultRow(x: RtResultInput): Record<string, unknown> {
  const row: Record<string, unknown> = { sec: x.sec, weldNo: x.weldNo, result: x.verdict === 'accept' ? 'acc' : 'rep', source: 'qc' }
  if (x.verdict === 'cut_out') row.repairKind = 'CO'
  if (x.reqNo) row.rtReqNo = x.reqNo
  if (x.odIn != null && Number.isFinite(x.odIn)) row.odIn = x.odIn
  if (x.thkIn != null && Number.isFinite(x.thkIn)) row.thkIn = x.thkIn
  if (x.round > 0) row.round = x.round
  const where = (dd: RtResultInput['defects'][number]) => (dd.clock != null ? ` @${Math.round(dd.clock * 10) / 10}h` : dd.positionMm ? ` cm ${Math.round(dd.positionMm / 10)}` : '')
  const bad = x.defects.filter((dd) => dd.verdict && dd.verdict !== 'accept').map((dd) => `${dd.code || '?'} ${Math.round(dd.lengthMm)}mm${where(dd)}`)
  if (bad.length) row.defect = bad.join(' · ')
  return row
}

export interface RepairInput { stamp: string; defectType: string; defectLoc: string; vtCheck: 'acc' | 'rej' | '' }
/** a weld repair row: the repaired joint, who repaired it, the defect (carried from the film) and the visual check */
export function repairRow(j: JointRec, x: RepairInput): Record<string, unknown> {
  const row: Record<string, unknown> = { sec: j.sec, weldNo: j.no, repairDone: 'done' }
  if (x.stamp.trim()) row.stamp = x.stamp.trim()
  const dt = x.defectType.trim() || [j.rtRepKind, j.rtDefect].filter(Boolean).join(' ')
  if (dt) row.defectType = dt
  if (x.defectLoc.trim()) row.defectLoc = x.defectLoc.trim()
  if (x.vtCheck) row.vtCheck = x.vtCheck
  if (j.rtReport) row.rtReportNo = j.rtReport
  if (j.rtReqNo) row.rtReqNo = j.rtReqNo
  return row
}
/**
 * The field-joint coating sheet of one joint (Coating1): the conditions, surface preparation and materials of the day
 * (`sheet`, the same for the joints coated together), the coating thickness at four points around 3, 6, 9 and 12
 * o'clock (`points`, key «t12_3» = 12 o'clock, point 3) and the verdict.
 */
export interface CoatInput { sheet: Record<string, string | number | null>; points: Record<string, number | null>; result: 'acc' | 'rej'; remark: string }
/** a field-joint coating row; each clock also gets its thinnest point (`thk12`, `thk3`…) — what the weld file and QC read */
export function coatRow(j: { sec: string; no: string }, x: CoatInput): Record<string, unknown> {
  const row: Record<string, unknown> = { sec: j.sec, weldNo: j.no, result: x.result }
  for (const [k, v] of Object.entries(x.sheet)) if (v != null && String(v).trim() !== '') row[k] = typeof v === 'string' ? v.trim() : v
  for (const h of [3, 6, 9, 12]) {
    const pts = [1, 2, 3, 4].map((n) => x.points[`t${h}_${n}`]).map((v, i) => { if (v != null && Number.isFinite(v)) row[`t${h}_${i + 1}`] = v; return v }).filter((v): v is number => v != null && Number.isFinite(v))
    if (pts.length) row[`thk${h}`] = Math.min(...pts)
  }
  if (x.remark.trim()) row.remark = x.remark.trim()
  return row
}
/** the dew point (°C) of the air from its temperature and relative humidity (Magnus formula) */
export function dewPoint(tC: number, rh: number): number | null {
  if (!Number.isFinite(tC) || !Number.isFinite(rh) || rh <= 0 || rh > 100) return null
  const g = Math.log(rh / 100) + (17.62 * tC) / (243.12 + tC)
  return Math.round(((243.12 * g) / (17.62 - g)) * 10) / 10
}

/* ── lowering ──────────────────────────────────────────────────────────────────────────── */
/** the sections lowered into the trench, from the lowering minutes («Line/Sec No.» of a «Main» row) */
export function loweredSections(lines: LineLite[], reports: ReportLite[]): Map<string, { reportNo: string; reportId: string; approved: boolean; date: string }> {
  const rep = new Map(reports.map((r) => [r.id, r])), out = new Map<string, { reportNo: string; reportId: string; approved: boolean; date: string }>()
  for (const l of live(lines)) {
    const r = rep.get(l.reportId)
    if (r?.formKey !== 'lowering' || l.detail.kind === 'crossing') continue
    const sec = registerKey(l.detail.lineSec).replace(/^SEC[\s.:-]*/, '')
    if (sec) out.set(sec, { reportNo: r.reportNo || r.id, reportId: r.id, approved: r.status === 'approved', date: r.reportDate })
  }
  return out
}
export interface LowerInput {
  trenchDepthM: number | null; trenchWidthM: number | null; trenchOk: boolean
  padHeightCm: number | null; padSpacingM: number | null; padOk: boolean
  holVoltKv: number | null; holidayOk: boolean; remark: string
}
/** the lowering & holiday row of one section: its joints and chainage, the trench and padding checks (civil) and the holiday test (coating) */
export function loweringRow(v: SectionView, x: LowerInput): Record<string, unknown> {
  const js = v.slots.filter((s) => s.joint).map((s) => s.joint!.no)
  const first = v.pipes[0], last = v.pipes[v.pipes.length - 1]
  const lenM = v.pipes.reduce((t, p) => t + p.lengthM, 0)
  const row: Record<string, unknown> = { kind: 'main', lineSec: String(v.sec), loweredM: Math.round(lenM * 100) / 100, loweredNo: v.pipes.length, holiday: x.holidayOk ? 'acc' : 'rej',
    trenchOk: x.trenchOk ? 'acc' : 'rej', padOk: x.padOk ? 'acc' : 'rej' }
  if (js.length) { row.weldFrom = js[0]; row.weldTo = js[js.length - 1] }
  if (first) { row.kmFrom = first.km; row.kmTo = Math.round((last.km + last.lengthM / 1000) * 1000) / 1000 }
  for (const f of ['trenchDepthM', 'trenchWidthM', 'padHeightCm', 'padSpacingM', 'holVoltKv'] as const) if (x[f] != null) row[f] = x[f]
  if (x.remark.trim()) row.remark = x.remark.trim()
  return row
}
