import { cloneElement, isValidElement, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { Loader2, Paperclip, Upload, X } from 'lucide-react'
import { ModalPortal } from '../../../../components/common/ModalPortal'
import { uploadFile } from '../../lib/itp/api'
import { openDoc } from '../../lib/control/docs'
import { RULE_FA, type FileRef, type Rule } from '../../lib/itp/model'
import '../../itp.css'

export const fa = (n: number, d = 2) => n.toLocaleString('fa-IR', { maximumFractionDigits: d })

/** One window for every step. `onSubmit` returns false when nothing was saved: what was typed stays. */
export function Sheet({ title, subtitle, children, submitLabel, onSubmit, onClose, wide, signed, disabled, danger }: { title: string; subtitle?: ReactNode; children: ReactNode; submitLabel?: string; onSubmit?: () => Promise<boolean> | boolean; onClose: () => void; wide?: boolean; /** asks for the one-time code */ signed?: boolean; disabled?: boolean; danger?: boolean }) {
  const [busy, setBusy] = useState(false)
  const submit = async () => { if (busy || !onSubmit) return; setBusy(true); try { if (await onSubmit()) onClose() } finally { setBusy(false) } }
  return (
    <ModalPortal>
      <div className="im-overlay">
        <div className="im-modal fn-form qd-sheet" style={{ maxWidth: wide ? 1120 : 660 }} role="dialog" aria-modal="true" aria-label={title}>
          <div className="im-modal-head"><div><div className="im-modal-title">{title}</div>{subtitle && <div className="im-helper" style={{ margin: 0 }}>{subtitle}</div>}</div><button className="im-modal-close" onClick={onClose} aria-label="بستن"><X size={16} /></button></div>
          <div className="qd-sheet-body">{children}</div>
          <div className="fn-form-foot">
            {signed && <span className="im-helper qd-signed">با رمز یک‌بارمصرف امضا می‌شود</span>}
            <button className="im-btn im-btn-ghost" onClick={onClose}>{onSubmit ? 'انصراف' : 'بستن'}</button>
            {onSubmit && <button className={`im-btn ${danger ? 'qd-danger' : 'im-btn-primary'}`} disabled={busy || disabled} onClick={() => void submit()}>{busy ? 'در حال ثبت…' : submitLabel}</button>}
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
export function Field({ label, required, hint, error, children, span }: { label: string; required?: boolean; hint?: ReactNode; error?: string; children: ReactNode; span?: boolean }) {
  // a plain input takes its name from the label for those who hear the page
  const named = isValidElement(children) && typeof children.type === 'string' && ['input', 'select', 'textarea'].includes(children.type) ? cloneElement(children as ReactElement<{ 'aria-label'?: string }>, { 'aria-label': label }) : children
  return <div className="im-field" style={span ? { gridColumn: '1 / -1' } : undefined}><label>{label}{required && ' *'}</label>{named}{error ? <div className="im-err" role="alert">{error}</div> : hint && <p className="im-helper">{hint}</p>}</div>
}
export const Area = ({ value, onChange, rows = 3, label, placeholder }: { value: string; onChange: (s: string) => void; rows?: number; label: string; placeholder?: string }) => <textarea rows={rows} dir="auto" aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />

export function FileLinks({ files, empty }: { files: FileRef[]; empty?: string }) {
  if (!files.length) return empty ? <span className="im-helper">{empty}</span> : null
  return <span className="qd-files">{files.map((f, i) => <button key={f.path + i} type="button" className="mt-linkbtn" title={f.paper ? `${f.paper} — ${f.name}` : f.name} onClick={(e) => { e.stopPropagation(); void openDoc(f.path) }}><Paperclip size={11} /> {f.paper ? `${f.paper}: ` : ''}{f.name}</button>)}</span>
}
/** picks, uploads and lists; `paper` marks the files as the answer to one of the papers the station needs */
export function Files({ projectId, files, onChange, label = 'پیوست فایل', paper, point, accept, camera }: { projectId: string; files: FileRef[]; onChange: (f: FileRef[]) => void; label?: string; paper?: string; point?: string; accept?: string; /** offers the camera on a phone */ camera?: boolean }) {
  const input = useRef<HTMLInputElement>(null), shot = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const mine = files.filter((f) => (f.paper ?? '') === (paper ?? '') && (!point || f.point === point))
  const add = async (list: FileList | null, el: HTMLInputElement | null) => {
    const picked = [...(list ?? [])]
    if (el) el.value = ''
    if (!picked.length) return
    setBusy(true)
    const done: FileRef[] = []
    for (const f of picked) { const path = await uploadFile(projectId, f); if (path) done.push({ path, name: f.name, ...(paper ? { paper } : {}), ...(point ? { point } : {}) }) }
    setBusy(false)
    if (done.length) onChange([...files, ...done])
  }
  return (
    <div className="qd-files">
      {mine.map((f) => <span key={f.path} className="qd-file"><button type="button" className="mt-linkbtn" onClick={() => void openDoc(f.path)}>{f.name}</button><button type="button" className="mt-linkbtn" aria-label={`برداشتن ${f.name}`} onClick={() => onChange(files.filter((x) => x !== f))}><X size={12} /></button></span>)}
      <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} {busy ? 'در حال بارگذاری…' : label}</button>
      {camera && <button type="button" className="im-btn im-btn-sm qd-cam" disabled={busy} onClick={() => shot.current?.click()}>عکس با دوربین</button>}
      <input ref={input} type="file" hidden multiple accept={accept} onChange={(e) => void add(e.target.files, input.current)} />
      {camera && <input ref={shot} type="file" hidden accept="image/*" capture="environment" onChange={(e) => void add(e.target.files, shot.current)} />}
    </div>
  )
}
export const RuleTag = ({ rule }: { rule: Rule }) => <span className={`qd-rule r-${rule || 'M'}`} title={`${RULE_FA[rule].name}: ${RULE_FA[rule].what}`}>{rule || 'M'}</span>
/** the three letters of a station as the plan writes them */
export const Codes = ({ m, c, t }: { m: string; c: string; t: string }) => <span className="qd-codes" dir="ltr">{([['M', m, 'سازنده'], ['C', c, 'مشاور یا کارفرما'], ['T', t, 'بازرس شخص ثالث']] as const).map(([k, v, who]) => <span key={k} title={`${who}: ${v || 'بدون کد'}`}><i>{k}</i>{v || '–'}</span>)}</span>
