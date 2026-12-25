import { useEffect, useMemo, useRef, useState } from 'react'
import { Chip, fmtD } from '../../finance/components/fn'
import { stampOf, type FolderSum } from '../lib/model'
import { todayTehran } from '../../../lib/today'

const fa = (n: number) => n.toLocaleString('fa-IR')
/** as long as the movement in correspondence.css (.cor-fold.is-open) */
const OPEN_MS = 340
/**
 * The first page: one folder for each project. The folder says its state by itself — coloured with papers standing out of it when
 * something in it has not been read, plain when everything has.
 */
export function Folders({ list, nameOf, onOpen }: { list: FolderSum[]; nameOf: (id: string) => string; onOpen: (id: string) => void }) {
  // the folder opens before its letters come: the front leans out, the papers rise, then the page changes
  const [opening, setOpening] = useState<string | null>(null), timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  const enter = (id: string) => {
    if (opening) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { onOpen(id); return }
    setOpening(id); timer.current = window.setTimeout(() => onOpen(id), OPEN_MS)
  }
  const full = useMemo(() => list.filter((f) => f.total > 0), [list]), empty = list.filter((f) => !f.total)
  return (
    <>
      <ul className={`cor-folds${opening ? ' is-opening' : ''}`}>{full.map((f) => (
        <li key={f.id}><button type="button" className={`cor-fold${f.unread ? ' is-new' : ''}${opening === f.id ? ' is-open' : ''}`} onClick={() => enter(f.id)}>
          <span className="cor-fold-back" aria-hidden /><span className="cor-fold-sheet is-2" aria-hidden /><span className="cor-fold-sheet" aria-hidden />
          <span className="cor-fold-front">
            <b title={nameOf(f.id)}>{nameOf(f.id) || 'پروژه'}</b>
            <small>{fa(f.total)} نامه{f.last && ` · آخرین ${fmtD(todayTehran(new Date(stampOf(f.last))))}`}</small>
            <span className="cor-fold-foot">{f.unread > 0 ? <em>{fa(f.unread)} خوانده‌نشده</em> : <i>همه خوانده شده</i>}{f.mine > 0 && <Chip tone="warn">{fa(f.mine)} منتظر شما</Chip>}</span>
          </span>
        </button></li>))}</ul>
      {empty.length > 0 && <details className="cor-empties" open={!full.length}><summary>پروژه‌های بدون نامه ({fa(empty.length)})</summary>
        <div>{empty.map((f) => <button key={f.id} type="button" onClick={() => onOpen(f.id)}>{nameOf(f.id)}</button>)}</div></details>}
    </>
  )
}
