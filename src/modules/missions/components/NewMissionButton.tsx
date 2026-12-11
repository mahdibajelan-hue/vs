import { Plus } from 'lucide-react'
import { useNav } from '../nav'

/** The one «درخواست مأموریت» call to action: warm colour so it stands apart from the indigo controls around it. */
export function NewMissionButton({ className = '' }: { className?: string }) {
  const { go } = useNav()
  return (
    <button type="button" className={`ms-btn-cta ${className}`} onClick={() => go({ kind: 'form' })}>
      <span className="ms-btn-cta-ic"><Plus size={15} strokeWidth={2.6} aria-hidden /></span>
      درخواست مأموریت
    </button>
  )
}
