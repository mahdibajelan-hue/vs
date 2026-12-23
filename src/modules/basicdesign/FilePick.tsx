import { Paperclip } from 'lucide-react'
export function FilePick({ file, label, accept, name, onPick }: { file: File | null; label: string; accept?: string; /** a file already in place */ name?: string; onPick: (f: File | null) => void }) {
  const t = file?.name ?? name
  return <label className={`im-btn im-btn-sm bd-file${t ? ' on' : ''}`} title={t}><Paperclip size={12} aria-hidden /><span dir="auto">{t || 'انتخاب فایل'}</span><input type="file" accept={accept} aria-label={label} onChange={(e) => { onPick(e.target.files?.[0] ?? null); e.target.value = '' }} /></label>
}
