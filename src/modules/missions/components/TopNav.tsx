import { useLayoutEffect, useRef, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { View } from '../nav'

type Item = { key: View['kind']; label: string; icon: LucideIcon; view: View }
type Box = { x: number; w: number }

/** Section bar with two sliding pills: a solid one under the current section and a soft one that follows the mouse. */
export function TopNav({ items, current, onGo }: { items: Item[]; current: string; onGo: (v: View) => void }) {
  const wrap = useRef<HTMLElement>(null)
  const refs = useRef(new Map<string, HTMLButtonElement>())
  const [active, setActive] = useState<Box | null>(null)
  const [hover, setHover] = useState<Box | null>(null)

  const boxOf = (key: string): Box | null => {
    const el = refs.current.get(key)
    return el ? { x: el.offsetLeft, w: el.offsetWidth } : null
  }

  useLayoutEffect(() => {
    const place = () => setActive(boxOf(current))
    place()
    const ro = new ResizeObserver(place)
    if (wrap.current) ro.observe(wrap.current)
    return () => ro.disconnect()
  }, [current, items.length])

  return (
    <nav ref={wrap} className="ms-topnav" aria-label="بخش‌ها" onMouseLeave={() => setHover(null)}>
      <span aria-hidden className="ms-topnav-hover" style={hover ? { transform: `translateX(${hover.x}px)`, width: hover.w, opacity: 1 } : { transform: `translateX(${active?.x ?? 0}px)`, width: active?.w ?? 0, opacity: 0 }} />
      <span aria-hidden className="ms-topnav-active" style={active ? { transform: `translateX(${active.x}px)`, width: active.w, opacity: 1 } : { opacity: 0 }} />
      {items.map((n) => {
        const on = current === n.key
        return (
          <button
            key={n.key}
            ref={(el) => { if (el) refs.current.set(n.key, el); else refs.current.delete(n.key) }}
            type="button"
            onClick={() => onGo(n.view)}
            onMouseEnter={() => setHover(boxOf(n.key))}
            onFocus={() => setHover(boxOf(n.key))}
            onBlur={() => setHover(null)}
            className={`ms-topnav-btn${on ? ' is-on' : ''}`}
            aria-current={on ? 'page' : undefined}
          >
            <n.icon size={14} aria-hidden /> {n.label}
          </button>
        )
      })}
    </nav>
  )
}
