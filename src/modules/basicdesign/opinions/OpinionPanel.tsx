import { useState } from 'react'
import { MessageCirclePlus, Paperclip } from 'lucide-react'
import { fa } from '../../execution/components/common'
import { jalaliText } from '../../execution/lib/periods'
import type { EngDocRow } from '../../execution/epcTypes'
import { FilePick } from '../FilePick'
import { useOpenFile } from '../BdDocCycle'
import { useBdStore } from '../useBdStore'
import { useOpinions, type Opinion } from './useOpinions'

const STATE = { new: ['منتظر مشاور نظارت', '#b45309'], taken: ['به کامنت مشاور نظارت تبدیل شد', '#0d9488'], answered: ['پاسخ داده شد', '#16a34a'] } as const

/** «نظر کارفرما» of one document: written by the employer now and then, handled by the supervision consultant; the circulation does not wait for it */
export function OpinionPanel({ doc, cycleId, page = null }: { doc: EngDocRow; /** the submission in view; the last one otherwise */ cycleId?: string; page?: number | null }) {
  const { mayAdd, mayAnswer, list, add } = useOpinions(), upload = useBdStore((s) => s.upload)
  const cycle = doc.cycles.find((c) => c.id === cycleId) ?? [...doc.cycles].filter((c) => c.result !== 'withdrawn').sort((a, b) => b.seq - a.seq)[0]
  const rows = list.filter((o) => o.doc_id === doc.id)
  const [open, setOpen] = useState(false), [body, setBody] = useState(''), [onPage, setOnPage] = useState(false), [file, setFile] = useState<File | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  if (!rows.length && !mayAdd) return null
  const send = async () => {
    if (!cycle) return
    setBusy(true); setErr('')
    let at: { path: string } | null = null
    if (file) { const u = await upload(doc.projectId, file); if ('error' in u) { setErr(u.error); setBusy(false); return } at = u }
    const e = await add({ cycleId: cycle.id, body, page: onPage ? page : null, path: at?.path, name: at ? file!.name : undefined })
    setBusy(false); if (e) { setErr(e); return }
    setBody(''); setFile(null); setOpen(false)
  }
  return (
    <section className="bd-op" aria-label="نظر کارفرما">
      <header><b>نظر کارفرما</b>{rows.length > 0 && <em>{fa(rows.length)}</em>}
        {mayAdd && cycle && !open && <button type="button" className="im-btn im-btn-sm" onClick={() => setOpen(true)}><MessageCirclePlus size={13} aria-hidden /> ثبت نظر</button>}</header>
      <p className="bd-op-note">{!cycle ? 'پس از نخستین ارسال مدرک می‌توان نظر داد.' : mayAnswer && !mayAdd ? 'گردش مدرک منتظر این نظرها نمی‌ماند. هر نظر را پاسخ دهید یا به کامنت خود تبدیل کنید.' : 'این نظر موردی است و گردش مدرک را متوقف نمی‌کند. مشاور نظارت به آن پاسخ می‌دهد یا آن را به کامنت خود تبدیل می‌کند.'}</p>
      {open && cycle && <div className="bd-op-form">
        <textarea autoFocus dir="auto" rows={3} value={body} onChange={(e) => setBody(e.target.value)} aria-label="متن نظر" placeholder={`نظر دربارهٔ Rev ${cycle.rev || '—'}`} />
        <div className="bd-row"><FilePick file={file} label="پیوست نظر" onPick={setFile} />{page != null && <label className="bd-check"><input type="checkbox" checked={onPage} onChange={(e) => setOnPage(e.target.checked)} /> دربارهٔ صفحهٔ {fa(page)}</label>}<span style={{ flex: 1 }} />
          <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => setOpen(false)}>انصراف</button><button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={busy || body.trim().length < 3} onClick={() => void send()}>{busy ? 'در حال ثبت…' : 'ثبت نظر'}</button></div>
      </div>}
      {err && <p className="ex-bad" role="alert">{err}</p>}
      {rows.length > 0 && <ul>{rows.map((o) => <One key={o.id} o={o} />)}</ul>}
    </section>
  )
}

function One({ o }: { o: Opinion }) {
  const { mayAnswer, act } = useOpinions(), file = useOpenFile(), reload = useBdStore((s) => s.load), projectId = useBdStore((s) => s.projectId)
  const [form, setForm] = useState<'take' | 'answer' | null>(null), [text, setText] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const run = async (a: 'take' | 'answer' | 'delete') => { setBusy(true); setErr(''); const e = await act(o.id, a, text.trim()); setBusy(false); if (e) { setErr(e); return } setForm(null); if (a === 'take' && projectId) void reload(projectId) }
  const [label, color] = STATE[o.state]
  return (
    <li data-rec={o.id}>
      <div className="bd-op-h"><b><bdi>{o.by_name}</bdi></b><small>{jalaliText(o.at.slice(0, 10))} · <bdi>Rev {o.rev || '—'}</bdi>{o.page != null && ` · صفحهٔ ${fa(o.page)}`}</small><span style={{ color }}>{label}</span></div>
      <p dir="auto">{o.body}</p>
      {o.file_path && <button type="button" className="im-btn im-btn-sm" onClick={() => void file(o.file_path!)}><Paperclip size={12} aria-hidden /> <bdi>{o.file_name || 'پیوست'}</bdi></button>}
      {o.reply && <blockquote dir="auto"><small><bdi>{o.reply_name}</bdi>:</small> {o.reply}</blockquote>}
      {o.state === 'new' && !form && (mayAnswer || o.mine) && <div className="bd-row">
        {mayAnswer && <><button type="button" className="im-btn im-btn-sm im-btn-primary" onClick={() => setForm('answer')}>پاسخ</button><button type="button" className="im-btn im-btn-sm" onClick={() => setForm('take')}>تبدیل به کامنت</button></>}
        {o.mine && <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => { if (window.confirm('این نظر حذف شود؟')) void run('delete') }}>حذف</button>}</div>}
      {form && <div className="bd-op-form"><textarea autoFocus dir="auto" rows={2} value={text} onChange={(e) => setText(e.target.value)} aria-label={form === 'take' ? 'توضیح افزوده به کامنت' : 'پاسخ به کارفرما'} placeholder={form === 'take' ? 'توضیح مشاور نظارت که به متن کامنت افزوده می‌شود (اختیاری)' : 'پاسخ به کارفرما'} />
        <div className="bd-row"><span style={{ flex: 1 }} /><button type="button" className="im-btn im-btn-sm" onClick={() => setForm(null)}>انصراف</button><button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={busy || (form === 'answer' && text.trim().length < 3)} onClick={() => void run(form)}>{form === 'take' ? 'ثبت به‌عنوان کامنت' : 'ثبت پاسخ'}</button></div></div>}
      {err && <p className="ex-bad" role="alert">{err}</p>}
    </li>
  )
}
