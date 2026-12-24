import { BadgeCheck } from 'lucide-react'
import { jalaliText } from '../../execution/lib/periods'
import { useStamps } from './stampStore'

/** beside the name of a document whose approved revision the operator has accepted without comments */
export function OperatorMark({ docId }: { docId: string }) {
  const o = useStamps((s) => s.ok.get(docId)); if (!o) return null
  const t = `تأیید بهره‌بردار: ${o.who || 'بهره‌بردار'}، ${jalaliText(o.on)} (${o.code})`
  return <span className="st-op" title={t}><BadgeCheck size={11} aria-hidden /> بهره‌بردار</span>
}
