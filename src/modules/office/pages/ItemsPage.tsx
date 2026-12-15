import { useMemo, useState } from 'react'
import { ClipboardList, FileSpreadsheet, Plus, Printer, SearchX } from 'lucide-react'
import { useOfficeStore } from '../store/useOfficeStore'
import { ITEM_CATEGORY, ITEM_STATUS, PRIORITY, dateFa, daysFromToday, numFa } from '../lib/labels'
import { exportExcel, printTable } from '../lib/officeExport'
import { Chip, EmptyArt } from '../components/ui'

const OPEN = new Set(['open', 'in_progress', 'waiting'])
const RANK = { critical: 0, high: 1, normal: 2, low: 3 } as const

/** «امور مهم و اقدامات قابل پیگیری»: overdue first, then by deadline and priority */
export function ItemsPage({ onOpen, onNew }: { onOpen: (id: string) => void; onNew: () => void }) {
  const st = useOfficeStore()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('open')
  const [priority, setPriority] = useState('')
  const rows = useMemo(() => {
    const s = q.trim()
    return st.items.filter((i) => (status === 'all' ? true : status === 'open' ? OPEN.has(i.status) : status === 'late' ? OPEN.has(i.status) && !!i.due_date && daysFromToday(i.due_date) < 0 : i.status === status)
      && (!priority || i.priority === priority)
      && (!s || [i.code, i.title, i.details, i.owner_name, i.result].some((x) => x?.includes(s))))
      .sort((a, b) => (OPEN.has(a.status) ? 0 : 1) - (OPEN.has(b.status) ? 0 : 1) || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || RANK[a.priority] - RANK[b.priority])
  }, [st.items, q, status, priority])
  const late = st.items.filter((i) => OPEN.has(i.status) && i.due_date && daysFromToday(i.due_date) < 0).length

  return (
    <section className="ofc-stack">
      <div className="ofc-toolbar">
        <div className="ofc-row is-wrap">
          <input className="ofc-input ofc-search" type="search" placeholder="جستجو: عنوان، مسئول، نتیجه…" aria-label="جستجو" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="ofc-input" aria-label="وضعیت" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="open">باز</option><option value="late">مهلت گذشته ({numFa(late)})</option><option value="all">همه</option>
            {Object.entries(ITEM_STATUS).map(([k, v]) => <option key={k} value={k}>{v.fa}</option>)}
          </select>
          <select className="ofc-input" aria-label="اولویت" value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="">همهٔ اولویت‌ها</option>{Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.fa}</option>)}
          </select>
        </div>
        <div className="ofc-row is-wrap ofc-toolbar-end">
          <button type="button" className="ofc-btn" onClick={() => void exportExcel('items', rows)}><FileSpreadsheet size={15} /> اکسل</button>
          <button type="button" className="ofc-btn" onClick={() => printTable('items', rows)}><Printer size={15} /> چاپ</button>
          <button type="button" className="ofc-btn is-primary" onClick={onNew}><Plus size={15} /> مورد تازه</button>
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="ofc-empty"><EmptyArt icon={st.items.length ? SearchX : ClipboardList} /><b>{st.items.length ? 'موردی با این فیلتر نیست' : 'هنوز موردی برای پیگیری ثبت نشده'}</b><p>نامه‌ها، تصمیم‌ها و تعهدهایی که مجری طرح باید پیگیری کند را با مهلت و مسئول ثبت کنید.</p>
          <button type="button" className="ofc-btn is-primary" onClick={onNew}><Plus size={15} /> ثبت نخستین مورد</button></div>
      ) : (
        <div className="ofc-table-wrap">
          <table className="ofc-table">
            <thead><tr><th>کد</th><th>عنوان</th><th>مهلت</th><th className="ofc-hide-sm">مسئول</th><th>اولویت</th><th>وضعیت</th></tr></thead>
            <tbody>{rows.map((i) => {
              const d = i.due_date ? daysFromToday(i.due_date) : null, open = OPEN.has(i.status)
              return (
                <tr key={i.id} tabIndex={0} onClick={() => onOpen(i.id)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(i.id) }}>
                  <td className="ofc-num">{i.code}</td>
                  <td><b>{i.title}</b><small>{ITEM_CATEGORY[i.category]}{i.result && !open ? ` · ${i.result}` : ''}</small></td>
                  <td className="ofc-num">{i.due_date ? dateFa(i.due_date) : '-'}{open && d !== null && <small className={d < 0 ? 'ofc-bad-t' : d <= 2 ? 'ofc-warn-t' : ''}>{d < 0 ? `${numFa(-d)} روز گذشته` : d === 0 ? 'امروز' : `${numFa(d)} روز مانده`}</small>}</td>
                  <td className="ofc-hide-sm">{i.owner_name || '-'}</td>
                  <td><Chip label={PRIORITY[i.priority].fa} c={PRIORITY[i.priority].c} /></td>
                  <td><Chip label={ITEM_STATUS[i.status].fa} c={ITEM_STATUS[i.status].c} /></td>
                </tr>
              )
            })}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}
