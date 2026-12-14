import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { History, Loader2, Paperclip, X } from 'lucide-react'
import { ModalPortal } from '../../../components/common/ModalPortal'
import { useOfficeStore, type OfcLog } from '../store/useOfficeStore'
import { dateTimeFa } from '../lib/labels'

/** a status pill with its color */
export function Chip({ label, c, title }: { label: string; c: string; title?: string }) {
  return <span className="ofc-chip" style={{ ['--c' as string]: c }} title={title}>{label}</span>
}

/** a labelled field; the label is always visible (never placeholder-only) */
export function Field({ label, hint, children, wide, required }: { label: string; hint?: string; children: ReactNode; wide?: boolean; required?: boolean }) {
  return (
    <label className={`ofc-field ${wide ? 'is-wide' : ''}`}>
      <span className="ofc-field-l">{label}{required && <i aria-hidden>*</i>}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  )
}

/**
 * The side sheet for quick add / edit: slides from the inline end on desktop, a full-height sheet on phones.
 * Escape and the backdrop close it; focus goes to the first field.
 */
export function Sheet({ title, sub, onClose: close, children, footer }: { title: string; sub?: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  // leaving slides out (shorter than coming in), then unmounts; under reduced motion it closes at once
  const [leaving, setLeaving] = useState(false)
  const onClose = useCallback(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { close(); return }
    setLeaving(true); setTimeout(close, 180)
  }, [close])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    const first = ref.current?.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea')
    first?.focus({ preventScroll: true })
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <ModalPortal>
      <div className={`ofc-sheet-back ${leaving ? 'is-leaving' : ''}`} onClick={onClose} />
      <div className={`ofc-sheet ${leaving ? 'is-leaving' : ''}`} role="dialog" aria-modal="true" aria-label={title} dir="rtl" ref={ref}>
        <header className="ofc-sheet-head">
          <div><b>{title}</b>{sub && <small>{sub}</small>}</div>
          <button type="button" className="ofc-x" onClick={onClose} aria-label="بستن"><X size={18} /></button>
        </header>
        <div className="ofc-sheet-body">{children}</div>
        {footer && <footer className="ofc-sheet-foot">{footer}</footer>}
      </div>
    </ModalPortal>
  )
}

const FIELD_FA: Record<string, string> = {
  status: 'وضعیت', starts_at: 'شروع', ends_at: 'پایان', title: 'عنوان', subject: 'موضوع', result: 'نتیجه', due_date: 'مهلت', change_reason: 'دلیل تغییر',
  pending_change: 'درخواست تغییر', location: 'محل', participants: 'شرکت‌کنندگان', priority: 'اولویت', owner_name: 'مسئول', decision_note: 'یادداشت تصمیم',
  meeting_id: 'جلسهٔ مرتبط', referred_to: 'ارجاع به', urgency: 'فوریت', confidential: 'محرمانه', outcome: 'نتیجهٔ جلسه', notes: 'یادداشت',
  requester_phone: 'تلفن', requester_name: 'درخواست‌کننده', details: 'شرح', agenda: 'دستور جلسه', all_day: 'تمام روز', online_link: 'پیوند برخط',
}

/** what changed on a record, newest first (from the database's own history) */
export function HistoryList({ recordId }: { recordId: string }) {
  const [rows, setRows] = useState<OfcLog[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const people = useOfficeStore((s) => s.people)
  useEffect(() => { useOfficeStore.getState().history(recordId).then(setRows).catch((e: Error) => setErr(e.message)) }, [recordId])
  const who = (id: string | null) => people.find((p) => p.id === id)?.full_name ?? 'سامانه'
  if (err) return <p className="ofc-err">{err}</p>
  if (!rows) return <p className="ofc-hint"><Loader2 size={14} className="animate-spin" /> تاریخچه…</p>
  return (
    <details className="ofc-hist">
      <summary><History size={14} aria-hidden /> تاریخچهٔ تغییرات ({rows.length})</summary>
      <ol>
        {rows.map((r) => (
          <li key={r.id}>
            <b>{r.action === 'insert' ? 'ثبت' : 'ویرایش'}</b> · {who(r.by_user)} · <span className="ofc-num">{dateTimeFa(r.at)}</span>
            {r.action === 'update' && <small>{Object.keys(r.changed).map((k) => FIELD_FA[k] ?? k).filter((x, i, a) => a.indexOf(x) === i).join('، ')}</small>}
          </li>
        ))}
      </ol>
    </details>
  )
}

/** pick or show one attachment (invitation, letter); files go to the private «office» bucket */
export function Attachment({ path, onChange }: { path: string | null; onChange: (p: string | null) => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const open = async () => { if (!path) return; const u = await useOfficeStore.getState().fileUrl(path); if (u) window.open(u, '_blank', 'noopener') }
  return (
    <div className="ofc-attach">
      {path ? (
        <>
          <button type="button" className="ofc-link" onClick={() => void open()}><Paperclip size={14} aria-hidden /> {path.split('/').pop()?.replace(/^[0-9a-f-]{36}-/, '')}</button>
          <button type="button" className="ofc-btn is-ghost" onClick={() => onChange(null)}>برداشتن</button>
        </>
      ) : (
        <label className="ofc-btn">
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Paperclip size={14} aria-hidden />} پیوست فایل
          <input type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" onChange={async (e) => {
            const f = e.target.files?.[0]; if (!f) return
            if (f.size > 15 * 1024 * 1024) { setErr('حجم فایل بیش از ۱۵ مگابایت است'); return }
            setBusy(true); setErr(null)
            try { onChange(await useOfficeStore.getState().upload(f)) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
          }} />
        </label>
      )}
      {err && <span className="ofc-err">{err}</span>}
    </div>
  )
}

/** a yes/no setting as one tappable row: the title, what it means, and the switch */
export function Toggle({ label, hint, checked, disabled, onChange }: { label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={`ofc-toggle ${checked ? 'is-on' : ''} ${disabled ? 'is-disabled' : ''}`}>
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden />
    </label>
  )
}

/** a short toast line inside a form after a save or an error */
export function Note({ ok, err }: { ok?: string | null; err?: string | null }) {
  if (err) return <p className="ofc-err" role="alert">{err}</p>
  if (ok) return <p className="ofc-ok" role="status">{ok}</p>
  return null
}
