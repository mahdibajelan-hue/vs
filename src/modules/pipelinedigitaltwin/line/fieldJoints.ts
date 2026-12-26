import type { JointStatusField } from '../types'
import { registerKey } from '../../execution/lib/registers'
import { coatTestVerdict } from '../../execution/lib/weldFile'
import { dayOf, type Span } from './lineModel'

/** the forms of the execution module that say what was done to a joint, in the order the work goes */
export const JOINT_FORMS = ['fitup', 'welding', 'tie_in', 'rt_report', 'weld_repair', 'fj_coating', 'bond_test']
/** what one form row says of a joint: the stage it moves and the day */
export interface JointEvent { day: number; field: JointStatusField; value: string }
/** a joint of the execution module at its place on the line: `from`–`km` = the pipe that ends at it (km from the start of the route) */
export interface FieldJoint { sec: string; no: string; from: number; km: number; events: JointEvent[] }
export interface FormRow { form: string; date: string; detail: Record<string, unknown> }
/** `unplaced` = joints with work recorded on them whose pipe is in no stringing minute: their kilometre is not known */
export interface FieldJoints { joints: FieldJoint[]; unplaced: number }

const num = (v: unknown) => { const x = Number(v); return v === '' || v == null || !Number.isFinite(x) ? null : x }
const text = (v: unknown) => String(v ?? '').trim()

function eventOf(form: string, d: Record<string, unknown>, day: number): JointEvent[] {
  switch (form) {
    case 'welding': case 'tie_in': return [{ day, field: 'weldingStatus', value: 'welded' }]
    case 'rt_report': return d.result === 'acc' ? [{ day, field: 'ndtStatus', value: 'passed' }] : d.result === 'rep' ? [{ day, field: 'ndtStatus', value: 'repair_required' }] : d.result === 'rej' ? [{ day, field: 'ndtStatus', value: 'failed' }] : []
    // repaired: no longer to be sent back, but it waits for its new film
    case 'weld_repair': return d.repairDone === 'done' ? [{ day, field: 'weldingStatus', value: 'repaired' }, { day, field: 'ndtStatus', value: 'pending' }] : []
    case 'fj_coating': return [{ day, field: 'coatingStatus', value: d.result === 'rej' ? 'failed' : 'completed' }]
    case 'bond_test': return coatTestVerdict(d) === 'rej' ? [{ day, field: 'coatingStatus', value: 'failed' }] : []
    default: return []
  }
}

/**
 * The joints of the execution module laid on the line. A welding, radiography or coating row names a joint, not a kilometre;
 * the place comes from the pipes of the joint: the fit-up (or welding) row names them, and the stringing minutes say where
 * each pipe was laid. A tie-in carries its own kilometre.
 */
export function placeJoints(rows: FormRow[], strings: { pipeNo: unknown; km: unknown; lengthM: unknown }[], startKm: number): FieldJoints {
  const pipes = new Map<string, { km: number; len: number }>()
  for (const r of strings) { const key = registerKey(r.pipeNo), km = num(r.km); if (key && km != null && km > 0) pipes.set(key, { km, len: (num(r.lengthM) || 12) / 1000 }) }
  interface J { sec: string; no: string; before: string; after: string; own: number | null; events: (JointEvent & { order: number })[] }
  const by = new Map<string, J>()
  for (const r of rows) {
    const d = r.detail, sec = registerKey(d.sec), no = registerKey(d.weldNo || d.jointNo), order = JOINT_FORMS.indexOf(r.form)
    if (!no || order < 0) continue
    const key = `${sec}|${no}`, j = by.get(key) ?? { sec: text(d.sec), no: text(d.weldNo || d.jointNo), before: '', after: '', own: null, events: [] }
    if (r.form === 'fitup' || r.form === 'welding' || r.form === 'tie_in') { j.after ||= registerKey(d.pipeNo); j.before ||= registerKey(d.pipeNo2) }
    if (r.form === 'tie_in') { const km = num(d.km); if (km != null && km > 0) j.own = km }
    for (const e of eventOf(r.form, d, dayOf(r.date))) j.events.push({ ...e, order })
    by.set(key, j)
  }
  const joints: FieldJoint[] = []
  let unplaced = 0
  for (const j of by.values()) {
    if (!j.events.length) continue
    const a = pipes.get(j.before), b = pipes.get(j.after)
    // between two pipes the joint is at the start of the one further along, whichever way the row names them
    const km = j.own ?? (a && b ? Math.max(a.km, b.km) : b ? b.km : a ? a.km + a.len : null)
    if (km == null) { unplaced++; continue }
    const back = a && b ? Math.min(a.km, b.km) : a?.km ?? null, from = back != null && back < km && km - back < .03 ? back : km - (a?.len ?? .012)
    joints.push({ sec: j.sec, no: j.no, from: from - startKm, km: km - startKm, events: j.events.sort((x, y) => x.day - y.day || x.order - y.order).map(({ day, field, value }) => ({ day, field, value })) })
  }
  joints.sort((x, y) => x.km - y.km)
  // the kilometres of the minutes are rounded: a metre or two between two pipes is not a gap in the line
  joints.forEach((j, i) => { const p = joints[i - 1]; if (p && j.from > p.km && j.from - p.km < .003) j.from = p.km })
  return { joints, unplaced }
}

/** the welded stretches, for the picture of the line */
export const weldedSpans = (joints: FieldJoint[]): Span[] => joints.flatMap((j) => { const e = j.events.find((x) => x.field === 'weldingStatus'); return e ? [{ from: j.from, to: j.km, day: e.day }] : [] })
