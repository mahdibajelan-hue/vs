import { Check } from 'lucide-react'
import type { MtoStep } from '../../lib/control/mtoSteps'

/** The road of MTO control on top of its pages: what is done, what is next; a step opens the page it is done on. */
export function MtoStepBar({ steps, onGo }: { steps: MtoStep[]; onGo: (sub: MtoStep['sub']) => void }) {
  return (
    <ol className="mt-steps no-print" aria-label="مراحل کنترل MTO">
      {steps.map((s, i) => (
        <li key={s.id} className={s.state}>
          <button type="button" onClick={() => onGo(s.sub)} aria-current={s.state === 'current' ? 'step' : undefined}>
            <i aria-hidden>{s.state === 'done' ? <Check size={13} /> : (i + 1).toLocaleString('fa-IR')}</i>
            <span><b>{s.title}</b><small>{s.state === 'current' ? `گام بعدی: ${s.note}` : s.note}</small></span>
          </button>
        </li>
      ))}
    </ol>
  )
}
