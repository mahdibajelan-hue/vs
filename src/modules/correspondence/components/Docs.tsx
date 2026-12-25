import { useContext, useEffect, useRef, useState } from 'react'
import { ArrowUpLeft, FileText } from 'lucide-react'
import { JALALI_MONTHS, isoToJalali } from '../../../lib/jalali'
import { Chip, faDigits, fmtD } from '../../finance/components/fn'
import { DOC_KINDS, docState, monthsOf, type DocDay, type ProjectDoc, type Shelf } from '../lib/shelves'
import { BackCtx, docsOfMonth, openDoc } from '../lib/projectDocs'

const fa = (n: number) => n.toLocaleString('fa-IR'), STEP = 40
const month = (day: string) => { const j = isoToJalali(day); return j ? { key: `${j.jy}-${String(j.jm).padStart(2, '0')}`, name: `${JALALI_MONTHS[j.jm - 1]} ${faDigits(String(j.jy))}` } : { key: '', name: 'بدون تاریخ' } }

/** the documents as rows; a row opens the original in its own module */
export function DocRows({ list, projectId, named }: { list: ProjectDoc[]; projectId: string; /** says what each one is: a list of several kinds */ named?: boolean }) {
  const { keep, last } = useContext(BackCtx)
  const [shown, setShown] = useState(() => Math.max(STEP, list.findIndex((d) => d.id === last?.id) + 1))
  return <>
    <ul className="cor-list im-card">{list.slice(0, shown).map((d) => { const kind = DOC_KINDS[d.kind]?.label ?? '', state = docState(d); return (
      <li key={d.kind + d.id} data-rec={d.id}><button type="button" className="cor-item is-doc" onClick={() => openDoc(d, projectId, keep(d))} title={`باز کردن ${kind} در ماژول خودش`}>
        <span className="cor-dir is-doc" aria-hidden><FileText size={15} /></span>
        <span className="cor-main"><b>{d.title || kind}</b><small>{named && d.title ? kind : ''}</small></span>
        <span className="cor-chips">{state && <Chip>{state}</Chip>}<ArrowUpLeft size={14} className="cor-go" aria-hidden /></span>
        <span className="cor-no"><b><bdi>{/[a-z]/i.test(d.no) ? d.no : faDigits(d.no) || '—'}</bdi></b><small>{fmtD(d.on)}</small></span>
      </button></li>) })}</ul>
    {list.length > shown && <button className="im-btn im-btn-sm" style={{ marginTop: 8 }} onClick={() => setShown((n) => n + STEP)}>نمایش بیشتر ({fa(list.length - shown)} سند دیگر)</button>}
  </>
}
/** one month of a kind that comes by the hundred; its rows are read when it is opened for the first time */
function Month({ projectId, kind, m }: { projectId: string; kind: string; m: { name: string; n: number; from: string; to: string } }) {
  const [rows, setRows] = useState<ProjectDoc[] | null | 'failed'>(null)
  const { last } = useContext(BackCtx), asked = useRef(false)
  // back from a document of this month: it is open again
  const [open] = useState(() => last?.kind === kind && !!last.on && last.on >= m.from && last.on <= m.to)
  const load = () => { asked.current = true; setRows(null); void docsOfMonth(projectId, kind, m.from, m.to).then((x) => setRows(x ?? 'failed')) }
  useEffect(() => { if (open && !asked.current) load() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return <details className="cor-month" open={open || undefined} onToggle={(e) => { if (e.currentTarget.open && !asked.current) load() }}><summary><b>{m.name}</b><small>{fa(m.n)} سند</small></summary>
    {rows === null ? <div className="im-skeleton" style={{ height: 72, borderRadius: 12 }} /> : rows === 'failed' ? <p className="im-helper">فهرست این ماه خوانده نشد. <button type="button" className="im-btn im-btn-sm" onClick={load}>تلاش دوباره</button></p> : <DocRows list={rows} projectId={projectId} />}</details>
}
/** what the modules have issued into one subfolder, kind by kind */
export function ShelfDocs({ shelf, projectId, docs, days }: { shelf: Shelf; projectId: string; docs: ProjectDoc[]; days: DocDay[] }) {
  return <div className="cor-pile">{Object.entries(DOC_KINDS).filter(([, k]) => k.shelf === shelf).map(([kind, k]) => {
    const list = docs.filter((d) => d.kind === kind).sort((a, b) => (b.on ?? '').localeCompare(a.on ?? '')), months = k.many ? monthsOf(days, kind, month) : []
    const n = k.many ? months.reduce((s, m) => s + m.n, 0) : list.length
    return n > 0 && <section key={kind}><h3 className="cor-day"><span>{k.label} <small>{fa(n)}</small></span></h3>{k.many ? months.map((m) => <Month key={m.key} projectId={projectId} kind={kind} m={m} />) : <DocRows list={list} projectId={projectId} />}</section>
  })}</div>
}
