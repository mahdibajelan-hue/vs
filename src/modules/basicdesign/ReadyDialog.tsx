import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, Upload, X } from 'lucide-react'
import { nextRev } from '../engineering/components/DocCycle'
import { PURPOSE_FA, type EngDocRow, type EngPurpose } from '../execution/epcTypes'
import { defaultPurpose } from './bdFlow'
import { FilePick } from './FilePick'
import { useBdStore } from './useBdStore'
import './basicdesign.css'
import { W } from './words'

/** the consultant's expert hands the next revision to the project manager; the employer sees it only with its transmittal */
export function ReadyDialog({ projectId, doc, onClose }: { projectId: string; doc: EngDocRow; onClose: () => void }) {
  const { routing, rstep, upload } = useBdStore(), was = routing.ready.get(doc.id)
  const [rev, setRev] = useState(was?.rev ?? nextRev(doc)), [purpose, setPurpose] = useState<EngPurpose>(was?.purpose ?? defaultPurpose(doc)), [note, setNote] = useState(was?.note ?? '')
  const [pdf, setPdf] = useState<File | null>(null), [native, setNative] = useState<File | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  const send = async (gone = false) => {
    setBusy(true); setErr('')
    const go = async (): Promise<string | null> => {
      if (gone) return rstep('ex_bd_ready_set', { p_doc: doc.id, p: null })
      let f = { path: was?.filePath ?? '', name: was?.fileName ?? '' }, n = { path: was?.nativePath ?? '', name: was?.nativeName ?? '' }
      if (pdf) { if (!/\.pdf$/i.test(pdf.name)) return 'فایل بررسی باید PDF باشد؛ فایل اصلی را در بخش Native بگذارید.'; const u = await upload(projectId, pdf); if ('error' in u) return u.error; f = { path: u.path, name: pdf.name } }
      if (native) { const u = await upload(projectId, native); if ('error' in u) return u.error; n = { path: u.path, name: native.name } }
      return rstep('ex_bd_ready_set', { p_doc: doc.id, p: { rev, purpose, note, file_path: f.path, file_name: f.name, native_path: n.path || null, native_name: n.name || null } })
    }
    const e = await go(); setBusy(false); if (e) setErr(e); else onClose()
  }
  return createPortal(
    <div className="im-root bd-dlg" dir="rtl" style={{ ['--im-accent' as string]: '#0d9488' }} onClick={onClose}>
      <form className="im-card bd-form" role="dialog" aria-modal="true" aria-label="ویرایش آمادهٔ ارسال" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void send() }}>
        <div className="bd-head"><div><h2>ویرایش آمادهٔ ارسال</h2><p><bdi>{doc.docNo}</bdi> — {doc.title}</p></div><button type="button" className="im-btn im-btn-sm" onClick={onClose} aria-label="بستن"><X size={14} /></button></div>
        <div className="bd-row"><label className="ex-lab">Rev<input dir="ltr" autoFocus maxLength={10} style={{ width: 80 }} value={rev} onChange={(e) => setRev(e.target.value)} /></label><label className="ex-lab">هدف صدور<select value={purpose} onChange={(e) => setPurpose(e.target.value as EngPurpose)}>{(Object.keys(PURPOSE_FA) as EngPurpose[]).map((k) => <option key={k} value={k}>{PURPOSE_FA[k]}</option>)}</select></label></div>
        <div className="bd-row"><span>PDF (لازم): <FilePick file={pdf} label="فایل PDF" accept=".pdf,application/pdf" onPick={setPdf} /> {!pdf && was && <small>{was.fileName}</small>}</span><span>Native: <FilePick file={native} label="فایل Native" onPick={setNative} /> {!native && was?.nativeName && <small>{was.nativeName}</small>}</span></div>
        <label className="ex-lab">یادداشت برای مدیر پروژه<input dir="auto" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <p className="im-helper" style={{ margin: 0 }}>{W('این فایل برای کارفرما نمایش داده نمی‌شود و فقط هنگام صدور ترانسمیتال همراه آن می‌رود.')}</p>
        {err && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{err}</p>}
        <div className="bd-row"><button type="submit" className="im-btn im-btn-primary im-btn-sm" disabled={busy || !rev.trim() || (!pdf && !was)}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} تحویل به مدیر پروژه</button>{was && <button type="button" className="im-btn im-btn-sm im-btn-danger" disabled={busy} onClick={() => void send(true)}>برداشتن فایل آماده</button>}</div>
      </form>
    </div>, document.body)
}
