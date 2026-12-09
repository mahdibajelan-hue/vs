import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'

/**
 * A document sheet that grows out of the step icon that opened it: transform-origin is the icon's centre, the panel
 * scales up from 0.9 with an ease-out curve in 240 ms and leaves faster (160 ms) — interruptible CSS transitions on
 * transform and opacity only; with reduced motion it only fades. Escape and the backdrop close it.
 */
export function DocSheet({ origin, title, sub, tools, bar, onClose, children }: {
  origin: HTMLElement | null; title: string; sub?: string; tools?: ReactNode; bar?: ReactNode; onClose: () => void; children: ReactNode
}) {
  const panel = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'closed' | 'open' | 'closing'>('closed')
  const closing = useRef(false)

  useLayoutEffect(() => {
    const p = panel.current
    if (p && origin) {
      const o = origin.getBoundingClientRect(), r = p.getBoundingClientRect()
      p.style.transformOrigin = `${o.left + o.width / 2 - r.left}px ${o.top + o.height / 2 - r.top}px`
    }
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setState('open')))
    return () => cancelAnimationFrame(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const close = () => {
    if (closing.current) return
    closing.current = true
    setState('closing')
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    window.setTimeout(() => { onClose(); origin?.focus?.() }, reduce ? 120 : 170)
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', k)
    panel.current?.focus()
    return () => window.removeEventListener('keydown', k)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="ms-sheet ms-no-print" data-state={state === 'closing' ? 'closing' : state} role="dialog" aria-modal="true" aria-label={title}>
      <div className="ms-sheet-back" onClick={close} />
      <div ref={panel} className="ms-sheet-panel" tabIndex={-1} style={state === 'closing' ? { opacity: 0, transform: 'scale(0.94)' } : undefined}>
        <div className="ms-sheet-head">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-black">{title}</p>
            {sub && <p className="ms-muted truncate text-[11.5px]">{sub}</p>}
          </div>
          {tools}
          <button className="ms-btn ms-btn-ghost ms-btn-icon" onClick={close} aria-label="بستن"><X size={17} aria-hidden /></button>
        </div>
        <div className="ms-sheet-body">{children}</div>
        {bar && <div className="ms-sheet-bar">{bar}</div>}
      </div>
    </div>
  )
}
