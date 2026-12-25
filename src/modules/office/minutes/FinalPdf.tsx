import { minutesParties } from './minutesParties'
import { useEffect, useState } from 'react'
import { Download, ExternalLink, FileLock2, Loader2, Printer, Trash2, X } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { formatJalaliFa } from '../../../lib/jalali'
import { ModalPortal } from '../../../components/common/ModalPortal'
import { useMinutesStore, type Minutes } from './useMinutesStore'
import { minutesPdfBlob, type PaperInput } from './minutesPaper'
import { markOf, registerMinutesPdf, sealedPdf, verifyUrl, type MarkOf } from '../../../lib/esign'

const fa = (s: unknown) => String(s ?? '').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])

/** everything the paper of one minutes needs (the same as its print), with the people's saved signatures */
export async function paperInputOf(m: Minutes): Promise<PaperInput> {
  const st = useMinutesStore.getState()
  const [d, sg, code] = await Promise.all([st.loadDetail(m.id), supabase.rpc('ofc_mn_signatures', { p_minutes: m.id }), markOf('ofc_minutes', m.id).catch(() => null)])
  const signatures = Object.fromEntries(((sg.data ?? []) as { user_id: string; image: string }[]).map((x) => [x.user_id, x.image]))
  return {
    m, projects: st.mProjects.filter((x) => x.minutes_id === m.id).map((x) => st.projectNames[x.project_id]).filter(Boolean),
    people: st.people.filter((p) => p.minutes_id === m.id), topics: d.topics, res: st.res.filter((r) => r.minutes_id === m.id),
    dir: st.directory, settings: st.settings, logoUrl: null, signatures, parties: await minutesParties(st.mProjects, m.id), verifyCode: code,
  }
}

/**
 * The PDF of a final minutes. With a signed version in the trust center the server writes and seals it (esign/007): nothing
 * comes from a browser. Minutes from before the trust center keep the file made here once by whoever runs the meeting.
 */
async function finalPdfUrl(m: Minutes): Promise<{ url: string; stored: boolean }> {
  let path = m.final_pdf_path ?? null
  if (!path) { const k = await markOf('ofc_minutes', m.id).catch(() => null); if (k?.document_id && k.status === 'signed') return { url: await sealedPdf(k.document_id), stored: true } }
  if (!path) {
    const blob = await minutesPdfBlob(await paperInputOf(m))
    const target = `${m.id}/final-${Date.now()}.pdf`
    const up = await supabase.storage.from('office-minutes').upload(target, blob, { contentType: 'application/pdf', upsert: false })
    if (up.error) {
      // another viewer made it a moment ago, or the server has no 017 yet: show this copy (not stored)
      const { data: row } = await supabase.from('ofc_minutes').select('final_pdf_path').eq('id', m.id).maybeSingle()
      path = (row as { final_pdf_path?: string | null } | null)?.final_pdf_path ?? null
      if (!path) return { url: URL.createObjectURL(blob), stored: false }
    } else {
      const { data, error } = await supabase.rpc('ofc_mn_set_final_pdf', { p_minutes: m.id, p_path: target })
      if (error) return { url: URL.createObjectURL(blob), stored: false }
      path = String(data)
      // the trust center records the SHA-256 of the stored file against the signed version (computed on the server)
      void registerMinutesPdf(m.id)
    }
    void useMinutesStore.getState().load()
  }
  const { data, error } = await supabase.storage.from('office-minutes').createSignedUrl(path, 3600)
  if (error || !data) throw new Error('فایل صورت‌جلسه خوانده نشد')
  return { url: data.signedUrl, stored: true }
}

