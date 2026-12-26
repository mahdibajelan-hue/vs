import type { Joint, JointStatusField } from '../types'
import { deriveFinalStatus } from '../lib/progressEngine'
import type { FieldJoint } from './fieldJoints'
import { isoOfDay, type Field, type Span } from './lineModel'

/** a failure belongs to one joint only; the neighbour drawn with it is still waiting */
const calm = (v: string) => (v === 'repair_required' || v === 'failed' ? 'pending' : v)
const START: Record<JointStatusField, string> = { weldingStatus: 'not_started', ndtStatus: 'pending', coatingStatus: 'pending', loweringStatus: 'pending', backfillStatus: 'pending' }

/** the joints with what the execution module recorded on each weld; where it has a word on a stage, an older record of the twin gives way */
function withWelds(joints: Joint[], field: Field, stock: number, today: number): Joint[] {
  const own = new Map<number, FieldJoint>(), near = new Map<number, FieldJoint>(), last = joints[joints.length - 1].chainageMeters
  const bad = (f: FieldJoint) => { const n = f.events.findLast((e) => e.field === 'ndtStatus' && e.day <= today); return !!n && calm(n.value) !== n.value }
  for (const f of field.joints ?? []) {
    const m = f.km * 1000
    if (m <= 0 || m > last + stock || !f.events.some((e) => e.day <= today)) continue
    // pipes are not all of one length: a weld may cover two of the twin's joints, or fall between two
    for (let i = Math.max(0, Math.ceil((f.from * 1000) / stock + 1e-6) - 1); i < joints.length && joints[i].chainageMeters <= m + 1e-6; i++) near.set(i, f)
    const i = Math.max(0, Math.min(joints.length - 1, Math.round(m / stock) - 1)), had = own.get(i)
    if (!had || (bad(f) && !bad(had))) own.set(i, f)
  }
  const out = joints.slice()
  for (const i of new Set([...near.keys(), ...own.keys()])) {
    const f = own.get(i) ?? near.get(i)!, mine = own.has(i), events = f.events.filter((e) => e.day <= today), touched = new Set<string>(events.map((e) => e.field)), j = joints[i], state = { ...START }
    const n: Joint = { ...j, site: `سکشن ${f.sec || '—'}، ${f.no}`, history: j.history.filter((h) => !touched.has(h.field)) }
    events.forEach((e, k) => { const to = mine ? e.value : calm(e.value); n.history.push({ id: `${j.id}-x-${k}`, at: `${isoOfDay(e.day)}T12:00:00.000Z`, field: e.field, fromValue: state[e.field], toValue: to }); state[e.field] = to })
    for (const t of touched as Set<JointStatusField>) Object.assign(n, { [t]: state[t] })
    n.history.sort((a, b) => a.at.localeCompare(b.at))
    n.finalStatus = deriveFinalStatus(n)
    out[i] = n
  }
  return out
}

/**
 * The joints as every figure of the twin counts them, read from the sent minutes of the execution module: welding,
 * radiography and coating by joint, lowering, backfill and bund by stretch. A lowered pipe has been welded, accepted by
 * radiography and coated before it went down (that module clears no section otherwise), so where no minute of those works is
 * found they are counted with it, on the day of the lowering; a weld recorded as sent back stays so. What was recorded in the
 * twin itself, before it read these, is kept where the execution module says nothing. The stored joints are never changed.
 */
export function countJoints(joints: Joint[], field: Field | null, today: number): Joint[] {
  const stock = joints[0]?.chainageMeters ?? 0
  if (!field || !stock) return joints
  if (field.joints?.length) joints = withWelds(joints, field, stock, today)
  const reach = (spans: Span[]) => {
    const at = new Map<number, number>()
    for (const s of spans) if (s.day <= today) for (let i = Math.max(0, Math.ceil((s.from * 1000) / stock - 1e-6) - 1); i < joints.length && joints[i].chainageMeters <= s.to * 1000 + 1e-6; i++) at.set(i, Math.min(at.get(i) ?? Infinity, s.day))
    return at
  }
  const lowered = reach(field.lowered ?? []), filled = reach([...(field.filled ?? []), ...(field.bund ?? [])])
  if (!lowered.size && !filled.size) return joints
  return joints.map((j, i) => {
    const f = filled.get(i), l = Math.min(lowered.get(i) ?? Infinity, f ?? Infinity)
    if (l === Infinity) return j
    const n: Joint = { ...j, history: [...j.history] }
    const add = <K extends JointStatusField>(key: K, open: Joint[K], done: Joint[K], day: number) => { if (n[key] !== open) return; n[key] = done as Joint[K]; n.history.push({ id: `${j.id}-m-${key}`, at: `${isoOfDay(day)}T12:00:00.000Z`, field: key, fromValue: open, toValue: done }) }
    add('weldingStatus', 'not_started', 'welded', l); add('ndtStatus', 'pending', 'passed', l); add('coatingStatus', 'pending', 'completed', l); add('loweringStatus', 'pending', 'completed', l)
    if (f != null) add('backfillStatus', 'pending', 'completed', f)
    if (n.history.length === j.history.length) return j
    n.history.sort((a, b) => a.at.localeCompare(b.at))
    n.finalStatus = deriveFinalStatus(n)
    return n
  })
}
