import { useEffect, useRef, useState } from 'react'
import { Copy, FileText, Loader2, Paperclip, X } from 'lucide-react'
import { downloadWord, paperPdfBlob } from '../../office/lib/paperShell'
import { useCorStore } from '../store/useCorStore'
import { askEditor } from '../lib/corAi'
import { englishHtml } from '../lib/letterPaper'
import { figureGap } from '../lib/proof'
import type { CorFile, Layout } from '../types'

export const ENGLISH_FILE = 'English translation.pdf'
/** The English of the letter, for a foreign party: read and corrected here, then kept with the letter as an attachment. The Persian letter stays the one that is signed. */
export function English({ projectId, subject, to, body, layout, onAttach, onClose }: { projectId: string; subject: string; to: string; body: string; layout: Layout; onAttach: (f: CorFile) => void; onClose: () => void }) {
  const cs = useCorStore(), of = useRef({ subject, body })
  const [x, setX] = useState<{ subject: string; to: string; text: string } | 'loading' | 'failed'>('loading'), [busy, setBusy] = useState(false), [said, setSaid] = useState(''), [n, setN] = useState(0)
  useEffect(() => {
    let on = true
    of.current = { subject, body }; setX('loading')
    void askEditor<{ subject: string; to: string; text: string }>('english', projectId, { subject, body, to, terms: cs.terms ?? [] }).then((r) => { if (on) setX(r?.text ? r : 'failed') })
    return () => { on = false }
  }, [n]) // eslint-disable-line react-hooks/exhaustive-deps
  const ready = typeof x === 'object' ? x : null, gap = ready && figureGap(`${of.current.subject}\n${of.current.body}`, `${ready.subject}\n${ready.text}`), old = of.current.body !== body || of.current.subject !== subject
  const attach = async () => {
    if (!ready) return
    setBusy(true)
    try { const pdf = await paperPdfBlob(englishHtml(ready, layout, 'pdf'), { title: 'English translation', subject: ready.subject }), path = await cs.upload(projectId, new File([pdf], ENGLISH_FILE, { type: 'application/pdf' })); if (path) { onAttach({ path, name: ENGLISH_FILE }); setSaid('به پیوست‌های نامه افزوده شد.') } }
    catch { setSaid('ساخت فایل انجام نشد؛ دوباره امتحان کنید.') } finally { setBusy(false) }
  }
  const edit = (p: Partial<{ subject: string; to: string; text: string }>) => { setSaid(''); if (ready) setX({ ...ready, ...p }) }
  return (
    <section className="cor-rev" aria-label="نسخهٔ انگلیسی نامه">
      <header><b>{x === 'loading' ? 'در حال ترجمه…' : x === 'failed' ? 'ترجمه انجام نشد' : 'نسخهٔ انگلیسی'}</b>{x === 'loading' && <Loader2 size={15} className="animate-spin" aria-hidden />}{(x === 'failed' || (ready && old)) && <button type="button" className="im-btn im-btn-sm" onClick={() => setN(n + 1)}>{ready ? 'ترجمهٔ متن تازه' : 'تلاش دوباره'}</button>}<button type="button" className="cor-x" aria-label="بستن نسخهٔ انگلیسی" onClick={onClose}><X size={15} aria-hidden /></button></header>
      {x === 'failed' && <p className="im-helper">سرویس هوش مصنوعی پاسخ نداد؛ کمی بعد دوباره امتحان کنید.</p>}
      {ready && <>
        <div className="im-field"><label htmlFor="en-t">گیرنده</label><textarea id="en-t" dir="ltr" rows={2} value={ready.to} onChange={(e) => edit({ to: e.target.value })} /></div>
        <div className="im-field"><label htmlFor="en-s">موضوع</label><input id="en-s" dir="ltr" value={ready.subject} onChange={(e) => edit({ subject: e.target.value })} /></div>
        <div className="im-field"><label htmlFor="en-b">متن</label><textarea id="en-b" dir="ltr" rows={9} value={ready.text} onChange={(e) => edit({ text: e.target.value })} /></div>
        {old && <p className="cor-note is-warn">متن فارسی پس از این ترجمه تغییر کرده است.</p>}
        {gap && gap.lost.length + gap.added.length > 0 && <p className="cor-note is-warn">عددها با متن فارسی یکی نیست. {gap.lost.length > 0 && <>در ترجمه نیست: <bdi dir="ltr">{gap.lost.join(' , ')}</bdi>. </>}{gap.added.length > 0 && <>در متن فارسی نیست: <bdi dir="ltr">{gap.added.join(' , ')}</bdi>.</>}</p>}
        <p className="im-helper">پیش از فرستادن بخوانید. روی برگه نوشته می‌شود که نامهٔ فارسیِ امضاشده ملاک است.</p>
        <div className="cor-row"><button type="button" className="im-btn im-btn-primary" disabled={busy} onClick={() => void attach()}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Paperclip size={13} />} پیوست به نامه</button>
          <button type="button" className="im-btn" onClick={() => downloadWord(englishHtml(ready, layout, 'word'), 'English translation')}><FileText size={13} /> Word</button>
          <button type="button" className="im-btn" onClick={() => void navigator.clipboard.writeText(`${ready.to}\n\nSubject: ${ready.subject}\n\n${ready.text}`).then(() => setSaid('کپی شد.'), () => setSaid('کپی نشد؛ متن را انتخاب و کپی کنید.'))}><Copy size={13} /> کپی</button>{said && <span className="im-helper" role="status" style={{ margin: 0 }}>{said}</span>}</div>
      </>}
    </section>
  )
}
