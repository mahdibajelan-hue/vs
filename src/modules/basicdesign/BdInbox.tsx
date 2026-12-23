import { ChevronLeft, FileStack, Receipt, Send, type LucideIcon } from 'lucide-react'
import { fa } from '../execution/components/common'
import { useEpcStore } from '../execution/store/useEpcStore'
import type { EngLens } from '../engineering/lib/roles'
import { rowsOf, trState } from './bdFlow'
import { useBdStore } from './useBdStore'
import './basicdesign.css'

/** «کارهای من», above the documents: the list, the transmittals and the statements that wait for the viewer's side */
export function BdInbox({ projectId, lens, onGo }: { projectId: string; lens: EngLens; onGo: (tab: string) => void }) {
  const { lists, transmittals, statements, openTransmittal } = useBdStore()
  const docs = useEpcStore((s) => s.basicDocs).filter((d) => d.projectId === projectId)
  const employer = lens === 'consultant' || lens === 'manager', designer = lens === 'contractor' || lens === 'manager'
  const items: { key: string; icon: LucideIcon; title: string; sub: string; bad?: boolean; go: () => void }[] = []
  const l = lists[0], st = l?.status ?? 'draft'
  if (employer && st === 'submitted') items.push({ key: 'list', icon: FileStack, title: `تأیید فهرست مدارک Rev ${l.rev}`, sub: `${fa(l.items.length)} مدرک با وزن`, go: () => onGo('register') })
  if (designer && (st === 'returned' || (st === 'draft' && docs.length > 0))) items.push({ key: 'list-d', icon: FileStack, title: st === 'returned' ? 'اصلاح فهرست مدارک' : 'ارسال فهرست مدارک برای تأیید', sub: st === 'returned' ? `دلیل برگشت: ${l.reason}` : 'فهرست هنوز برای کارفرما ارسال نشده است', bad: st === 'returned', go: () => onGo('register') })
  for (const t of transmittals) {
    const rows = rowsOf(t.id, docs), s = trState(t, rows)
    const go = () => { openTransmittal(t.id); onGo('transmittals') }
    if (employer && s === 'waiting') items.push({ key: t.id, icon: Send, title: `تأیید دریافت ${t.code}`, sub: `${fa(rows.length)} مدرک${t.subject ? ` · ${t.subject}` : ''}`, go })
    if (employer && s === 'review') { const open = rows.filter((r) => r.cycle.result === 'pending'); items.push({ key: t.id, icon: Send, title: `تعیین وضعیت مدارک ${t.code}`, sub: `${fa(open.length)} مدرک باز${open.some((r) => r.cycle.proposedResult) ? ` · ${fa(open.filter((r) => r.cycle.proposedResult).length)} وضعیت واردشده منتظر تأیید` : ''}`, go }) }
  }
  const s = statements.find((x) => x.status === 'submitted' || x.status === 'rejected')
  if (s && (s.status === 'submitted' ? employer : designer)) items.push({ key: s.id, icon: Receipt, title: s.status === 'submitted' ? `تأیید صورت‌وضعیت شمارهٔ ${fa(s.no)}` : `اصلاح صورت‌وضعیت شمارهٔ ${fa(s.no)}`, sub: s.status === 'submitted' ? `خالص ${fa(Math.round(s.totals.payable))} ریال` : `دلیل برگشت: ${s.rejectReason}`, bad: s.status === 'rejected', go: () => onGo('statements') })
  if (!items.length) return null
  return <div className="im-card bd-inbox">{items.map((i) => <button key={i.key} type="button" onClick={i.go} className={i.bad ? 'is-bad' : undefined}><i.icon size={17} aria-hidden /><span><b>{i.title}</b><small>{i.sub}</small></span><ChevronLeft size={15} aria-hidden /></button>)}</div>
}
