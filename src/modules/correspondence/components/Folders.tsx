import { fmtD } from '../../finance/components/fn'
import { TINTS } from '../lib/shelves'
import { GENERAL, stampOf, type FolderSum } from '../lib/model'
import { todayTehran } from '../../../lib/today'
import { FolderGrid } from './FolderGrid'

const fa = (n: number) => n.toLocaleString('fa-IR')
/** The first page: one folder for each project, and by name only those that have no letter yet. */
export function Folders({ list, nameOf, onOpen }: { list: FolderSum[]; nameOf: (id: string) => string; onOpen: (id: string) => void }) {
  // by the order of their ids, so a project keeps its colour when the folders change places
  const ids = list.map((f) => f.id).filter((id) => id !== GENERAL).sort(), tint = (id: string) => (id === GENERAL ? '#64748b' : TINTS[ids.indexOf(id) % TINTS.length])
  const full = list.filter((f) => f.total > 0), empty = list.filter((f) => !f.total)
  return (
    <>
      <FolderGrid onOpen={onOpen} list={full.map((f) => ({ id: f.id, name: nameOf(f.id) || 'پروژه', meta: `${fa(f.total)} نامه${f.last ? ` · آخرین ${fmtD(todayTehran(new Date(stampOf(f.last))))}` : ''}`, unread: f.unread, mine: f.mine, tint: tint(f.id) }))} />
      {empty.length > 0 && <details className="cor-empties" open={!full.length}><summary>پروژه‌های بدون نامه ({fa(empty.length)})</summary>
        <div>{empty.map((f) => <button key={f.id} type="button" onClick={() => onOpen(f.id)}>{nameOf(f.id)}</button>)}</div></details>}
    </>
  )
}
