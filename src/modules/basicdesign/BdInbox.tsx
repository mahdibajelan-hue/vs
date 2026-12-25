import { useEffect } from 'react'
import { ChevronLeft, FileStack, GitMerge, ListChecks, MessageCircleQuestion, Lock, MessagesSquare, ScanEye, Receipt, Send, ShieldAlert, Stamp, type LucideIcon } from 'lucide-react'
import { fa } from '../execution/components/common'
import type { Block } from '../execution/lib/engine/packages'
import { jalaliText } from '../execution/lib/periods'
import { useEpcStore } from '../execution/store/useEpcStore'
import { useAuthStore } from '../../store/useAuthStore'
import type { EngLens } from '../engineering/lib/roles'
import { rowsOf, trState, type BdComment } from './bdFlow'
import { designerHas, ownerOf, stageOf } from './routeCore'
import { countOf } from './review/reviewCore'
import { useBdStore } from './useBdStore'
import { stages } from './freeze/freezeCore'
import { useFreezeStore } from './freeze/useFreezeStore'
import './basicdesign.css'
import { W, curStream, streamDocs } from './words'
import { useOpinions } from './opinions/useOpinions'
import { afdTurn, needsAfd } from '../execution/epcTypes'
import { afdBehind } from './validityCore'
import { useStamps } from './stamp/stampStore'

