import { useCallback, useEffect, useState } from 'react'
import { Loader2, Pencil } from 'lucide-react'
import { ModalPortal } from '../../../components/common/ModalPortal'
import { supabase } from '../../../lib/supabaseClient'
import { useAuthStore } from '../../../store/useAuthStore'
import { Chip, Section } from '../../finance/components/fn'
import { ACCORD_BODY, ACCORD_TITLE, explainAccord, type AccordText } from '../lib/accord'
import { DEFAULT_LAYOUT } from '../lib/model'
import { useCorStore } from '../store/useCorStore'
import { AccordSheet } from './AccordSheet'

interface Look { text: AccordText | null; pending: { user: string; name: string; title: string; project_id: string; project: string }[] }
/** The standing text (system admin): what is put before the project managers of contractors and consultants, whether it is on, and who has not signed yet. */
export function AccordTextCard({ stamp }: { /** the list was read again */ stamp: unknown }) {
  const [x, setX] = useState<Look | null>(null), [t, setT] = useState<AccordText | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const me = useAuthStore((s) => s.profile), cs = useCorStore()
  const load = useCallback(async () => { const { data, error } = await supabase.rpc('cor_accord_text_look'); if (!error) setX(data as Look) }, [])
  useEffect(() => { void load() }, [load, stamp])
  if (!x) return null
  const on = !!x.text?.active, first = (): AccordText => ({ active: true, title: ACCORD_TITLE, body: ACCORD_BODY, owner_title: cs.people.find((p) => p.userId === me?.id && p.signTitle)?.signTitle || cs.names.get(me?.id ?? '')?.title || '', org: (cs.templates.find((k) => k.isDefault)?.layout ?? DEFAULT_LAYOUT).company })
  const save = async (v: AccordText) => { setBusy(true); setErr(''); const { error } = await supabase.rpc('cor_accord_text_save', { p: v }); setBusy(false); if (error) { setErr(explainAccord(error.message)); return } setT(null); await load() }
  return (
    <Section title={<>امضا پیش از ورود به مکاتبات {on ? <Chip tone="good">روشن</Chip> : <Chip>خاموش</Chip>}</>} hint="مدیر پروژهٔ پیمانکار، مشاور و مشاور طراح، در نخستین ورود به مکاتبات پروژهٔ خود این متن را می‌بیند و تا آن را با رمز خود امضا نکند، هیچ نامه‌ای برایش باز نمی‌شود. برای دیگران، در «تنظیمات ← افراد مجاز» تعیین کنید."
      action={<span className="cor-row">{on && <button className="im-btn im-btn-sm" disabled={busy} onClick={() => { if (window.confirm('خاموش شود؟ کسانی که امضا نکرده‌اند، بدون امضا به مکاتبات دسترسی پیدا می‌کنند.')) void save({ ...x.text!, active: false }) }}>خاموش کردن</button>}<button className="im-btn im-btn-primary im-btn-sm" onClick={() => setT(x.text ? { ...x.text, active: true } : first())}><Pencil size={13} aria-hidden /> {on ? 'ویرایش متن' : 'دیدن متن و روشن کردن'}</button></span>}>
      {on && (x.pending.length ? <><p className="im-helper" style={{ marginTop: 0 }}>هنوز امضا نکرده‌اند و مکاتبات برایشان بسته است:</p><ul className="cor-people">{x.pending.map((p) => <li key={p.user + p.project_id}><span><b>{p.name}</b><small>{[p.title, p.project].filter(Boolean).join(' · ')}</small></span><Chip tone="warn">منتظر امضا</Chip></li>)}</ul></> : <p className="im-helper" style={{ margin: 0 }}>کسی منتظر امضا نیست.</p>)}
      {!on && <p className="im-helper" style={{ margin: 0 }}>تا روشن نشود، از کسی امضا خواسته نمی‌شود.</p>}
      {err && !t && <p className="im-err" role="alert">{err}</p>}
      {t && <ModalPortal className="cor-root"><div className="im-overlay"><div className="im-modal fn-form cor-wide" role="dialog" aria-modal="true" aria-label="متن توافق‌نامه">
        <div className="im-modal-head"><div className="im-modal-title">متن توافق‌نامه</div><button className="im-modal-close" onClick={() => setT(null)} aria-label="بستن">✕</button></div>
        <div className="cor-split">
          <div className="cor-form">
            <div className="im-field"><label htmlFor="at-t">عنوان</label><input id="at-t" value={t.title} maxLength={200} onChange={(e) => setT({ ...t, title: e.target.value })} /></div>
            <div className="fn-form-grid"><div className="im-field"><label htmlFor="at-o">شرکت کارفرما</label><input id="at-o" value={t.org} onChange={(e) => setT({ ...t, org: e.target.value })} /></div><div className="im-field"><label htmlFor="at-p">سمت شما</label><input id="at-p" value={t.owner_title} onChange={(e) => setT({ ...t, owner_title: e.target.value })} /></div></div>
            <div className="im-field"><label htmlFor="at-b">متن</label><textarea id="at-b" rows={18} value={t.body} style={{ lineHeight: 2 }} onChange={(e) => setT({ ...t, body: e.target.value })} /><span className="im-helper">پیش از روشن کردن، متن را واحد حقوقی ببیند؛ به‌ویژه بند ۲ (سه روز کاری). تغییر متن، امضاهای پیشین را عوض نمی‌کند.</span></div>
          </div>
          <div className="cor-ac-view"><AccordSheet a={{ single: true, title: t.title, body: t.body, project: 'نام پروژه', sender_name: me?.fullName ?? '', sender_title: t.owner_title, sender_org: t.org, party_name: 'نام پذیرنده', party_title: 'مدیر پروژه', party_org: 'شرکت پذیرنده' }} /></div>
        </div>
        {err && <p className="im-err" role="alert">{err}</p>}
        <div className="fn-form-foot"><span className="im-helper">توافق‌نامه‌های امضاشده به کارتابل شما ({me?.fullName}) می‌آیند.</span><button className="im-btn im-btn-ghost" onClick={() => setT(null)}>انصراف</button><button className="im-btn im-btn-primary" disabled={busy || !t.title.trim() || !t.org.trim() || t.body.trim().length < 100} onClick={() => void save({ ...t, active: true })}>{busy && <Loader2 size={14} className="animate-spin" aria-hidden />} {on ? 'ذخیره' : 'ذخیره و روشن کردن'}</button></div>
      </div></div></ModalPortal>}
    </Section>
  )
}
