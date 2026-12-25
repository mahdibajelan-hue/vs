import { useState } from 'react'
import { Loader2, PenLine } from 'lucide-react'
import { ModalPortal } from '../../../components/common/ModalPortal'
import { supabase } from '../../../lib/supabaseClient'
import { sealNow } from '../../../lib/esign'
import { useAuthStore } from '../../../store/useAuthStore'
import { ACCORD_BODY, ACCORD_TITLE, explainAccord, scopeText } from '../lib/accord'
import { DEFAULT_LAYOUT, GENERAL } from '../lib/model'
import { useCorStore } from '../store/useCorStore'
import { AccordSheet } from './AccordSheet'
import { PeoplePick, useProjectPeople } from './PeoplePick'

/** A new agreement: the text, who it goes to, and the sheet as the other party will see it. Sending it is signing it. */
export function AccordForm({ projectId, project, taken, onClose, onSent }: { /** empty: every project */ projectId: string | null; project: string | null; taken: string[]; onClose: () => void; onSent: () => void }) {
  const cs = useCorStore(), me = useAuthStore((s) => s.profile), people = useProjectPeople(projectId ?? GENERAL)
  const [who, setWho] = useState<string[]>([]), [org, setOrg] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const mine = cs.people.filter((p) => p.userId === me?.id && p.signTitle).find((p) => p.projectId === projectId || p.projectId === null)
  const [x, setX] = useState({ title: ACCORD_TITLE, body: ACCORD_BODY, senderTitle: mine?.signTitle || cs.names.get(me?.id ?? '')?.title || '', senderOrg: (cs.templates.find((t) => t.isDefault)?.layout ?? DEFAULT_LAYOUT).company })
  const first = people.find((p) => p.id === who[0])
  const send = async () => {
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('cor_accord_send', { p_project: projectId, p_users: who, p: { title: x.title, body: x.body, sender_title: x.senderTitle, sender_org: x.senderOrg, party_org: org } })
    setBusy(false); if (error) setErr(explainAccord(error.message)); else { sealNow(); onSent() }
  }
  return (
    <ModalPortal className="cor-root"><div className="im-overlay"><div className="im-modal fn-form cor-wide" role="dialog" aria-modal="true" aria-label="توافق‌نامهٔ جدید">
      <div className="im-modal-head"><div className="im-modal-title">توافق‌نامهٔ جدید</div><button className="im-modal-close" onClick={onClose} aria-label="بستن">✕</button></div>
      <div className="cor-split">
        <div className="cor-form">
          <fieldset className="cor-set cor-serve"><legend>طرف دوم (گیرنده)</legend>
            <PeoplePick list={people.filter((p) => p.id !== me?.id && !taken.includes(p.id))} value={who} onChange={setWho} />
            <div className="im-field"><label htmlFor="af-o">شرکت یا سازمان گیرنده</label><input id="af-o" value={org} maxLength={200} onChange={(e) => setOrg(e.target.value)} /><span className="im-helper">{who.length > 1 ? 'برای هر شخص یک توافق‌نامهٔ جدا ساخته می‌شود؛ این نام روی همهٔ آن‌ها می‌آید.' : 'اگر خالی بماند، نام ثبت‌شده در حساب کاربری او می‌آید.'}</span></div>
          </fieldset>
          <fieldset className="cor-set"><legend>طرف اول (شما)</legend><div className="fn-form-grid"><div className="im-field"><label htmlFor="af-so">شرکت</label><input id="af-so" value={x.senderOrg} onChange={(e) => setX({ ...x, senderOrg: e.target.value })} /></div><div className="im-field"><label htmlFor="af-st">سمت شما</label><input id="af-st" value={x.senderTitle} onChange={(e) => setX({ ...x, senderTitle: e.target.value })} /></div></div></fieldset>
          <div className="im-field"><label htmlFor="af-t">عنوان</label><input id="af-t" value={x.title} maxLength={200} onChange={(e) => setX({ ...x, title: e.target.value })} /></div>
          <div className="im-field"><label htmlFor="af-b">متن</label><textarea id="af-b" rows={14} value={x.body} style={{ lineHeight: 2 }} onChange={(e) => setX({ ...x, body: e.target.value })} /><span className="im-helper">دامنه: {scopeText(project)}. پیش از نخستین ارسال، متن را واحد حقوقی ببیند؛ به‌ویژه بند ۲ (سه روز کاری). پس از امضا متن قابل تغییر نیست.</span></div>
        </div>
        <div className="cor-ac-view"><AccordSheet a={{ title: x.title, body: x.body, project, sender_name: me?.fullName ?? '', sender_title: x.senderTitle, sender_org: x.senderOrg, party_name: first ? first.name + (who.length > 1 ? ` و ${(who.length - 1).toLocaleString('fa-IR')} نفر دیگر` : '') : '', party_title: who.length === 1 ? first?.title ?? '' : '', party_org: org }} /></div>
      </div>
      {err && <p className="im-err" role="alert">{err}</p>}
      <div className="fn-form-foot"><span className="im-helper">با ارسال، توافق‌نامه را با رمز یک‌بارمصرف خود امضا می‌کنید.</span><button className="im-btn im-btn-ghost" onClick={onClose}>انصراف</button><button className="im-btn im-btn-primary" disabled={busy || !who.length || !x.title.trim() || !x.senderOrg.trim() || x.body.trim().length < 100} onClick={() => void send()}>{busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <PenLine size={14} aria-hidden />} امضا و ارسال</button></div>
    </div></div></ModalPortal>
  )
}
