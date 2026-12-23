import { useMemo, useState } from 'react'
import { CheckCircle2, FilePen, History, Loader2, Send, Undo2 } from 'lucide-react'
import { fa } from '../execution/components/common'
import { jalaliText } from '../execution/lib/periods'
import type { EngDocRow } from '../execution/epcTypes'
import { ACT_FA, listDiff, listItemsOf, sumWeight, type BdList, type ListItem } from './bdFlow'
import { useBdStore } from './useBdStore'
import './basicdesign.css'
import { W, WT } from './words'

const LOOK: Record<BdList['status'], { label: string; color: string }> = WT({
  draft: { label: 'در حال تهیه', color: '#64748b' }, submitted: { label: 'منتظر تأیید کارفرما', color: '#d97706' }, approved: { label: 'تأییدشدهٔ کارفرما', color: '#16a34a' }, returned: { label: 'برگشت از کارفرما', color: '#dc2626' },
})
const day = (iso: string | null) => (iso ? jalaliText(iso.slice(0, 10)) : '')

/** where the document list stands between the design consultant and the employer, and the next step of whoever's turn it is */
export function BdListBar({ projectId, docs }: { projectId: string; docs: EngDocRow[] }) {
  const { lists, canWrite, canApprove, step } = useBdStore()
  const [ask, setAsk] = useState<'return' | 'revise' | 'submit' | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const cur = lists[0] ?? null
  const status = cur?.status ?? 'draft'
  const base = lists.find((l) => l.status === 'approved' && l !== cur) ?? null
  const now = useMemo(() => (status === 'draft' || status === 'returned' ? listItemsOf(docs) : cur?.items ?? []), [status, docs, cur])
  const diff = useMemo(() => (base ? listDiff(base.items, now) : null), [base, now])
  const same = !!diff && !diff.added.length && !diff.removed.length && !diff.changed.length
  const weighted = now.filter((x) => x.weight > 0).length
  const act = async (a: string, n = '') => { setBusy(true); setErr(''); const r = await step('ex_bd_list_act', { p_project: projectId, p_act: a, p_note: n }); setBusy(false); if ('error' in r) setErr(r.error); else { setAsk(null); setNote('') } }
  const text = {
    draft: !cur ? W('فهرست مدارک و وزن‌ها را کامل کنید و برای تأیید کارفرما بفرستید؛ ارسال مدارک پس از تأیید فهرست ممکن می‌شود.') : W('بازنگری باز است. تا تأیید کارفرما، پیشرفت و صورت‌وضعیت با نسخهٔ قبلی حساب می‌شود.'),
    submitted: canApprove ? 'تطبیق دهید که مدارک و وزن‌ها همان نسخهٔ مصوب است، سپس تأیید کنید یا برگردانید.' : W('تا پاسخ کارفرما، فهرست و وزن‌ها قفل است.'),
    approved: `فهرست و وزن‌ها قفل است و مبنای پیشرفت و صورت‌وضعیت است. تأیید ${day(cur?.decidedAt ?? null)}.`,
    returned: `دلیل برگشت: ${cur?.reason ?? ''}`,
  }[status]
  return (
    <section className="im-card bd-list" style={{ ['--c' as string]: LOOK[status].color }}>
      <div className="bd-list-h">
        <span className="bd-rev" dir="ltr">Rev {cur?.rev ?? 0}</span>
        <div><b>فهرست مدارک: {LOOK[status].label}</b><p>{text}</p></div>
        <span className="bd-list-n">{fa(now.length)} مدرک<small>جمع وزن {fa(sumWeight(now), 3)}</small></span>
        <div className="bd-acts">
          {busy && <Loader2 size={16} className="animate-spin" aria-label="در حال ثبت" />}
          {canWrite && (status === 'draft' || status === 'returned') && <button type="button" className="im-btn im-btn-sm im-btn-primary" disabled={busy || !weighted || same} title={!weighted ? 'فهرست مدرک وزن‌داری ندارد' : same ? 'نسبت به نسخهٔ تأییدشده تغییری نیست' : undefined} onClick={() => setAsk('submit')}><Send size={13} />{W(' ارسال برای تأیید کارفرما')}</button>}
          {canWrite && status === 'draft' && same && <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => void act('cancel')}>انصراف از بازنگری</button>}
          {canApprove && status === 'submitted' && <><button type="button" className="im-btn im-btn-sm im-btn-primary" disabled={busy} onClick={() => { if (window.confirm(`فهرست Rev ${cur?.rev} با ${fa(now.length)} مدرک و جمع وزن ${fa(sumWeight(now), 3)} تأیید و قفل شود؟`)) void act('approve') }}><CheckCircle2 size={13} /> تأیید فهرست</button><button type="button" className="im-btn im-btn-sm im-btn-danger" disabled={busy} onClick={() => setAsk('return')}><Undo2 size={13} /> برگشت</button></>}
          {canWrite && status === 'submitted' && <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => void act('withdraw')}>پس گرفتن ارسال</button>}
          {canWrite && status === 'approved' && <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => setAsk('revise')}><FilePen size={13} /> بازنگری فهرست (Rev {(cur?.rev ?? 0) + 1})</button>}
        </div>
      </div>
      {ask && (
        <div className="bd-row">
          <label className="ex-lab" style={{ flex: '1 1 260px' }}>{ask === 'return' ? 'دلیل برگشت' : ask === 'revise' ? 'علت بازنگری' : W('توضیح برای کارفرما (اختیاری)')}<input autoFocus dir="auto" value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <button type="button" className={`im-btn im-btn-sm ${ask === 'return' ? 'im-btn-danger' : 'im-btn-primary'}`} disabled={busy || (ask === 'return' && !note.trim())} onClick={() => void act(ask, note)}>{ask === 'return' ? 'ثبت برگشت' : ask === 'revise' ? 'شروع بازنگری' : 'ارسال فهرست'}</button>
          <button type="button" className="im-btn im-btn-sm" onClick={() => setAsk(null)}>انصراف</button>
        </div>
      )}
      {err && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{err}</p>}
      {cur?.note && status === 'submitted' && <p className="im-helper" style={{ margin: 0 }}>{W('توضیح مشاور طراح: ')}{cur.note}</p>}
      {diff && !same && status !== 'approved' && (
        <details className="bd-more" open={status === 'submitted'}><summary>تغییر نسبت به Rev {base!.rev}: {fa(diff.added.length)} افزوده، {fa(diff.removed.length)} حذف، {fa(diff.changed.length)} تغییر وزن یا عنوان</summary>
          <ul>{diff.added.map((x) => <Item key={x.docId} tag="افزوده" color="#16a34a" x={x} />)}{diff.removed.map((x) => <Item key={x.docId} tag="حذف" color="#dc2626" x={x} />)}{diff.changed.map((c) => <Item key={c.now.docId} tag="تغییر" color="#d97706" x={c.now} was={c.was} />)}</ul>
        </details>
      )}
      {lists.some((l) => l.log.length) && (
        <details className="bd-more"><summary><History size={12} aria-hidden /> سوابق فهرست</summary>
          <ul>{lists.flatMap((l) => [...l.log].reverse().map((g) => <li key={`${l.id}${g.at}`}><b dir="ltr">Rev {l.rev}</b> {ACT_FA[g.act] ?? g.act} — {g.name || 'کاربر'}، {day(g.at)}{g.note && `: ${g.note}`}</li>))}</ul>
        </details>
      )}
    </section>
  )
}
function Item({ tag, color, x, was }: { tag: string; color: string; x: ListItem; was?: ListItem }) {
  return <li><span className="bd-status" style={{ ['--c' as string]: color }}>{tag}</span> <b dir="ltr" className="fn-code">{x.docNo}</b> {x.title} <span className="sub" style={{ display: 'inline' }}>وزن {was && was.weight !== x.weight ? `${fa(was.weight, 3)} ← ` : ''}{fa(x.weight, 3)}{was && was.title !== x.title ? ` · عنوان قبلی: ${was.title}` : ''}</span></li>
}
