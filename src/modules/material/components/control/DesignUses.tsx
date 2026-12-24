import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { ModalPortal } from '../../../../components/common/ModalPortal'
import { DataTable, parseNum, type Col } from '../../../finance/components/fn'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import type { DesignLine } from '../../lib/control/useDesign'
import { PLACE_KEYS, missingPlace, placeText, sameLineWithoutDrawing, type Place, type Use } from '../../lib/control/places'
import { useLookupOptions } from '../../lib/control/lookups'
import type { LookupKind } from '../../types'
import { fa } from './common'

/** Every place the current design uses an item at, in the unit of the item. Whoever may edit items completes or divides a place here. */
export function DesignUses({ projectId, uses, unit, onEditing }: { projectId: string; uses: Use<DesignLine>[]; unit: string; onEditing?: (on: boolean) => void }) {
  const canEdit = useMaterialControlStore((s) => s.can)(projectId, 'edit_items')
  const [edit, setEditLine] = useState<DesignLine | null>(null)
  const setEdit = (l: DesignLine | null) => { setEditLine(l); onEditing?.(!!l) }
  if (!uses.length) return null
  const cols: Col<Use<DesignLine>>[] = [
    { key: 'p', label: 'محل', render: ({ line }) => placeText(line) || '—' },
    { key: 'd', label: 'ایزو / نقشه', render: ({ line }) => <span className="fn-code">{[line.isometricNo, line.pidNumber].filter(Boolean).join(' · ') || '—'}</span> },
    { key: 'q', label: 'مقدار', num: true, render: (r) => <>{fa(r.qty, 2)}<span className="sub">{unit}</span></>, sort: (r) => r.qty },
    { key: 'm', label: 'کمبود', render: ({ line }) => { const x = missingPlace([line]); return x.length ? <span style={{ color: 'var(--im-amber)' }}>{x.join('، ')}</span> : '—' } },
    ...(canEdit ? [{ key: 'e', label: '', render: (r) => <button type="button" className="im-btn im-btn-sm" onClick={(e) => { e.stopPropagation(); setEdit(r.line) }}><Pencil size={12} /> ویرایش محل</button> } as Col<Use<DesignLine>>] : []),
  ]
  return (
    <details open={uses.length <= 8}>
      <summary style={{ cursor: 'pointer', fontSize: 13 }}>محل‌های مصرف در طراحی ({fa(uses.length)} محل)</summary>
      <DataTable rows={uses} rowKey={(r) => r.line.id} cols={cols} />
      {edit && <PlaceEditor projectId={projectId} line={edit} onClose={() => setEdit(null)} />}
    </details>
  )
}

const TEXT: [keyof Place, string][] = [['tagNumber', 'تگ'], ['isometricNo', 'ایزومتریک'], ['pidNumber', 'نقشه']]
const LISTED: [keyof Place, string, LookupKind][] = [['facility', 'ایستگاه / تأسیسات', 'facility'], ['pipelineNo', 'خط', 'pipeline'], ['front', 'جبهه کاری', 'front'], ['area', 'بخش اجرایی', 'area'], ['usageLocation', 'محل مصرف', 'usage']]

function Listed({ projectId, kind, label, value, onChange }: { projectId: string; kind: LookupKind; label: string; value: string; onChange: (v: string) => void }) {
  const opts = useLookupOptions(projectId, kind, value)
  return <label>{label}<select value={value} onChange={(e) => onChange(e.target.value)}><option value="">—</option>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
}

