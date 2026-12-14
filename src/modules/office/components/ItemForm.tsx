import { useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { useOfficeStore, type OfcItem } from '../store/useOfficeStore'
import { ITEM_CATEGORY, ITEM_STATUS, PRIORITY } from '../lib/labels'
import { Attachment, Chip, Field, HistoryList, Note, Sheet } from './ui'

/** an important item to follow up; it is closed only with a written result */
export function ItemForm({ item, initial, onClose }: { item?: OfcItem; initial?: Partial<OfcItem>; onClose: () => void }) {
  const st = useOfficeStore()
  const b = item ?? initial ?? {}
  const [f, setF] = useState({
    title: b.title ?? '', details: b.details ?? '', category: b.category ?? 'followup', priority: b.priority ?? 'normal',
    owner_name: b.owner_name ?? '', due_date: b.due_date ?? '', status: b.status ?? 'open', result: b.result ?? '',
    meeting_id: b.meeting_id ?? '', request_id: b.request_id ?? '', attachment_path: b.attachment_path ?? null as string | null,
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }))
  const needResult = f.status === 'done'
  const recent = st.meetings.filter((m) => m.status !== 'cancelled').slice(-60).reverse()

  const save = async () => {
    if (f.title.trim().length < 2) { setErr('عنوان را بنویسید'); return }
    if (needResult && !f.result.trim()) { setErr('برای بستن، نتیجه را بنویسید'); return }
    setBusy(true); setErr(null)
    try {
      await st.saveItem({
        ...(item ? { id: item.id } : {}), title: f.title.trim(), details: f.details.trim() || null, category: f.category as OfcItem['category'], priority: f.priority as OfcItem['priority'],
        owner_name: f.owner_name.trim() || null, due_date: f.due_date || null, status: f.status as OfcItem['status'], result: f.result.trim() || null,
        meeting_id: f.meeting_id || null, request_id: f.request_id || null, attachment_path: f.attachment_path,
      })
      setOk('ذخیره شد'); setTimeout(onClose, 450)
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <Sheet title={item ? item.title : 'مورد مهم تازه'} sub={item ? `${item.code} · ${ITEM_STATUS[item.status].fa}` : 'اقدامی که باید پیگیری و با نتیجه بسته شود'} onClose={onClose}
      footer={<div className="ofc-foot-row"><button type="button" className="ofc-btn is-primary" disabled={busy} onClick={() => void save()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}{item ? 'ذخیره' : 'ثبت'}</button></div>}>
      <Note ok={ok} err={err} />
      <div className="ofc-form">
        <Field label="عنوان" required wide><input className="ofc-input" value={f.title} maxLength={300} onChange={(e) => set('title', e.target.value)} /></Field>
        <Field label="شرح" wide><textarea className="ofc-input" rows={3} value={f.details} onChange={(e) => set('details', e.target.value)} /></Field>
        <Field label="دسته"><select className="ofc-input" value={f.category} onChange={(e) => set('category', e.target.value as OfcItem['category'])}>{Object.entries(ITEM_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="اولویت"><div className="ofc-seg" role="radiogroup" aria-label="اولویت">{Object.entries(PRIORITY).map(([k, v]) => (
          <button key={k} type="button" role="radio" aria-checked={f.priority === k} className={f.priority === k ? 'is-on' : ''} style={{ ['--c' as string]: v.c }} onClick={() => set('priority', k as OfcItem['priority'])}>{v.fa}</button>
        ))}</div></Field>
        <Field label="مسئول پیگیری"><input className="ofc-input" list="ofc-people" value={f.owner_name} onChange={(e) => set('owner_name', e.target.value)} />
          <datalist id="ofc-people">{st.people.map((p) => <option key={p.id} value={p.full_name} />)}</datalist></Field>
        <Field label="مهلت"><JalaliDateInput value={f.due_date} onChange={(v) => set('due_date', v)} /></Field>
        <Field label="وضعیت"><select className="ofc-input" value={f.status} onChange={(e) => set('status', e.target.value as OfcItem['status'])}>{Object.entries(ITEM_STATUS).map(([k, v]) => <option key={k} value={k}>{v.fa}</option>)}</select></Field>
        <Field label="جلسهٔ مرتبط"><select className="ofc-input" value={f.meeting_id} onChange={(e) => set('meeting_id', e.target.value)}><option value="">-</option>{recent.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.title}</option>)}</select></Field>
        <Field label="نتیجه" required={needResult} wide hint={needResult ? 'بدون نتیجه بسته نمی‌شود' : undefined}><textarea className="ofc-input" rows={2} value={f.result} onChange={(e) => set('result', e.target.value)} aria-invalid={needResult && !f.result.trim()} /></Field>
        <Field label="پیوست" wide><Attachment path={f.attachment_path} onChange={(p) => set('attachment_path', p)} /></Field>
      </div>
      {item && <><p className="ofc-hint">وضعیت: <Chip label={ITEM_STATUS[item.status].fa} c={ITEM_STATUS[item.status].c} /></p><HistoryList recordId={item.id} /></>}
    </Sheet>
  )
}
