import { useMemo, useState } from 'react'
import { Check, X } from 'lucide-react'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { Chip, DataTable, Section, fmtD, type Col } from '../../../finance/components/fn'
import { FormModal } from '../../../finance/components/FormModal'
import { CHANGE_FIELD_LABEL_FA, type Material, type MtlChange } from '../../types'

/** The changes that wait for a second person — mostly the quantities decided on the same page — and, folded, those already decided. */
export function ChangesPanel({ projectId, materials }: { projectId: string; materials: Map<string, Material> }) {
  const cs = useMaterialControlStore()
  const [decide, setDecide] = useState<{ c: MtlChange; approve: boolean } | null>(null)
  const byId = materials
  const all = useMemo(() => cs.changes.filter((c) => c.masterProjectId === projectId), [cs.changes, projectId])
  const pending = all.filter((c) => c.status === 'requested')
  const decided = all.filter((c) => c.status !== 'requested')
  const canDecide = cs.can(projectId, 'approve_change') || cs.can(projectId, 'review_change')
  const changeCols: Col<MtlChange>[] = [
    { key: 'd', label: 'تاریخ', render: (c) => fmtD(c.requestedAt), sort: (c) => c.requestedAt },
    { key: 'm', label: 'قلم', render: (c) => { const x = byId.get(c.materialId); return <><span className="strong">{x?.description ?? '—'}</span><span className="sub fn-code">{x?.materialCode}</span></> } },
    { key: 'f', label: 'مورد', render: (c) => CHANGE_FIELD_LABEL_FA[c.field] },
    { key: 'v', label: 'از ← به', render: (c) => <span className="mt-num">{c.oldValue || '—'} ← <b>{c.newValue || '—'}</b></span> },
    { key: 'r', label: 'علت / سند', render: (c) => <>{c.reason}{c.docRef && <span className="sub">{c.docRef}</span>}</> },
    { key: 'u', label: 'درخواست‌کننده', render: (c) => (c.requestedBy ? cs.people.get(c.requestedBy) ?? 'کاربر' : '—') },
    { key: 's', label: 'تصمیم', render: (c) => c.status === 'requested' ? (canDecide ? <span style={{ display: 'inline-flex', gap: 4 }}><button className="im-btn im-btn-primary im-btn-sm" onClick={() => setDecide({ c, approve: true })}><Check size={13} /> تأیید</button><button className="im-btn im-btn-sm" onClick={() => setDecide({ c, approve: false })}><X size={13} /> رد</button></span> : <Chip tone="warn">در انتظار</Chip>) : <><Chip tone={c.status === 'approved' ? 'good' : 'bad'}>{c.status === 'approved' ? 'تأیید شد' : 'رد شد'}</Chip><span className="sub">{c.decidedBy ? cs.people.get(c.decidedBy) ?? '' : ''} · {fmtD(c.decidedAt)}{c.decisionNote ? ` · ${c.decisionNote}` : ''}</span></> },
  ]

  if (!all.length) return null
  return (
    <>
      {pending.length > 0 && <Section title="تغییرهای منتظر تأیید" hint="کسر کار و اضافه کار پس از تأیید شخص دیگر روی مقدار پیمان اعمال و آمادهٔ ابلاغ می‌شود." flush><DataTable cols={changeCols} rows={pending} rowKey={(c) => c.id} /></Section>}
      {decided.length > 0 && <details className="im-card" style={{ padding: '10px 14px' }}><summary style={{ cursor: 'pointer', fontSize: 13 }}>سابقهٔ تغییرهای تصمیم‌گرفته‌شده ({decided.length.toLocaleString('fa-IR')})</summary><div style={{ marginTop: 10 }}><DataTable cols={changeCols} rows={decided} rowKey={(c) => c.id} /></div></details>}
      {decide && <FormModal title={decide.approve ? 'تأیید تغییر' : 'رد تغییر'} subtitle={`${byId.get(decide.c.materialId)?.description ?? ''} · ${CHANGE_FIELD_LABEL_FA[decide.c.field]}: ${decide.c.oldValue || '—'} ← ${decide.c.newValue || '—'}`} fields={[{ key: 'note', label: decide.approve ? 'توضیح (اختیاری)' : 'علت رد', kind: 'area', required: !decide.approve, span: 2 }]} initial={{ note: '' }} submitLabel={decide.approve ? 'تأیید و اعمال' : 'رد درخواست'} onClose={() => setDecide(null)} onSubmit={(v) => cs.decideChange(decide.c.id, decide.approve, String(v.note ?? ''))} />}
    </>
  )
}
