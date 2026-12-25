import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { ModalPortal } from '../../../components/common/ModalPortal'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { todayTehran } from '../../../lib/today'
import { useCorStore } from '../store/useCorStore'
import { missing } from '../lib/model'
import type { CorLetter, LetterDraft, LetterText } from '../types'
import { Files } from './Files'
import { LetterRef } from './LetterRef'

/** A received letter: its scan, who sent it, and the letter of ours it answers. */
export function IncomingForm({ projectId, letter, text, replyTo, theirNo = '', onClose }: { projectId: string; letter: CorLetter | null; text: LetterText | null; replyTo?: CorLetter | null; theirNo?: string; onClose: (registered?: string) => void }) {
  const cs = useCorStore()
  const [l, setL] = useState<LetterDraft>(() => letter && text ? { ...letter, ...text } : { dir: 'in', letterDate: todayTehran(), toHonor: '', toName: '', toTitle: '', toOrg: '', fromName: replyTo?.toName ?? '', fromTitle: replyTo?.toTitle ?? '', fromOrg: replyTo?.toOrg ?? '', subject: replyTo ? `پاسخ: ${replyTo.subject}` : '', body: '', cc: '', attachNote: '', attachments: [], templateId: null, signerId: null, secret: false, urgent: false, replyBy: null, replyTo: replyTo?.id ?? null, follows: null, theirNo, theirDate: null, filePath: null })
  const [name, setName] = useState('نامه')
  const [id, setId] = useState(letter?.id ?? null)
  const [busy, setBusy] = useState(''), [dirty, setDirty] = useState(false)
  const put = (p: Partial<LetterDraft>) => { setDirty(true); setL((x) => ({ ...x, ...p })) }
  const lack = missing(l)
  const orgs = [...new Set(cs.letters.flatMap((x) => [x.fromOrg, x.toOrg]).filter(Boolean))]
  const run = async (register: boolean) => {
    setBusy(register ? 'reg' : 'save')
    const x = await cs.save(projectId, id, l)
    if (x) { setId(x); setDirty(false); if (!register) onClose(); else if (await cs.step(x, 'register')) onClose(x) }
    setBusy('')
  }
  const close = () => { if (!dirty || window.confirm('نامهٔ ثبت‌نشده از بین می‌رود. بسته شود؟')) onClose() }
  return (
    <ModalPortal className="cor-root">
      <div className="im-overlay">
        <div className="im-modal fn-form" style={{ maxWidth: 780 }} role="dialog" aria-modal="true" aria-label="نامهٔ وارده">
          <div className="im-modal-head"><div><div className="im-modal-title">ثبت نامهٔ وارده</div><p className="im-helper" style={{ margin: 0 }}>شمارهٔ ثبت خودکار داده می‌شود. پس از ثبت می‌توانید نامه را ارجاع دهید.</p></div><button className="im-modal-close" onClick={close} aria-label="بستن">✕</button></div>
          <div className="cor-form">
            <div className="im-field"><label>فایل نامه</label><Files projectId={projectId} single label="انتخاب اسکن یا PDF" accept=".pdf,image/*" files={l.filePath ? [{ path: l.filePath, name }] : []} onChange={(f) => { if (f[0]) setName(f[0].name); put({ filePath: f[0]?.path ?? null }) }} /></div>
            <div className="fn-form-grid">
              <div className="im-field"><label htmlFor="ci-o">سازمان فرستنده</label><input id="ci-o" list="ci-orgs" value={l.fromOrg} onChange={(e) => put({ fromOrg: e.target.value })} /><datalist id="ci-orgs">{orgs.map((o) => <option key={o} value={o} />)}</datalist></div>
              <div className="im-field"><label htmlFor="ci-n">امضاکنندهٔ نامه</label><input id="ci-n" value={l.fromName} onChange={(e) => put({ fromName: e.target.value })} /></div>
              <div className="im-field"><label htmlFor="ci-no">شمارهٔ نامهٔ فرستنده</label><input id="ci-no" value={l.theirNo} onChange={(e) => put({ theirNo: e.target.value })} /></div>
              <div className="im-field"><label>تاریخ نامهٔ فرستنده</label><JalaliDateInput value={l.theirDate ?? ''} onChange={(v) => put({ theirDate: v || null })} /></div>
              <div className="im-field"><label>تاریخ دریافت</label><JalaliDateInput value={l.letterDate ?? ''} onChange={(v) => put({ letterDate: v || null })} /></div>
              <LetterRef label="پاسخ به نامهٔ ما" projectId={projectId} dir="out" value={l.replyTo} onChange={(x) => put({ replyTo: x })} />
            </div>
            <div className="im-field"><label htmlFor="ci-s">موضوع</label><input id="ci-s" value={l.subject} onChange={(e) => put({ subject: e.target.value })} /></div>
            <div className="im-field"><label htmlFor="ci-b">خلاصه</label><textarea id="ci-b" rows={3} value={l.body} onChange={(e) => put({ body: e.target.value })} /></div>
            <Files projectId={projectId} files={l.attachments} onChange={(attachments) => put({ attachments })} />
            <div className="cor-checks"><label><input type="checkbox" checked={l.urgent} onChange={(e) => put({ urgent: e.target.checked })} /> فوری</label><label><input type="checkbox" checked={l.secret} onChange={(e) => put({ secret: e.target.checked })} /> محرمانه</label></div>
          </div>
          <div className="fn-form-foot">
            {lack.length > 0 && <span className="im-helper" style={{ margin: 0, marginInlineEnd: 'auto' }}>لازم است: {lack.join('، ')}</span>}
            <button className="im-btn" disabled={!!busy} onClick={() => void run(false)}>{busy === 'save' && <Loader2 size={13} className="animate-spin" />} ذخیرهٔ موقت</button>
            <button className="im-btn im-btn-primary" disabled={!!busy || lack.length > 0} onClick={() => void run(true)}>{busy === 'reg' && <Loader2 size={13} className="animate-spin" />} ثبت نامه</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
