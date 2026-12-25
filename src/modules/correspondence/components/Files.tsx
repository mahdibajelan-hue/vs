import { useRef, useState } from 'react'
import { Loader2, Paperclip, X } from 'lucide-react'
import { useCorStore } from '../store/useCorStore'
import type { CorFile } from '../types'

export function Files({ projectId, files, onChange, single, label = 'پیوست فایل', accept }: { projectId: string; files: CorFile[]; onChange: (f: CorFile[]) => void; single?: boolean; label?: string; accept?: string }) {
  const upload = useCorStore((s) => s.upload), openFile = useCorStore((s) => s.openFile)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const add = async (list: File[]) => {
    if (input.current) input.current.value = ''
    if (!list.length) return
    setBusy(true)
    const done: CorFile[] = []
    for (const f of list) { const path = await upload(projectId, f); if (path) done.push({ path, name: f.name }) }
    setBusy(false)
    if (done.length) onChange(single ? done.slice(-1) : [...files, ...done])
  }
  return (
    <div className="cor-files">
      {files.map((f) => <span key={f.path} className="cor-file"><button type="button" onClick={() => void openFile('cor-docs', f.path)}>{f.name}</button><button type="button" aria-label={`حذف ${f.name}`} onClick={() => onChange(files.filter((x) => x.path !== f.path))}><X size={12} /></button></span>)}
      <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Paperclip size={13} />} {busy ? 'در حال بارگذاری…' : single && files.length ? 'تعویض فایل' : label}</button>
      <input ref={input} type="file" hidden multiple={!single} accept={accept} onChange={(e) => void add([...(e.target.files ?? [])])} />
    </div>
  )
}
