import { useRef, useState } from 'react'
import { Loader2, Paperclip, X } from 'lucide-react'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { openDoc } from '../../lib/control/docs'

export type DocFile = { path: string; name: string }
/** files that are only opened */
export function DocLinks({ files }: { files: DocFile[] }) {
  return <>{files.map((f) => <button key={f.path} type="button" className="mt-linkbtn" onClick={(e) => { e.stopPropagation(); void openDoc(f.path) }}><Paperclip size={11} /> {f.name}</button>)}</>
}
/** Files of a letter, a record or a price: attach, open, take away. */
export function DocFiles({ projectId, files, onChange, single }: { projectId: string; files: DocFile[]; onChange: (f: DocFile[]) => void; single?: boolean }) {
  const upload = useMaterialControlStore((s) => s.uploadDoc)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const add = async (list: FileList | null) => {
    const picked = [...(list ?? [])]
    if (input.current) input.current.value = ''
    if (!picked.length) return
    setBusy(true)
    const done: DocFile[] = []
    for (const f of picked) { const path = await upload(projectId, f); if (path) done.push({ path, name: f.name }) }
    setBusy(false)
    if (done.length) onChange(single ? done.slice(-1) : [...files, ...done])
  }
  return (
    <div className="mt-files">
      {files.map((f) => <span key={f.path} className="im-chip" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><button type="button" className="mt-linkbtn" onClick={() => void openDoc(f.path)}>{f.name}</button><button type="button" className="mt-linkbtn" aria-label={`برداشتن ${f.name}`} onClick={() => onChange(files.filter((x) => x !== f))}><X size={12} /></button></span>)}
      <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Paperclip size={13} />} {busy ? 'در حال بارگذاری…' : 'پیوست فایل'}</button>
      <input ref={input} type="file" hidden multiple={!single} onChange={(e) => void add(e.target.files)} />
    </div>
  )
}
