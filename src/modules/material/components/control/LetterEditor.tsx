import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { FileText, Loader2, Printer, RefreshCw } from 'lucide-react'
import { ModalPortal } from '../../../../components/common/ModalPortal'
import { JalaliDateInput } from '../../../../components/common/JalaliDateInput'
import { openPrintDocument } from '../../../../lib/printWindow'
import { loadMySignature } from '../../../../lib/userSignature'
import { letterUrl } from '../../../correspondence/lib/letterPaper'
import { useCorStore } from '../../../correspondence/store/useCorStore'
import { useAuthStore } from '../../../../store/useAuthStore'
import { downloadWord, paperPdfBlob } from '../../../office/lib/paperShell'
import { Chip, fmtD } from '../../../finance/components/fn'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { letterHtml, type LetterDraft } from '../../lib/control/letterPaper'
import { suggestLetter } from '../../lib/control/letterText'
import { LETTER_KIND_FA, TYPE_LABEL_FA, fitsLetter, letterItem, waitsForLetter, type RegisterRow } from '../../lib/control/register'
import type { LetterKind, MtlLetter } from '../../types'
import { DocFiles } from './DocFiles'
import { fa } from './common'

type Draft = LetterDraft & { replyBy: string | null }
/** The letter to the contractor: what goes in it, its text, and the paper as it will be printed. After issue it does not change. */
export function LetterEditor({ projectId, project, contractor, consultant, today, kind, letter, rows, onClose }: { projectId: string; project: string; contractor: string; consultant: string; today: string; kind: Exclude<LetterKind, 'record'>; letter: MtlLetter | null; rows: RegisterRow[]; onClose: () => void }) {
  const cs = useMaterialControlStore()
  const me = useAuthStore((s) => s.profile?.fullName ?? '')
  const loadCor = useCorStore((s) => s.load), sourceNumber = useCorStore((s) => s.sourceNumber), corLoaded = useCorStore((s) => s.loaded && s.projectId === projectId)
  useCorStore((s) => s.people)   // the signers, once read
  useEffect(() => { void loadCor(projectId) }, [loadCor, projectId])
  const signs = useCorStore.getState().can(projectId, 'sign'), mayIssue = cs.can(projectId, 'approve_change'), canIssue = mayIssue && signs
  const pool = useMemo(() => rows.filter((r) => fitsLetter(r, kind)), [rows, kind])
  const textOf = (refs: string[], replyBy: string | null) => suggestLetter(kind, pool.filter((r) => refs.includes(r.ref)).map(letterItem), { project, replyBy: replyBy ? fmtD(replyBy) : '' })
  const [refs, setRefs] = useState<string[]>(() => letter ? letter.items.map((i) => i.ref).filter((x) => pool.some((r) => r.ref === x)) : pool.filter((r) => waitsForLetter(r, kind)).map((r) => r.ref))
  const [l, setL] = useState<Draft>(() => letter ?? {
    kind, status: 'draft', letterNo: '', letterDate: today, recipient: contractor ? `شرکت محترم ${contractor}` : 'پیمانکار محترم', cc: consultant ? `شرکت محترم ${consultant} (مشاور) - جهت اطلاع و پیگیری` : 'مشاور محترم - جهت اطلاع و پیگیری',
    ...textOf(pool.filter((r) => waitsForLetter(r, kind)).map((r) => r.ref), null), signerName: me, signerTitle: '', withPrices: true, items: [], attachments: [], replyBy: null,
  })
  // the proposed text follows the choices until someone writes in it
  const [own, setOwn] = useState(!!letter)
  const [id, setId] = useState(letter?.id ?? null)
  const [busy, setBusy] = useState('')
  const [dirty, setDirty] = useState(false)
  const put = (p: Partial<Draft>) => { setDirty(true); setL((x) => ({ ...x, ...p })) }
  const write = (p: Partial<Draft>) => { setOwn(true); put(p) }
  const choose = (next: string[], replyBy = l.replyBy) => { setRefs(next); put({ replyBy, ...(own ? {} : textOf(next, replyBy)) }) }
  const full = useMemo<Draft>(() => ({ ...l, items: pool.filter((r) => refs.includes(r.ref)).map(letterItem) }), [l, pool, refs])
  const shown = useDeferredValue(full)
  const preview = useMemo(() => letterHtml(shown, { project }), [shown, project])
  const missing = [!l.recipient.trim() && 'گیرنده', !l.subject.trim() && 'موضوع', !l.body.trim() && 'متن', !full.items.length && 'انتخاب قلم'].filter(Boolean) as string[]
  const guard = async (k: string, f: () => Promise<void>) => { setBusy(k); try { await f() } finally { setBusy('') } }
  const save = async () => { const r = await cs.saveLetter(projectId, id, { ...full, kind }); if (r) { setId(r); setDirty(false) } return r }
  const issue = () => guard('issue', async () => {
    if (!window.confirm(`نامه با نام و امضای شما شماره بخورد و صادر شود؟ پس از صدور، متن آن قفل می‌شود و پیمانکار و مشاور آن را در همین بخش می‌بینند.`)) return
    const mine = await loadMySignature()
    if (!mine && !window.confirm('نمونه‌امضای شما در پروفایل ثبت نشده است و جای امضا خالی می‌ماند. ادامه می‌دهید؟')) return
    const lid = await save()
    if (!lid) return
    const g = await sourceNumber('mtl_letter', lid)
    if (!g) return
    const out = { letterNo: g.no, letterDate: g.letterDate, signerName: g.fromName, signerTitle: g.fromTitle || l.signerTitle }
    put(out)
    const pdf = await paperPdfBlob(letterHtml({ ...full, ...out, status: 'issued' }, { project, url: letterUrl(g.code, g.check), sign: mine, mode: 'pdf' }), { title: `${g.no} — ${l.subject}`, subject: LETTER_KIND_FA[kind] })
    const path = await cs.uploadDoc(projectId, new File([pdf], `letter-${g.code}.pdf`, { type: 'application/pdf' }))
    if (path && await cs.issueLetter(lid, path)) onClose()
  })
  const close = () => { if (!dirty || window.confirm('تغییرات ذخیره‌نشدهٔ نامه از بین می‌رود. بسته شود؟')) onClose() }
  const title = kind === 'notice' ? 'نامهٔ ابلاغ به پیمانکار' : 'نامهٔ درخواست قیمت از پیمانکار'
  const spin = (k: string, icon: React.ReactNode) => (busy === k ? <Loader2 size={13} className="animate-spin" /> : icon)
  return (
    <ModalPortal>
      <div className="im-overlay">
        <div className="im-modal fn-form" style={{ maxWidth: 1240 }} role="dialog" aria-modal="true" aria-label={title}>
          <div className="im-modal-head"><div><div className="im-modal-title">{title}</div><p className="im-helper" style={{ margin: 0 }}>متن پیشنهادی کلی است؛ پیش از صدور آن را با شرایط پیمان خود تطبیق دهید.</p></div><button className="im-modal-close" onClick={close} aria-label="بستن">✕</button></div>
          <div className="mt-letter">
            <div style={{ display: 'grid', gap: 12 }}>
              <div className="fn-form-grid">
                <p className="im-helper" style={{ gridColumn: '1 / -1', margin: 0 }}>{l.letterNo ? `شمارهٔ ${l.letterNo} برای این نامه رزرو شده است.` : 'شماره و تاریخ هنگام صدور خودکار از «مکاتبات» داده می‌شود.'}</p>
                <div className="im-field"><label htmlFor="lt-to">گیرنده</label><textarea id="lt-to" rows={2} value={l.recipient} onChange={(e) => put({ recipient: e.target.value })} /></div>
                <div className="im-field"><label htmlFor="lt-cc">رونوشت</label><textarea id="lt-cc" rows={2} value={l.cc} onChange={(e) => put({ cc: e.target.value })} /></div>
                {kind === 'price_request' && <div className="im-field"><label>مهلت اعلام قیمت</label><JalaliDateInput value={l.replyBy ?? ''} onChange={(v) => choose(refs, v || null)} /></div>}
              </div>
              <div className="im-field"><label>قلم‌های نامه ({fa(full.items.length)} از {fa(pool.length)})</label>
                <div className="mt-letter-items">{pool.map((r) => <label key={r.ref}><input type="checkbox" checked={refs.includes(r.ref)} onChange={(e) => choose(e.target.checked ? [...refs, r.ref] : refs.filter((x) => x !== r.ref))} /><Chip tone={r.type === 'deduct' ? 'warn' : 'good'}>{r.byEmployer ? 'تأمین با کارفرما' : TYPE_LABEL_FA[r.type]}</Chip><span style={{ flex: 1 }}>{r.material.description || r.material.materialCode}</span><b>{fa(r.qty, 2)} {r.material.unit}</b>{!waitsForLetter(r, kind) && <small>قبلاً نامه دارد</small>}</label>)}{!pool.length && <p className="im-helper" style={{ margin: 0 }}>قلمی برای این نامه نیست.</p>}</div></div>
              <div className="im-field"><label htmlFor="lt-sub">موضوع</label><input id="lt-sub" value={l.subject} onChange={(e) => write({ subject: e.target.value })} /></div>
              <div className="im-field"><label htmlFor="lt-body">متن آغاز نامه</label><textarea id="lt-body" rows={5} value={l.body} onChange={(e) => write({ body: e.target.value })} /></div>
              <div className="im-field"><label htmlFor="lt-terms">شرایط قراردادی و نحوهٔ خرید (هر سطر یک بند)</label><textarea id="lt-terms" rows={8} value={l.terms} onChange={(e) => write({ terms: e.target.value })} />
                {own && <button type="button" className="im-btn im-btn-sm" style={{ marginTop: 6 }} onClick={() => { setOwn(false); put(textOf(refs, l.replyBy)) }}><RefreshCw size={12} /> بازنویسی با متن پیشنهادی</button>}</div>
              <div className="fn-form-grid">
                <div className="im-field"><label>امضاکننده</label><span>{signs ? me : 'با کسی است که نامه را صادر می‌کند'}</span></div>
                <div className="im-field"><label htmlFor="lt-st">سمت</label><input id="lt-st" value={l.signerTitle} onChange={(e) => put({ signerTitle: e.target.value })} /></div>
              </div>
              {kind === 'notice' && <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={l.withPrices} onChange={(e) => put({ withPrices: e.target.checked })} style={{ width: 'auto' }} /> قیمت و مبلغ در نامه بیاید</label>}
              <div className="im-field"><label>پیوست‌ها</label><DocFiles projectId={projectId} files={l.attachments} onChange={(attachments) => put({ attachments })} /></div>
            </div>
            <iframe title="پیش‌نمایش نامه" srcDoc={preview} sandbox="allow-same-origin" />
          </div>
          <div className="fn-form-foot">
            {mayIssue && corLoaded && !signs && <span className="im-err" style={{ marginInlineEnd: 'auto' }}>صدور فقط با امضاکنندهٔ مجاز پروژه است (مکاتبات ← تنظیمات).</span>}
            {missing.length > 0 && <span className="im-helper" style={{ margin: 0, marginInlineEnd: 'auto' }}>برای صدور لازم است: {missing.join('، ')}</span>}
            <button className="im-btn im-btn-ghost" onClick={() => openPrintDocument(preview, { print: true, delay: 700 })}><Printer size={13} /> چاپ</button>
            <button className="im-btn im-btn-ghost" onClick={() => downloadWord(letterHtml(full, { project, mode: 'word' }), l.letterNo || 'letter')}><FileText size={13} /> Word</button>
            <button className={`im-btn${canIssue ? '' : ' im-btn-primary'}`} disabled={!!busy} onClick={() => void guard('save', async () => { if (await save()) onClose() })}>{spin('save', null)} ذخیرهٔ پیش‌نویس</button>
            {canIssue && <button className="im-btn im-btn-primary" disabled={!!busy || missing.length > 0} onClick={() => void issue()}>{spin('issue', null)} صدور نامه</button>}
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