interface Item { key: string; icon: LucideIcon; title: string; sub: string; bad?: boolean; go?: () => void; /** one step for several documents: each opens its own */ docs?: { id: string; no: string; n: number; bad: boolean; go: () => void }[] }
/** «کارهای من», above the documents: what waits for the viewer's side besides the documents themselves, a line each */
export function BdInbox({ projectId, lens, today, onGo, holding = 0, blocks }: { projectId: string; lens: EngLens; today: string; onGo: (tab: string) => void; /** detailed design: documents that hold a site activity back */ holding?: number; /** the work each of them stops first */ blocks?: Map<string, Block> }) {
  const { lists, transmittals, statements, signs, comments, reviewers, openTransmittal, openReview, routing, setBasket, basket, validity } = useBdStore()
  const uid = useAuthStore((s) => s.profile?.id)
  const docs = useEpcStore(streamDocs).filter((d) => d.projectId === projectId)
  const employer = lens === 'consultant' || lens === 'manager', designer = lens === 'contractor' || lens === 'manager'
  const freeze = useFreezeStore((x) => (x.projectId === projectId && x.stream === curStream() ? x.data : null))
  useEffect(() => { void useFreezeStore.getState().load(projectId) }, [projectId])
  const opinions = useOpinions()
  const items: Item[] = []
  const l = lists[0], st = l?.status ?? 'draft'
  if (employer && st === 'submitted') items.push({ key: 'list', icon: FileStack, title: `تأیید فهرست مدارک Rev ${l.rev}`, sub: `${fa(l.items.length)} مدرک با وزن`, go: () => onGo('register') })
  if (designer && (st === 'returned' || (st === 'draft' && docs.length > 0))) items.push({ key: 'list-d', icon: FileStack, title: st === 'returned' ? 'اصلاح فهرست مدارک' : 'ارسال فهرست مدارک برای تأیید', sub: st === 'returned' ? `دلیل برگشت: ${l.reason}` : W('فهرست هنوز برای کارفرما ارسال نشده است'), bad: st === 'returned', go: () => onGo('register') })
  for (const t of transmittals) {
    const rows = rowsOf(t.id, docs), s = trState(t, rows)
    const go = () => { openTransmittal(t.id); onGo('transmittals') }
    if (employer && routing.mayReceive && s === 'waiting') items.push({ key: t.id, icon: Send, title: `تأیید دریافت ${t.code}`, sub: `${fa(rows.length)} مدرک${t.subject ? ` · ${t.subject}` : ''}`, go })
    if (employer && s === 'review') { const open = rows.filter((r) => r.cycle.result === 'pending'); items.push({ key: t.id, icon: Send, title: `تعیین وضعیت مدارک ${t.code}`, sub: `${fa(open.length)} مدرک باز${open.some((r) => r.cycle.proposedResult) ? ` · ${fa(open.filter((r) => r.cycle.proposedResult).length)} وضعیت واردشده منتظر تأیید` : ''}`, go }) }
  }
  // the comments: a review asked of me, answers to check, comments to answer
  const of = new Map<string, BdComment[]>()
  for (const c of comments) if (!c.parentId) { const g = of.get(c.docId); if (g) g.push(c); else of.set(c.docId, [c]) }
  const ask: Item['docs'] = [], merge: Item['docs'] = [], ripe: Item['docs'] = [], check: Item['docs'] = [], reply: Item['docs'] = []
  for (const d of docs) {
    for (const c of d.cycles) if (c.result === 'pending') { const team = reviewers.filter((x) => x.cycleId === c.id); if (!team.length) continue; const st = stageOf({ result: c.result, received: !!c.receivedOn, team, today }), x = { id: c.id, no: `${d.docNo} Rev ${c.rev}`, n: 0, bad: false, go: () => openReview({ cycleId: c.id }) }; if (st === 'merge' && team.some((m) => m.lead && m.userId === uid)) merge.push(x); if (st === 'decide' && employer && routing.mayReceive) ripe.push(x) }
    for (const c of d.cycles) { const r = c.result === 'pending' && reviewers.find((x) => x.cycleId === c.id && x.userId === uid && !x.doneAt); if (r && !merge.some((m) => m.id === c.id)) ask.push({ id: r.id, no: `${d.docNo} Rev ${c.rev}`, n: 0, bad: !!r.dueOn && r.dueOn < today, go: () => openReview({ cycleId: c.id }) }) }
    const ks = of.get(d.id); if (!ks) continue
    const k = countOf(ks, today), a = ks.find((c) => c.status === 'answered'), o = ks.find((c) => c.status === 'open' || c.status === 'reopened')
    if (employer && a) check.push({ id: d.id, no: d.docNo, n: k.answered, bad: false, go: () => openReview({ cycleId: a.cycleId, commentId: a.id }) })
    if (designer && o && (!uid || routing.mayIssue || !routing.experts.some((e) => e.side === 'designer' && e.userId === uid) || designerHas(uid, d, ks, routing))) reply.push({ id: d.id, no: d.docNo, n: k.live, bad: k.late > 0, go: () => openReview({ cycleId: o.cycleId, commentId: o.id }) })
  }
  const sum = (x: { n: number }[]) => fa(x.reduce((s, y) => s + y.n, 0))
  if (ask.length) items.push({ key: 'ask', icon: ScanEye, title: 'بررسی تخصصی خواسته‌شده از شما', sub: `${fa(ask.length)} مدرک`, docs: ask })
  if (merge.length) items.push({ key: 'merge', icon: GitMerge, title: 'تجمیع نظر کارشناسان', sub: `${fa(merge.length)} مدرک؛ بررسی کارشناسان پایان یافته است`, docs: merge })
  if (ripe.length) items.push({ key: 'ripe', icon: ListChecks, title: 'آمادهٔ تعیین وضعیت', sub: `${fa(ripe.length)} مدرک؛ گردش کارشناسی کامل شده است`, docs: ripe })
  if (designer && routing.mayTransmit && routing.ready.size) items.push({ key: 'ready', icon: Send, title: 'مدارک آمادهٔ ارسال', sub: `${fa(routing.ready.size)} مدرک را کارشناسان تحویل داده‌اند`, go: () => { setBasket([...new Set([...basket, ...routing.ready.keys()])]); openTransmittal('new'); onGo('transmittals') } })
  if (check.length) items.push({ key: 'check', icon: MessagesSquare, title: W('بررسی پاسخ مشاور به کامنت‌ها'), sub: `${sum(check)} پاسخ در ${fa(check.length)} مدرک`, docs: check })
  if (reply.length) items.push({ key: 'reply', icon: MessagesSquare, title: W('پاسخ به کامنت‌های کارفرما'), sub: `${sum(reply)} کامنت در ${fa(reply.length)} مدرک`, bad: reply.some((r) => r.bad), docs: reply })
  const judge = validity.revals.filter((r) => r.status === 'open' && designer && (routing.mayIssue || ownerOf(docs.find((d) => d.id === r.docId) ?? { id: '', docNo: '', title: '', discipline: '' }, routing)?.userId === uid)), nod = validity.revals.filter((r) => r.mayConfirm)
  if (judge.length) items.push({ key: 'judge', icon: ShieldAlert, title: 'ارزیابی اثر تغییر مراجع', sub: `${fa(new Set(judge.map((r) => r.docId)).size)} مدرک تأییدشده`, bad: judge.some((r) => !!r.dueOn && r.dueOn < today), go: () => onGo('validity') })
  if (nod.length) items.push({ key: 'nod', icon: ShieldAlert, title: 'تأیید ارزیابی اعتبار فنی', sub: `${fa(nod.length)} مورد`, go: () => onGo('validity') })
  if (freeze) for (const x of stages(freeze, today, uid ?? null)) if (x.count > 0) items.push({ key: `fz-${x.no}`, icon: Lock, title: `تثبیت طراحی: ${x.title}`, sub: x.line, bad: x.tone === 'bad', go: () => onGo('freeze') })
  const bare = docs.filter((d) => (needsAfd(d) || afdBehind(d)) && afdTurn(d) === 'reviewer'), lack = docs.filter((d) => needsAfd(d) && afdTurn(d) === 'maker')
  if (bare.length && employer && routing.mayReceive) items.push({ key: 'stamp', icon: Stamp, title: W('درج مهر AFD روی مدارک تأییدشده'), sub: `${fa(bare.length)} مدرک آمادهٔ مهر الکترونیکی`, go: () => useStamps.getState().show(bare.map((d) => d.id)) })
  if (lack.length && designer) items.push({ key: 'copy', icon: Stamp, title: W('بارگذاری نسخهٔ مهرشدهٔ AFD'), sub: `${fa(lack.length)} مدرک تأییدشده که فایل PDF آن در سامانه نیست`, go: () => onGo('register') })
  const said = opinions.mayAnswer && employer ? opinions.list.filter((o) => o.state === 'new') : []
  if (said.length) items.push({ key: 'opinion', icon: MessageCircleQuestion, title: 'نظر کارفرما برای رسیدگی', sub: `${fa(said.length)} نظر؛ گردش مدرک منتظر آن نمی‌ماند`, docs: [...new Set(said.map((o) => o.doc_id))].flatMap((id) => { const d = docs.find((x) => x.id === id), own = said.filter((o) => o.doc_id === id), c = d?.cycles.find((x) => x.id === own[0].cycle_id); return d ? [{ id, no: d.docNo, n: own.length, bad: false, go: () => (c?.filePath ? openReview({ cycleId: c.id }) : onGo('register')) }] : [] }) })
  const first = [...(blocks?.values() ?? [])].sort((a, b) => a.start.localeCompare(b.start))[0]
  if (holding > 0) items.unshift({ key: 'hold', icon: ShieldAlert, title: 'مدارک مانع کار کارگاه', sub: `${fa(holding)} مدرک${first ? `، نخستین کار: ${first.title} (${jalaliText(first.start)})` : '، لازم تا سه هفتهٔ آینده'}`, bad: true, go: () => onGo('impact') })
  const s = statements.find((x) => x.status === 'submitted' || x.status === 'rejected')
  if (s && (s.status === 'submitted' ? signs.some((g) => g.statementId === s.id && g.myTurn) : designer)) items.push({ key: s.id, icon: Receipt, title: s.status === 'submitted' ? `نوبت امضای شما: صورت‌وضعیت شمارهٔ ${fa(s.no)}` : `اصلاح صورت‌وضعیت شمارهٔ ${fa(s.no)}`, sub: s.status === 'submitted' ? `خالص ${fa(Math.round(s.totals.payable))} ریال` : `دلیل برگشت: ${s.rejectReason}`, bad: s.status === 'rejected', go: () => onGo('statements') })
  if (!items.length) return null
  return (
    <div className="im-card bd-inbox">{items.map((i) => { const head = <><i.icon size={15} aria-hidden /><b>{i.title}</b><small>{i.sub}</small></>; return i.docs
      ? <details key={i.key} className={i.bad ? 'is-bad' : undefined}><summary>{head}<ChevronLeft size={14} aria-hidden /></summary><div>{i.docs.map((d) => <button key={d.id} type="button" className={d.bad ? 'is-bad' : undefined} title={d.bad ? 'از مهلت گذشته' : undefined} onClick={d.go}><span dir="ltr">{d.no}</span>{d.n > 0 && <em>{fa(d.n)}</em>}</button>)}</div></details>
      : <button key={i.key} type="button" onClick={i.go} className={i.bad ? 'is-bad' : undefined}>{head}<ChevronLeft size={14} aria-hidden /></button> })}</div>
  )
}
