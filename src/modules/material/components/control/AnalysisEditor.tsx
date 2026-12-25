import { useDeferredValue, useMemo, useState } from 'react'
import { Loader2, Send, X } from 'lucide-react'
import { JalaliDateInput } from '../../../../components/common/JalaliDateInput'
import { ModalPortal } from '../../../../components/common/ModalPortal'
import { todayTehran } from '../../../../lib/today'
import { useAuthStore } from '../../../../store/useAuthStore'
import { analysisHtml, analysisPdf, pdfPages, type PaperCtx } from '../../lib/control/formPapers'
import { ANALYSIS_LIMIT, INSPECTION_RESULT_FA, VERDICT_FA } from '../../lib/control/thirdParty'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import type { Inspection, InspectionAnalysis, InspectionVerdict } from '../../types'
import { DocLinks } from './DocFiles'
import { fa } from './common'

const PARTS: [keyof typeof ANALYSIS_LIMIT, string, string, number][] = [
  ['summary', 'خلاصه *', 'چه چیزی، کی و کجا بازرسی شد و نتیجه چه بود', 3], ['findings', 'یافته‌ها و عدم انطباق‌ها', 'ایرادها، شدت آن‌ها و مدرک ناقص', 4],
  ['risks', 'اثر بر کیفیت، زمان و هزینه', 'اگر ایراد بماند چه می‌شود؛ اثر بر تاریخ تحویل', 2], ['advice', 'پیشنهاد به کارفرما *', 'اقدام لازم، مسئول و مهلت', 3],
]
/** The consultant's one page about a report of the inspector, beside the paper as it will be sent. */
export function AnalysisEditor({ projectId, i, ctx, no, onClose }: { projectId: string; i: Inspection; ctx: PaperCtx; no: string; onClose: () => void }) {
  const cs = useMaterialControlStore(), me = useAuthStore((s) => s.profile?.fullName ?? '')
  const [num, setNum] = useState(no)
  const [on, setOn] = useState(i.analysisOn ?? todayTehran())
  const [a, setA] = useState<InspectionAnalysis>({ ...i.analysis, signer: i.analysis.signer || me })
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [err, setErr] = useState('')
  const put = (p: Partial<InspectionAnalysis>) => { setErr(''); setDirty(true); setA((x) => ({ ...x, ...p })) }
  const draft = useDeferredValue(useMemo<Inspection>(() => ({ ...i, analysis: a, analysisNo: num, analysisOn: on }), [i, a, num, on]))
  const html = useMemo(() => analysisHtml(draft, ctx), [draft, ctx.project, ctx.parties]) // eslint-disable-line react-hooks/exhaustive-deps
  const over = PARTS.filter(([k]) => a[k].length > ANALYSIS_LIMIT[k])
  const missing = [!num.trim() && 'شماره', !a.summary.trim() && 'خلاصه', !a.advice.trim() && 'پیشنهاد', !a.verdict && 'نتیجهٔ پیشنهادی', !a.signer.trim() && 'تهیه‌کننده'].filter(Boolean)
  const send = async () => {
    setBusy(true); setErr('')
    try {
      const pdf = await analysisPdf({ ...i, analysis: a, analysisNo: num.trim(), analysisOn: on }, ctx)
      if (await pdfPages(pdf) > 1) return setErr('گزارش از یک صفحه بیشتر شد؛ متن را کوتاه‌تر کنید.')
      const file = await cs.uploadDoc(projectId, new File([pdf], `${num.trim().replace(/[^\w.-]+/g, '-')}.pdf`, { type: 'application/pdf' }))
      if (file && await cs.inspectionStep(i.id, 'analyse', { analysis_no: num.trim(), analysis_on: on, analysis: a, file })) onClose()
    } catch { setErr('فایل PDF ساخته نشد؛ دوباره تلاش کنید.') } finally { setBusy(false) }
  }
  const close = () => { if (!dirty || window.confirm('متن ذخیره‌نشدهٔ گزارش از بین می‌رود. بسته شود؟')) onClose() }
  return (
    <ModalPortal>
      <div className="im-overlay">
        <div className="im-modal fn-form" style={{ maxWidth: 1240 }} role="dialog" aria-modal="true" aria-label="گزارش تحلیلی بازرسی">
          <div className="im-modal-head"><div><div className="im-modal-title">گزارش تحلیلی یک‌صفحه‌ای — {i.reqNo}</div><p className="im-helper" style={{ margin: 0 }}>نتیجهٔ بازرس: {i.result ? INSPECTION_RESULT_FA[i.result].label : '—'} <DocLinks files={i.reportFiles} /></p></div><button className="im-modal-close" onClick={close} aria-label="بستن"><X size={16} /></button></div>
          <div className="mt-letter">
            <div style={{ display: 'grid', gap: 12 }}>
              <div className="fn-form-grid"><div className="im-field"><label htmlFor="an-no">شمارهٔ گزارش</label><input id="an-no" value={num} onChange={(e) => { setDirty(true); setNum(e.target.value) }} /></div><div className="im-field"><label>تاریخ</label><JalaliDateInput value={on} onChange={(v) => setOn(v || todayTehran())} /></div></div>
              {i.reportNote && <p className="im-helper" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>خلاصهٔ گزارش بازرس: {i.reportNote}</p>}
              {PARTS.map(([k, l, hint, rows]) => <div className="im-field" key={k}><label htmlFor={`an-${k}`}>{l}</label><textarea id={`an-${k}`} rows={rows} placeholder={hint} value={a[k]} onChange={(e) => put({ [k]: e.target.value })} aria-invalid={a[k].length > ANALYSIS_LIMIT[k] || undefined} /><p className="im-helper" style={{ margin: '3px 0 0', color: a[k].length > ANALYSIS_LIMIT[k] ? 'var(--im-coral)' : undefined }}>{fa(a[k].length)} از {fa(ANALYSIS_LIMIT[k])} نویسه</p></div>)}
              <div className="fn-form-grid">
                <div className="im-field"><label htmlFor="an-v">نتیجهٔ پیشنهادی *</label><select id="an-v" value={a.verdict} onChange={(e) => put({ verdict: e.target.value as InspectionVerdict | '' })}><option value="">انتخاب کنید</option>{Object.entries(VERDICT_FA).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</select></div>
                <div className="im-field"><label htmlFor="an-s">تهیه‌کننده *</label><input id="an-s" value={a.signer} onChange={(e) => put({ signer: e.target.value })} /></div>
                <div className="im-field"><label htmlFor="an-t">سمت</label><input id="an-t" value={a.signerTitle} onChange={(e) => put({ signerTitle: e.target.value })} /></div>
              </div>
            </div>
            <iframe title="پیش‌نمایش گزارش" srcDoc={html} />
          </div>
          {err && <div className="im-err" role="alert">{err}</div>}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 14, flexWrap: 'wrap' }}>
            <button className="im-btn im-btn-primary" disabled={busy || missing.length > 0 || over.length > 0} onClick={() => void send()}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} ارسال به کارفرما</button>
            <span className="im-helper">{over.length ? `برای ماندن در یک صفحه، «${over.map(([, l]) => l.replace(' *', '')).join('، ')}» را کوتاه کنید.` : missing.length ? `مانده: ${missing.join('، ')}` : 'نسخهٔ PDF در بایگانی گزارش‌ها می‌ماند.'}</span>
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
