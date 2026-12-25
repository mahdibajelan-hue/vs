import { useEffect, useRef, useState } from 'react'
import { Chip } from '../../finance/components/fn'

const fa = (n: number) => n.toLocaleString('fa-IR')
/** as long as the movement in correspondence.css (.cor-fold.is-open) */
const OPEN_MS = 340
export interface FolderItem { id: string; name: string; meta: string; unread: number; mine: number; /** its colour */ tint: string }
/**
 * Folders side by side. Each has its own colour. A folder says its state by itself — stronger in colour, with papers standing out of it, when something in it
 * has not been read. It opens before its content comes: the front leans out, the papers rise, then the page changes.
 */
export function FolderGrid({ list, small, onOpen }: { list: FolderItem[]; small?: boolean; onOpen: (id: string) => void }) {
  const [opening, setOpening] = useState<string | null>(null), timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  const enter = (id: string) => {
    if (opening) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { onOpen(id); return }
    setOpening(id); timer.current = window.setTimeout(() => { setOpening(null); onOpen(id) }, OPEN_MS)
  }
  return (
    <ul className={`cor-folds${small ? ' is-small' : ''}${opening ? ' is-opening' : ''}`}>{list.map((f) => (
      <li key={f.id}><button type="button" className={`cor-fold${f.unread ? ' is-new' : ''}${opening === f.id ? ' is-open' : ''}`} style={{ ['--c' as string]: f.tint }} onClick={() => enter(f.id)}>
        <span className="cor-fold-back" aria-hidden /><span className="cor-fold-sheet is-2" aria-hidden /><span className="cor-fold-sheet" aria-hidden />
        <span className="cor-fold-front">
          <b title={f.name}>{f.name}</b><small>{f.meta}</small>
          {(!small || f.unread > 0 || f.mine > 0) && <span className="cor-fold-foot">{f.unread > 0 ? <em title={`${fa(f.unread)} خوانده‌نشده`}>{fa(f.unread)} {small ? 'تازه' : 'خوانده‌نشده'}</em> : !small && <i>همه خوانده شده</i>}{f.mine > 0 && <Chip tone="warn">{fa(f.mine)} {small ? 'منتظر' : 'منتظر شما'}</Chip>}</span>}
        </span>
      </button></li>))}</ul>
  )
}