/** One row of the design: its place, or several places that share its quantity. */
function PlaceEditor({ projectId, line, onClose }: { projectId: string; line: DesignLine; onClose: () => void }) {
  const cs = useMaterialControlStore()
  const placeOf = (l: DesignLine): Place => Object.fromEntries(PLACE_KEYS.map((k) => [k, l[k]])) as unknown as Place
  const [rows, setRows] = useState<(Place & { qty: string })[]>([{ ...placeOf(line), qty: String(line.qty) }])
  const [spread, setSpread] = useState(false)
  const [busy, setBusy] = useState(false)
  const set = (i: number, k: keyof Place | 'qty', v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  const many = rows.length > 1
  const qty = rows.map((r) => (many ? parseNum(r.qty) : line.qty)), left = line.qty - qty.reduce((a, b) => a + b, 0)
  const exact = Math.abs(left) <= 1e-6 * Math.max(1, line.qty) && (!many || qty.every((x) => x > 0))
  // a drawing usually covers the whole line, so it can go to its other rows at once
  const others = many || !(rows[0].pidNumber.trim() || rows[0].isometricNo.trim()) ? [] : sameLineWithoutDrawing(cs.design?.lines ?? [], line.id, rows[0])
  const save = async () => {
    setBusy(true)
    const at = (l: DesignLine) => ({ ...placeOf(l), pidNumber: rows[0].pidNumber, isometricNo: rows[0].isometricNo, qty: l.qty })
    const ok = await cs.designPlace(projectId, [{ lineId: line.id, places: rows.map((r, i) => ({ ...r, qty: qty[i] })) }, ...(spread ? others.map((l) => ({ lineId: l.id, places: [at(l)] })) : [])])
    setBusy(false); if (ok) onClose()
  }
  return (
    <ModalPortal>
      <div className="im-overlay" onClick={(e) => e.stopPropagation()}>
        <div className="im-modal fn-form" style={{ maxWidth: 820 }} role="dialog" aria-modal="true" aria-label="محل مصرف ردیف طراحی">
          <div className="im-modal-head"><div><div className="im-modal-title">محل مصرف</div><p className="im-helper" style={{ margin: 0 }}>{line.description} {line.size} · {fa(line.qty, 2)} {line.unit} · ردیف {fa(line.rowNo)} فایل طراحی</p></div><button type="button" className="im-modal-close" onClick={onClose} aria-label="بستن">✕</button></div>
          <div style={{ display: 'grid', gap: 10 }}>
            {rows.map((r, i) => (
              <fieldset key={i} className="mt-place">
                {many && <legend>محل {fa(i + 1)} <button type="button" className="im-btn im-btn-sm" aria-label={`حذف محل ${fa(i + 1)}`} onClick={() => setRows((x) => x.filter((_, j) => j !== i))}><Trash2 size={12} /></button></legend>}
                {many && <label>مقدار ({line.unit})<input inputMode="decimal" dir="ltr" value={r.qty} onChange={(e) => set(i, 'qty', e.target.value)} /></label>}
                {LISTED.slice(0, 2).map(([k, l, kind]) => <Listed key={k} projectId={projectId} kind={kind} label={l} value={r[k]} onChange={(v) => set(i, k, v)} />)}
                {TEXT.map(([k, l]) => <label key={k}>{l}<input dir="auto" value={r[k]} onChange={(e) => set(i, k, e.target.value)} /></label>)}
                {LISTED.slice(2).map(([k, l, kind]) => <Listed key={k} projectId={projectId} kind={kind} label={l} value={r[k]} onChange={(v) => set(i, k, v)} />)}
              </fieldset>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
            <button type="button" className="im-btn im-btn-sm" onClick={() => setRows((x) => [...x, { ...placeOf(line), facility: '', pipelineNo: '', tagNumber: '', isometricNo: '', pidNumber: '', usageLocation: '', qty: left > 0 ? String(left) : '' }])}><Plus size={13} /> محل دیگر برای همین ردیف</button>
            {many && <span className="im-helper" role="status" style={{ margin: 0, color: exact ? undefined : 'var(--im-coral)' }}>{exact ? 'جمع مقدارها درست است.' : left > 0 ? `${fa(left, 2)} ${line.unit} هنوز محل ندارد.` : left < 0 ? `${fa(-left, 2)} ${line.unit} بیشتر از ردیف طراحی است.` : 'هر محل باید مقدار داشته باشد.'}</span>}
            {others.length > 0 && <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', margin: 0, fontSize: 13 }}><input type="checkbox" checked={spread} onChange={(e) => setSpread(e.target.checked)} style={{ width: 'auto' }} /> همین نقشه برای {fa(others.length)} ردیف دیگر همین خط که نقشه ندارند</label>}
          </div>
          <p className="im-helper" style={{ margin: '8px 0 0' }}>مقدار کل قلم تغییر نمی‌کند. ایستگاه یا خطی که در فهرست نیست، از «تنظیمات ← فهرست‌های پایه» اضافه می‌شود.</p>
          <div className="fn-form-foot"><button type="button" className="im-btn im-btn-ghost" onClick={onClose}>انصراف</button><button type="button" className="im-btn im-btn-primary" disabled={busy || !exact} onClick={() => void save()}>{busy ? 'در حال ثبت…' : 'ثبت محل مصرف'}</button></div>
        </div>
      </div>
    </ModalPortal>
  )
}
