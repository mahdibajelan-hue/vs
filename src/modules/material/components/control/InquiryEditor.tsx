import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { FileText, Loader2, Printer } from 'lucide-react'
import { ModalPortal } from '../../../../components/common/ModalPortal'
import { JalaliDateInput } from '../../../../components/common/JalaliDateInput'
import { openPrintDocument } from '../../../../lib/printWindow'
import { loadMySignature } from '../../../../lib/userSignature'
import { letterUrl } from '../../../correspondence/lib/letterPaper'
import { useCorStore } from '../../../correspondence/store/useCorStore'
import { useAuthStore } from '../../../../store/useAuthStore'
import { downloadWord, paperPdfBlob } from '../../../office/lib/paperShell'
import { fmtD } from '../../../finance/components/fn'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { inquiryHtml } from '../../lib/control/letterPaper'
import { suggestInquiry, type InquiryRow } from '../../lib/control/inquiry'
import { goodsText } from '../../lib/control/employer'
import type { Inquiry } from '../../types'
import { DecInput } from './DecInput'
import { DocFiles } from './DocFiles'
import { fa } from './common'

type Draft = Pick<Inquiry, 'letterNo' | 'letterDate' | 'recipient' | 'cc' | 'subject' | 'body' | 'terms' | 'signerName' | 'signerTitle' | 'replyBy' | 'attachments'>
/** One letter to the employer's goods department asking what its stores have. After it is sent it does not change. */
export function InquiryEditor({ projectId, project, today, inquiry, rows, picked, onClose }: { projectId: string; project: string; today: string; inquiry: Inquiry | null; rows: InquiryRow[]; /** the goods ticked in the list; nothing = all that were not asked yet */ picked: string[]; onClose: () => void }) {
  const cs = useMaterialControlStore()
  const me = useAuthStore((s) => s.profile?.fullName ?? '')
  const loadCor = useCorStore((s) => s.load), sourceNumber = useCorStore((s) => s.sourceNumber), corLoaded = useCorStore((s) => s.loaded && s.projectId === projectId)
  useCorStore((s) => s.people)   // the signers, once read
  useEffect(() => { void loadCor(projectId) }, [loadCor, projectId])
  const signs = useCorStore.getState().can(projectId, 'sign'), mayIssue = cs.can(projectId, 'approve_change'), canIssue = mayIssue && signs
  const pool = useMemo(() => rows.filter((r) => r.need > 0 && r.stage !== 'wait'), [rows])
  // a draft keeps its quantities, but never asks for more than is still needed
  const [qty, setQty] = useState<Map<string, number>>(() => {
    const kept = new Map(cs.inquiryLines.filter((l) => l.inquiryId === inquiry?.id).map((l) => [l.materialId, l.qty]))
    return new Map(pool.filter((r) => (inquiry ? kept.has(r.material.id) : picked.length ? picked.includes(r.material.id) : r.stage === 'ask')).map((r) => [r.material.id, Math.min(kept.get(r.material.id) ?? r.need, r.need)]))
  })
  const textOf = (replyBy: string | null) => suggestInquiry({ project, replyBy: replyBy ? fmtD(replyBy) : '' })
  const [l, setL] = useState<Draft>(() => inquiry ?? { letterNo: '', letterDate: today, recipient: 'مدیریت محترم تدارکات کالای کارفرما', cc: '', ...textOf(null), signerName: me, signerTitle: '', replyBy: null, attachments: [] })
  const [own, setOwn] = useState(!!inquiry)
  const [id, setId] = useState(inquiry?.id ?? null)
  const [busy, setBusy] = useState('')
  const [dirty, setDirty] = useState(false)
  const put = (p: Partial<Draft>) => { setDirty(true); setL((x) => ({ ...x, ...p })) }
  const write = (p: Partial<Draft>) => { setOwn(true); put(p) }
  const setLine = (m: string, n: number | null) => { setDirty(true); setQty((q) => { const x = new Map(q); if (n == null) x.delete(m); else x.set(m, n); return x }) }
  const lines = pool.filter((r) => qty.has(r.material.id)).map((r) => ({ r, qty: qty.get(r.material.id)! }))
  const goods = lines.map(({ r, qty: n }) => ({ title: r.material.description || r.material.materialCode, code: [r.material.materialCode, r.material.itemUid].filter(Boolean).join(' | '), specs: goodsText(r.material), unit: r.material.unit, qty: n }))
  const full = { l, goods }, shown = useDeferredValue(full)
  const preview = useMemo(() => inquiryHtml({ ...shown.l, status: 'draft' }, shown.goods, { project }), [shown, project])
  const badQty = lines.some((x) => !(x.qty > 0) || x.qty > x.r.need + 1e-9)
  const missing = [!l.recipient.trim() && 'گیرنده', !l.subject.trim() && 'موضوع', !l.body.trim() && 'متن', !lines.length && 'انتخاب قلم'].filter(Boolean) as string[]
  const guard = async (k: string, f: () => Promise<void>) => { setBusy(k); try { await f() } finally { setBusy('') } }
  const save = async () => { const r = await cs.saveInquiry(projectId, id, l, lines.map((x) => ({ materialId: x.r.material.id, qty: x.qty }))); if (r) { setId(r); setDirty(false) } return r }
  const issue = () => guard('issue', async () => {
    if (!window.confirm(`نامه با نام و امضای شما شماره بخورد و صادر شود؟ پس از صدور، متن و اقلام آن قفل می‌شود.`)) return
    const mine = await loadMySignature()
    if (!mine && !window.confirm('نمونه‌امضای شما در پروفایل ثبت نشده است و جای امضا خالی می‌ماند. ادامه می‌دهید؟')) return
    const lid = await save()
    if (!lid) return
    const g = await sourceNumber('mtl_inquiry', lid)
    if (!g) return
    const out = { letterNo: g.no, letterDate: g.letterDate, signerName: g.fromName, signerTitle: g.fromTitle || l.signerTitle }
    put(out)
    const pdf = await paperPdfBlob(inquiryHtml({ ...l, ...out, status: 'issued' }, goods, { project, url: letterUrl(g.code, g.check), sign: mine, mode: 'pdf' }), { title: `${g.no} — ${l.subject}`, subject: 'استعلام از انبارهای کارفرما' })
    const path = await cs.uploadDoc(projectId, new File([pdf], `inquiry-${g.code}.pdf`, { type: 'application/pdf' }))
    if (path && await cs.issueInquiry(lid, path)) onClose()
  })
  const close = () => { if (!dirty || window.confirm('تغییرات ذخیره‌نشدهٔ نامه از بین می‌رود. بسته شود؟')) onClose() }
  const spin = (k: string) => busy === k && <Loader2 size={13} className="animate-spin" />
  return (
    <ModalPortal>
      <div className="im-overlay">
        <div className="im-modal fn-form" style={{ maxWidth: 1240 }} role="dialog" aria-modal="true" aria-label="نامهٔ استعلام موجودی">
          <div className="im-modal-head"><div><div className="im-modal-title">نامهٔ استعلام موجودی از تدارکات کالای کارفرما</div><p className="im-helper" style={{ margin: 0 }}>همهٔ قلم‌ها در یک نامه می‌آیند. ستون‌های موجودی، انبار و توضیح خالی چاپ می‌شود تا انبار روی همان نامه پاسخ دهد.</p></div><button className="im-modal-close" onClick={close} aria-label="بستن">✕</button></div>
          <div className="mt-letter">
            <div style={{ display: 'grid', gap: 12 }}>
              <div className="fn-form-grid">
                <p className="im-helper" style={{ gridColumn: '1 / -1', margin: 0 }}>{l.letterNo ? `شمارهٔ ${l.letterNo} برای این نامه رزرو شده است.` : 'شماره و تاریخ هنگام صدور خودکار از «مکاتبات» داده می‌شود.'}</p>
                <div className="im-field"><label htmlFor="iq-to">گیرنده</label><textarea id="iq-to" rows={2} value={l.recipient} onChange={(e) => put({ recipient: e.target.value })} /></div>
                <div className="im-field"><label htmlFor="iq-cc">رونوشت</label><textarea id="iq-cc" rows={2} value={l.cc} onChange={(e) => put({ cc: e.target.value })} /></div>
                <div className="im-field"><label>مهلت پاسخ</label><JalaliDateInput value={l.replyBy ?? ''} onChange={(v) => put({ replyBy: v || null, ...(own ? {} : textOf(v || null)) })} /></div>
              </div>
              <div className="im-field"><label>قلم‌های نامه ({fa(lines.length)} از {fa(pool.length)})</label>
                <div className="mt-letter-items">{pool.map((r) => { const n = qty.get(r.material.id); return <label key={r.material.id}><input type="checkbox" checked={n != null} onChange={(e) => setLine(r.material.id, e.target.checked ? r.need : null)} /><span style={{ flex: 1 }}>{r.material.description || r.material.materialCode}{goodsText(r.material) && <small style={{ display: 'block', opacity: .7 }}>{goodsText(r.material)}</small>}</span>{r.stage !== 'ask' && <small>قبلاً استعلام یا تصمیم دارد</small>}{n != null ? <span style={{ width: 86 }}><DecInput value={n} onValue={(x) => setLine(r.material.id, x)} label={`مقدار ${r.material.description}`} /></span> : <b>{fa(r.need, 2)}</b>}<small>{r.material.unit}</small></label> })}{!pool.length && <p className="im-helper" style={{ margin: 0 }}>قلمی برای استعلام نیست.</p>}</div>
                {badQty && <span className="im-err">مقدار هر قلم باید بیشتر از صفر و حداکثر برابر نیاز آن باشد.</span>}</div>
              <div className="im-field"><label htmlFor="iq-sub">موضوع</label><input id="iq-sub" value={l.subject} onChange={(e) => write({ subject: e.target.value })} /></div>
              <div className="im-field"><label htmlFor="iq-body">متن آغاز نامه</label><textarea id="iq-body" rows={5} value={l.body} onChange={(e) => write({ body: e.target.value })} /></div>
              <div className="im-field"><label htmlFor="iq-terms">آنچه در پاسخ لازم است (هر سطر یک بند)</label><textarea id="iq-terms" rows={6} value={l.terms} onChange={(e) => write({ terms: e.target.value })} /></div>
              <div className="fn-form-grid">
                <div className="im-field"><label>امضاکننده</label><span>{signs ? me : 'با کسی است که نامه را صادر می‌کند'}</span></div>
                <div className="im-field"><label htmlFor="iq-st">سمت</label><input id="iq-st" value={l.signerTitle} onChange={(e) => put({ signerTitle: e.target.value })} /></div>
              </div>
              <div className="im-field"><label>پیوست‌ها</label><DocFiles projectId={projectId} files={l.attachments} onChange={(attachments) => put({ attachments })} /></div>
            </div>
            <iframe title="پیش‌نمایش نامه" srcDoc={preview} sandbox="allow-same-origin" />
          </div>
          <div className="fn-form-foot">
            {mayIssue && corLoaded && !signs && <span className="im-err" style={{ marginInlineEnd: 'auto' }}>صدور فقط با امضاکنندهٔ مجاز پروژه است (مکاتبات ← تنظیمات).</span>}
            {missing.length > 0 && <span className="im-helper" style={{ margin: 0, marginInlineEnd: 'auto' }}>برای صدور لازم است: {missing.join('، ')}</span>}
            <button className="im-btn im-btn-ghost" onClick={() => openPrintDocument(preview, { print: true, delay: 700 })}><Printer size={13} /> چاپ</button>
            <button className="im-btn im-btn-ghost" onClick={() => downloadWord(inquiryHtml({ ...l, status: 'draft' }, goods, { project, mode: 'word' }), l.letterNo || 'inquiry')}><FileText size={13} /> Word</button>
            <button className={`im-btn${canIssue ? '' : ' im-btn-primary'}`} disabled={!!busy || badQty} onClick={() => void guard('save', async () => { if (await save()) onClose() })}>{spin('save')} ذخیرهٔ پیش‌نویس</button>
            {canIssue && <button className="im-btn im-btn-primary" disabled={!!busy || badQty || missing.length > 0} onClick={() => void issue()}>{spin('issue')} صدور نامه</button>}
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
