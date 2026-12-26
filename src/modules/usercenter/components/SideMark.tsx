import type { CSSProperties } from 'react'
import { SIDE, type Side } from '../lib/people'

/** a short side mark: colour strip + name; the colour is never the only cue */
export function SideMark({ side, compact = false }: { side: Side | null; compact?: boolean }) {
  if (!side) return <span className="uc-side is-none">جایگاه نامعلوم</span>
  return <span className="uc-side" style={{ '--side': SIDE[side].color } as CSSProperties} title={`${SIDE[side].label}: ${SIDE[side].duty}`}>{SIDE[side].label}{!compact && <small> · {SIDE[side].duty}</small>}</span>
}
