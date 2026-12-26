import type { Joint, JointStatusField } from '../types'
import { deriveFinalStatus } from '../lib/progressEngine'
import { isoOfDay, type Field, type Span } from './lineModel'

/**
 * The joints as every figure of the twin counts them: its own records, plus what the sent minutes of the execution module say
 * of the same stretch (lowering, backfill, bund). A lowered pipe has been welded, accepted by radiography and coated before
 * it went down (the execution module clears no section otherwise), so those are counted with it, on the day of the lowering;
 * a weld the twin records as rejected stays rejected. The stored joints are never changed: entry and editing work on them.
 */
export function countJoints(joints: Joint[], field: Field | null, today: number): Joint[] {
  const stock = joints[0]?.chainageMeters ?? 0
  if (!field || !stock) return joints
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
