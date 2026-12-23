import { ChevronLeft, FileStack, MessagesSquare, ScanEye, Receipt, Send, type LucideIcon } from 'lucide-react'
import { fa } from '../execution/components/common'
import { useEpcStore } from '../execution/store/useEpcStore'
import { useAuthStore } from '../../store/useAuthStore'
import { todayTehran } from '../../lib/today'
import type { EngLens } from '../engineering/lib/roles'
import { rowsOf, trState } from './bdFlow'
import { countOf } from './review/reviewCore'
import { useBdStore } from './useBdStore'
import './basicdesign.css'

/** «کارهای من», above the documents: the list, the transmittals and the statements that wait for the viewer's side */
export function BdInbox({ projectId, lens, onGo }: { projectId: string; lens: EngLens; onGo: (tab: string) => void }) {
  const { lists, transmittals, statements, signs, comments, reviewers, openTransmittal, openReview } = useBdStore()
  const uid = useAuthStore((s) => s.profile?.id)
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
  // the comments: a review asked of me, answers to check, comments to answer
  for (const d of docs) {
    for (const c of d.cycles) { const r = c.result === 'pending' && reviewers.find((x) => x.cycleId === c.id && x.userId === uid && !x.doneAt); if (r) items.push({ key: r.id, icon: ScanEye, title: `بررسی تخصصی ${d.docNo} Rev ${c.rev}`, sub: d.title, bad: !!r.dueOn && r.dueOn < todayTehran(), go: () => openReview({ cycleId: c.id }) }) }
    const ks = comments.filter((c) => c.docId === d.id && !c.parentId), k = countOf(ks, todayTehran()), first = ks.find((c) => c.status === (employer && k.answered ? 'answered' : 'open') || c.status === 'reopened')
    if (employer && k.answered) items.push({ key: `an-${d.id}`, icon: MessagesSquare, title: `بررسی پاسخ مشاور — ${d.docNo}`, sub: `${fa(k.answered)} پاسخ منتظر بستن یا برگشت`, go: () => first && openReview({ cycleId: first.cycleId, commentId: first.id }) })
    if (designer && k.live) items.push({ key: `cm-${d.id}`, icon: MessagesSquare, title: `پاسخ به کامنت‌های ${d.docNo}`, sub: `${fa(k.live)} کامنت منتظر پاسخ${k.late ? `؛ ${fa(k.late)} مورد از مهلت گذشته` : ''}`, bad: k.late > 0, go: () => first && openReview({ cycleId: first.cycleId, commentId: first.id }) })
  }
  const s = statements.find((x) => x.status === 'submitted' || x.status === 'rejected')
  if (s && (s.status === 'submitted' ? signs.some((g) => g.statementId === s.id && g.myTurn) : designer)) items.push({ key: s.id, icon: Receipt, title: s.status === 'submitted' ? `نوبت امضای شما: صورت‌وضعیت شمارهٔ ${fa(s.no)}` : `اصلاح صورت‌وضعیت شمارهٔ ${fa(s.no)}`, sub: s.status === 'submitted' ? `خالص ${fa(Math.round(s.totals.payable))} ریال` : `دلیل برگشت: ${s.rejectReason}`, bad: s.status === 'rejected', go: () => onGo('statements') })
  if (!items.length) return null
  return <div className="im-card bd-inbox">{items.map((i) => <button key={i.key} type="button" onClick={i.go} className={i.bad ? 'is-bad' : undefined}><i.icon size={17} aria-hidden /><span><b>{i.title}</b><small>{i.sub}</small></span><ChevronLeft size={15} aria-hidden /></button>)}</div>
}
