import { ArrowRight, X } from 'lucide-react'
import { goBack, useReturnStore } from '../../store/useReturnStore'
import './returnBar.css'

/** above a module that was opened from another one's list: the way back */
export function ReturnBar() {
  const b = useReturnStore((s) => s.back)
  if (!b) return null
  return <div className="ret-bar no-print" dir="rtl">
    <button type="button" className="ret-go" onClick={goBack}><ArrowRight size={16} aria-hidden /> {b.label}</button>
    <button type="button" className="ret-x" aria-label="بستن نوار بازگشت" onClick={() => useReturnStore.getState().set(null)}><X size={15} aria-hidden /></button>
  </div>
}
