import { useCallback, useEffect, useState } from 'react'
import { BadgeCheck, FileDown, Loader2, Undo2, X } from 'lucide-react'
import { ModalPortal } from '../../../components/common/ModalPortal'
import { accordPdf, sealNow } from '../../../lib/esign'
import { openOnClick } from '../../../lib/openOnClick'
import { supabase } from '../../../lib/supabaseClient'
import { tehranDateTime } from '../../../lib/today'
import { Chip } from '../../finance/components/fn'
import { ACCEPT, ACCORD_FA, explainAccord, type Accord } from '../lib/accord'
import { useCorStore } from '../store/useCorStore'
import { AccordSheet } from './AccordSheet'

/** One agreement: read by the other party and accepted with a one-time code of his own, or followed by the one who sent it. */
export function AccordView({ id, onClose, onChange, gate }: { id: string; onClose: () => void; onChange: () => void; /** the page itself, before the letters open: words above the sheet */ gate?: React.ReactNode }) {
  const [a, setA] = useState<Accord | null>(null), [read, setRead] = useState(false), [ask, setAsk] = useState<null | 'refuse' | 'end'>(null), [why, setWhy] = useState(''), [busy, setBusy] = useState(''), [err, setErr] = useState('')
  const refreshWork = useCorStore((s) => s.refreshWork)
  const load = useCallback(async () => { const { data, error } = await supabase.rpc('cor_accord_open', { p_id: id }); if (error) setErr(explainAccord(error.message)); else setA(data as Accord) }, [id])
  useEffect(() => { void load() }, [load])
  const run = async (k: string, fn: string, args: Record<string, unknown>) => {
    setBusy(k); setErr('')
    const { error } = await supabase.rpc(fn, { p_id: id, ...args })
    if (error) setErr(explainAccord(error.message)); else { setAsk(null); setWhy(''); sealNow(); await Promise.all([load(), refreshWork(true)]); onChange() }
    setBusy('')
  }
  const pdf = async () => {
    const tab = openOnClick('در حال ساخت فایل…'); setBusy('pdf'); setErr('')
    try { const url = URL.createObjectURL(await accordPdf(id)); if (!tab.go(url)) setErr('مرورگر پنجرهٔ فایل را بست؛ باز شدن پنجره را برای این سایت مجاز کنید.'); setTimeout(() => URL.revokeObjectURL(url), 120_000) }
    catch { tab.cancel(); setErr('فایل ساخته نشد؛ کمی بعد دوباره بزنید.') } finally { setBusy('') }
  }
  const spin = (k: string, icon: React.ReactNode) => (busy === k ? <Loader2 size={14} className="animate-spin" aria-hidden /> : icon)
  const mine = a?.mine && a.status === 'waiting'
  const page = gate !== undefined, head = page ? gate : (
        <div className="im-modal-head"><div className="cor-chips"><div className="im-modal-title">توافق‌نامه</div>{a && <Chip tone={ACCORD_FA[a.status].tone}>{ACCORD_FA[a.status].label}</Chip>}</div><button className="im-modal-close" onClick={onClose} aria-label="بستن">✕</button></div>)
  const inner = <>{head}
        {!a ? !err && <div className="im-skeleton" style={{ height: 320, borderRadius: 12 }} /> : <>
          <AccordSheet a={{ ...a, accepted: a.status === 'accepted' || a.status === 'ended' }} />
          {a.note && <p className="cor-note" style={{ marginTop: 12 }}><b>{a.status === 'refused' ? 'علت نپذیرفتن' : 'توضیح پذیرنده'}:</b> {a.note}</p>}
          {a.ended_at && <p className="cor-note is-warn" style={{ marginTop: 12 }}><b>{ACCORD_FA[a.status].label}</b> در {tehranDateTime(a.ended_at)}: {a.end_reason}</p>}
          {!mine && a.status === 'waiting' && <p className="im-helper">{a.opened_at ? `طرف دوم متن را در ${tehranDateTime(a.opened_at)} باز کرده و هنوز پاسخی نداده است.` : 'طرف دوم هنوز متن را باز نکرده است.'}</p>}
          {ask && <div className="cor-ask"><b>{ask === 'refuse' ? 'چرا این توافق‌نامه را نمی‌پذیرید؟' : a.status === 'waiting' ? 'پس گرفتن توافق‌نامه' : 'پایان دادن به توافق‌نامه'}</b>{ask === 'end' && a.status === 'accepted' && <p className="im-helper" style={{ margin: 0 }}>نامه‌های پیش از این همچنان بر پایهٔ این توافق‌نامه می‌مانند و سند آن حذف نمی‌شود.{a.single && (a.mine ? ' دسترسی شما به مکاتبات این پروژه بسته می‌شود.' : ' مکاتبات این پروژه برای او بسته می‌شود تا دوباره امضا کند.')}</p>}
            <div className="im-field"><label htmlFor="ac-w">علت</label><textarea id="ac-w" rows={2} maxLength={1000} value={why} autoFocus onChange={(e) => setWhy(e.target.value)} /></div>
            <div className="cor-row" style={{ justifyContent: 'flex-end' }}><button className="im-btn im-btn-ghost" onClick={() => setAsk(null)}>انصراف</button><button className="im-btn im-btn-danger" disabled={!why.trim() || !!busy} onClick={() => void (ask === 'refuse' ? run('no', 'cor_accord_answer', { p_accept: false, p_note: why }) : run('end', 'cor_accord_end', { p_reason: why }))}>{spin(ask === 'refuse' ? 'no' : 'end', <X size={14} aria-hidden />)} ثبت</button></div></div>}
          {mine && !ask && <label className="cor-ac-agree"><input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} /><span>{ACCEPT}</span></label>}
        </>}
        {err && <p className="im-err" role="alert" style={{ marginTop: 10 }}>{err}</p>}
        {a && !ask && <div className="fn-form-foot">
          {(a.status === 'accepted' || a.status === 'ended') && <button className="im-btn im-btn-primary" disabled={!!busy} onClick={() => void pdf()}>{spin('pdf', <FileDown size={14} aria-hidden />)} فایل امضاشده</button>}
          {(a.status === 'accepted' || (a.status === 'waiting' && !a.mine && !a.single)) && <button className="im-btn" onClick={() => setAsk('end')}><Undo2 size={14} aria-hidden /> {a.status === 'waiting' ? 'پس گرفتن' : 'پایان دادن'}</button>}
          {mine && <><button className="im-btn" onClick={() => setAsk('refuse')}>نمی‌پذیرم</button><button className="im-btn im-btn-primary" disabled={!read || !!busy} onClick={() => void run('yes', 'cor_accord_answer', { p_accept: true, p_note: '' })}>{spin('yes', <BadgeCheck size={14} aria-hidden />)} قبول دارم؛ امضا با رمز</button></>}
        </div>}</>
  if (page) return <section className="cor-gate fn-form" aria-label={a?.title ?? 'توافق‌نامه'}>{inner}</section>
  return (
    <ModalPortal className="cor-root"><div className="im-overlay" onClick={(e) => { if (e.target === e.currentTarget && !ask && !read) onClose() }}>
      <div className="im-modal fn-form" style={{ maxWidth: 860 }} role="dialog" aria-modal="true" aria-label={a?.title ?? 'توافق‌نامه'}>{inner}</div></div></ModalPortal>
  )
}
