import { useDeferredValue, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { ModalPortal } from '../../../components/common/ModalPortal'
import { todayTehran } from '../../../lib/today'
import { useCorStore } from '../store/useCorStore'
import { corLetterHtml, letterUrl, NAMES } from '../lib/letterPaper'
import { DEFAULT_LAYOUT, NAME_FA, STYLE_FA, isDrawn, sampleNo, styleLook } from '../lib/model'
import { Sizes } from './LetterLook'
import type { CorTemplate, Layout } from '../types'

const COLORS = ['#262a60', '#0f4c5c', '#14532d', '#7c2d12', '#6b1d3a', '#1f2937']
/** an uploaded logo, made small enough to live inside the template */
async function logoOf(file: File): Promise<string> {
  const img = await createImageBitmap(file), k = Math.min(1, 480 / Math.max(img.width, img.height)), c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/png')
}
/** The look and the fixed words of a letter, with a sample letter beside them. */
export function TemplateEditor({ template, onClose }: { template: CorTemplate; onClose: () => void }) {
  const cs = useCorStore()
  const [t, setT] = useState(template), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const k = t.layout, drawn = isDrawn(k.style), put = (p: Partial<Layout>) => setT((x) => ({ ...x, layout: { ...x.layout, ...p } })), word = (p: Partial<CorTemplate['preset']>) => setT((x) => ({ ...x, preset: { ...x.preset, ...p } }))
  const shown = useDeferredValue(t)
  const html = useMemo(() => corLetterHtml({
    status: 'issued', no: sampleNo(cs.settings, 'out'), letterDate: todayTehran(), toHonor: 'جناب آقای مهندس', toName: 'نام گیرنده', toTitle: 'مدیر محترم پروژه', toOrg: 'شرکت نمونه', fromName: 'نام امضاکننده', fromTitle: 'سمت امضاکننده',
    subject: shown.preset.subject || 'نمونهٔ موضوع نامه', body: shown.preset.body || 'این متن نمونه است تا ظاهر نامه را ببینید. متن اصلی هنگام نوشتن هر نامه وارد می‌شود.\n۱. نمونهٔ بند اول\n۲. نمونهٔ بند دوم', cc: shown.preset.cc || 'جناب آقای مهندس نمونه، سرپرست محترم نظارت، جهت اطلاع', attachNote: '', attachments: [], urgent: false, secret: false,
  }, shown.layout, { project: 'نام پروژه', url: letterUrl('LT-SAMPLE', 'SAMPLE') }), [shown, cs.settings])
  const save = async () => { setBusy(true); const id = await cs.saveTemplate({ ...t, id: t.id || null }); setBusy(false); if (id) onClose() }
  const text = (key: 'company' | 'unit' | 'address' | 'basmala' | 'opening' | 'closing' | 'bandText', label: string, hint?: string) => <div className="im-field"><label htmlFor={`te-${key}`}>{label}</label><input id={`te-${key}`} value={k[key]} placeholder={hint} onChange={(e) => put({ [key]: e.target.value })} /></div>
  return (
    <ModalPortal className="cor-root"><div className="im-overlay"><div className="im-modal fn-form cor-wide" role="dialog" aria-modal="true" aria-label="الگوی نامه">
      <div className="im-modal-head"><div className="im-modal-title">الگوی نامه</div><button className="im-modal-close" onClick={() => { if (t === template || window.confirm('تغییرات الگو ذخیره نشده است. بسته شود؟')) onClose() }} aria-label="بستن">✕</button></div>
      <div className="cor-split">
        <div className="cor-form">
          <div className="fn-form-grid">
            <div className="im-field"><label htmlFor="te-n">نام الگو</label><input id="te-n" value={t.name} placeholder="مثلاً نامه به پیمانکار" onChange={(e) => setT({ ...t, name: e.target.value })} /></div>
            <div className="im-field"><label htmlFor="te-s">سبک سربرگ</label><select id="te-s" value={k.style} onChange={(e) => put(styleLook(e.target.value as Layout['style'], k))}>{Object.entries(STYLE_FA).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></div>
          </div>
          <fieldset className="cor-set"><legend>سربرگ و پایین نامه</legend>
            {drawn && <div className="im-field"><label>خط نام شرکت</label><div className="cor-names" role="group" aria-label="خط نام شرکت">{(Object.keys(NAME_FA) as Layout['nameFont'][]).map((f) => <button key={f} type="button" aria-pressed={k.nameFont === f} onClick={() => put({ nameFont: f })}><img src={NAMES[f]} alt="" /><span>{NAME_FA[f]}</span></button>)}</div></div>}
            <div className="fn-form-grid">{!drawn && text('company', 'نام شرکت')}{!drawn && text('unit', 'واحد یا خط دوم', 'نام پروژه')}{text('basmala', 'بالای نامه', 'خالی: چیزی چاپ نمی‌شود')}</div>
            <div className="cor-look"><Sizes value={k} onChange={put} /></div>
            {text('address', 'نشانی پایین نامه', drawn ? 'اختیاری؛ زیر شعار پایین صفحه' : undefined)}
            {drawn && <p className="im-helper" style={{ margin: 0 }}>نام شرکت، نشان و شعار در خود طرح است. خروجی Word طرح تمام‌صفحه را نمی‌پذیرد و با سربرگ مدرن ساخته می‌شود.</p>}
            <div className="im-field"><label>رنگ</label><div className="cor-colors">{COLORS.map((c) => <button key={c} type="button" aria-label={`رنگ ${c}`} aria-pressed={k.accent === c} style={{ background: c }} onClick={() => put({ accent: c })} />)}<input type="color" value={k.accent} aria-label="رنگ دلخواه" onChange={(e) => put({ accent: e.target.value })} /></div></div>
            {!drawn && <div className="im-field"><label>نشان شرکت</label><div className="cor-row"><label className="im-btn im-btn-sm">انتخاب تصویر<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) logoOf(f).then((logo) => { setErr(''); put({ logo }) }, () => setErr('این تصویر خوانده نشد.')) }} /></label>{k.logo && <button type="button" className="im-btn im-btn-ghost im-btn-sm" onClick={() => put({ logo: DEFAULT_LAYOUT.logo })}>نشان پیش‌فرض</button>}{err && <span className="im-err">{err}</span>}</div></div>}
            <div className="cor-checks"><label><input type="checkbox" checked={k.qr} onChange={(e) => put({ qr: e.target.checked })} /> کد QR</label>{k.style === 'modern' && <label><input type="checkbox" checked={k.band} onChange={(e) => put({ band: e.target.checked })} /> نوار کناری</label>}</div>
            {k.style === 'modern' && k.band && text('bandText', 'متن نوار کناری')}
          </fieldset>
          <fieldset className="cor-set"><legend>متن‌های ثابت</legend>
            <div className="fn-form-grid">{text('opening', 'آغاز نامه')}{text('closing', 'پایان نامه')}</div>
            <div className="im-field"><label htmlFor="te-ps">موضوع آماده</label><input id="te-ps" value={t.preset.subject} onChange={(e) => word({ subject: e.target.value })} /></div>
            <div className="im-field"><label htmlFor="te-pb">متن آماده</label><textarea id="te-pb" rows={5} value={t.preset.body} onChange={(e) => word({ body: e.target.value })} /></div>
            <div className="im-field"><label htmlFor="te-pc">رونوشت ثابت (هر سطر یک گیرنده)</label><textarea id="te-pc" rows={2} value={t.preset.cc} onChange={(e) => word({ cc: e.target.value })} /></div>
          </fieldset>
          <div className="cor-checks"><label><input type="checkbox" checked={t.isDefault} onChange={(e) => setT({ ...t, isDefault: e.target.checked })} /> الگوی پیش‌فرض</label></div>
        </div>
        <iframe title="پیش‌نمایش الگو" srcDoc={html} sandbox="allow-same-origin" />
      </div>
      <div className="fn-form-foot"><button className="im-btn im-btn-primary" disabled={busy || !t.name.trim()} onClick={() => void save()}>{busy && <Loader2 size={13} className="animate-spin" />} ذخیرهٔ الگو</button></div>
    </div></div></ModalPortal>
  )
}