/** a final minutes: «صورت‌جلسهٔ شمارهٔ … — موضوع», its fixed PDF and nothing to edit */
export function FinalPdfViewer({ m, onClose, onManage, onDeleted }: { m: Minutes; onClose: () => void; onManage?: () => void; /** set for the system admin and the executive */ onDeleted?: () => void }) {
  const [del, setDel] = useState<string | null>(null)
  const [delBusy, setDelBusy] = useState(false)
  const remove = async () => {
    if (!del?.trim()) return
    setDelBusy(true); setErr(null)
    const { error } = await supabase.rpc('ofc_mn_delete', { p_minutes: m.id, p_reason: del.trim() })
    setDelBusy(false)
    if (error) setErr(error.message); else onDeleted?.()
  }
  const [state, setState] = useState<{ url: string; stored: boolean } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [vcode, setVcode] = useState<MarkOf | null>(null)
  useEffect(() => { void markOf('ofc_minutes', m.id).then(setVcode).catch(() => setVcode(null)) }, [m.id])
  useEffect(() => {
    let live = true
    finalPdfUrl(m).then((r) => { if (live) setState(r) }).catch((e) => { if (live) setErr(e instanceof Error ? e.message : String(e)) })
    return () => { live = false }
  }, [m])
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  const name = `${m.code.replace(/[^\p{L}\p{N}-]+/gu, '-')}.pdf`
  return (
    <ModalPortal>
      <div className="mn-pdf-back" onClick={onClose} />
      <div className="mn-pdf" role="dialog" aria-modal="true" aria-label={`صورت‌جلسهٔ ${m.code}`} dir="rtl">
        <header className="mn-pdf-head">
          <span className="mn-pdf-ico" aria-hidden><FileLock2 size={18} /></span>
          <div><b>صورت‌جلسهٔ شمارهٔ {fa(m.code)}</b><small>{m.title} · {formatJalaliFa(m.held_on)} · نهایی و ابلاغ‌شده{m.finalized_at ? ` در ${formatJalaliFa(m.finalized_at.slice(0, 10))}` : ''}</small></div>
          <div className="mn-pdf-acts">
            {state && <>
              <a className="ofc-btn is-sm" href={state.url} download={name}><Download size={14} aria-hidden /> دریافت</a>
              <a className="ofc-btn is-sm" href={state.url} target="_blank" rel="noopener noreferrer"><Printer size={14} aria-hidden /> باز کردن / چاپ</a>
            </>}
            {vcode && <a className="ofc-btn is-sm is-ghost" href={verifyUrl(vcode.code, vcode)} target="_blank" rel="noopener noreferrer" title={`شناسهٔ اعتبار ${vcode.code}`}><FileLock2 size={14} aria-hidden /> بررسی اعتبار</a>}
            {onManage && <button type="button" className="ofc-btn is-sm is-ghost" onClick={onManage} title="پیگیری مصوبات و اصلاحیه"><ExternalLink size={14} aria-hidden /> مصوبات و پیگیری</button>}
            {onDeleted && <button type="button" className="ofc-btn is-sm is-danger" aria-expanded={del !== null} onClick={() => setDel((d) => (d === null ? '' : null))} title="فقط مجری طرح و مدیر سامانه"><Trash2 size={14} aria-hidden /> حذف</button>}
            <button type="button" className="ofc-x" onClick={onClose} aria-label="بستن"><X size={18} /></button>
          </div>
        </header>
        {del !== null && (
          <form className="mn-pdf-del" onSubmit={(e) => { e.preventDefault(); void remove() }}>
            <label><b>دلیل حذف</b><small>صورت‌جلسه از همهٔ فهرست‌ها برداشته می‌شود، سابقه‌اش می‌ماند و سند آن در مرکز اعتبار «باطل‌شده» ثبت می‌شود.</small>
              <input className="ofc-input" autoFocus value={del} onChange={(e) => setDel(e.target.value)} placeholder="مثلاً: صورت‌جلسهٔ آزمایشی" /></label>
            <button type="submit" className="ofc-btn is-danger" disabled={delBusy || !del.trim()}>{delBusy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Trash2 size={14} aria-hidden />} حذف قطعی</button>
            <button type="button" className="ofc-btn is-ghost" onClick={() => setDel(null)}>انصراف</button>
          </form>
        )}
        <div className="mn-pdf-body">
          {err ? <p className="ofc-err" role="alert">{err}</p>
            : !state ? <p className="mn-pdf-wait"><Loader2 size={18} className="animate-spin" aria-hidden /> {m.final_pdf_path ? 'در حال باز کردن…' : 'نسخهٔ نهایی و قفل‌شدهٔ این صورت‌جلسه یک بار ساخته می‌شود…'}</p>
            : <iframe title={`صورت‌جلسهٔ ${m.code}`} src={state.url} />}
        </div>
        {state && !state.stored && <p className="mn-pdf-note">این نسخه نمایشی است؛ نسخهٔ ثابت وقتی ذخیره می‌شود که رئیس جلسه، دبیر یا دفتر آن را باز کند.</p>}
      </div>
    </ModalPortal>
  )
}
