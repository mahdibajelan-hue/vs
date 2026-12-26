import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Loader2, ZoomIn, ZoomOut } from 'lucide-react'
import * as repo from '../repo'
import { fa } from '../lib/useQc'

/** the pages of a scanned paper report as pictures, whether it came as PDF or as photos */
export async function reportPages(files: { path: string; name: string }[], side = 1900): Promise<string[]> {
  const out: string[] = []
  for (const f of files) {
    const url = await repo.signedUrl(f.path); if (!url) continue
    if (/\.pdf$/i.test(f.name)) {
      const { openPdf } = await import('../../basicdesign/review/pdf'), { ready, close } = openPdf(url)
      try { const pdf = await ready; for (let i = 1; i <= Math.min(pdf.numPages, 12); i++) { const pg = await pdf.getPage(i), v = pg.getViewport({ scale: 1 }), k = side / Math.max(v.width, v.height), vp = pg.getViewport({ scale: k }), c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height); await pg.render({ canvas: c, canvasContext: c.getContext('2d')!, viewport: vp }).promise; out.push(c.toDataURL('image/jpeg', 0.82)) } } finally { close() }
    } else {
      const im = new Image(); im.crossOrigin = 'anonymous'; im.src = url; await im.decode(); const k = Math.min(1, side / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height); out.push(c.toDataURL('image/jpeg', 0.82))
    }
  }
  return out
}
export function ReportView({ pages, error }: { pages: string[] | null; error: string }) {
  const [i, setI] = useState(0), [z, setZ] = useState(1); useEffect(() => { setI(0) }, [pages?.length])
  if (error) return <div className="tr-report is-empty"><p>{error}</p></div>
  if (!pages) return <div className="tr-report is-empty"><Loader2 size={18} className="animate-spin" aria-hidden /></div>
  if (!pages.length) return <div className="tr-report is-empty"><p>گزارش کاغذی برای این فیلم بارگذاری نشده است.</p></div>
  return <div className="tr-report"><div className="tr-page" dir="ltr"><img src={pages[i]} alt={`صفحهٔ ${fa(i + 1)} گزارش`} style={{ width: `${z * 100}%` }} /></div>
    <nav>{pages.length > 1 && <><button type="button" onClick={() => setI((i + pages.length - 1) % pages.length)} aria-label="صفحهٔ قبل"><ChevronRight size={16} /></button><span>{fa(i + 1)} از {fa(pages.length)}</span><button type="button" onClick={() => setI((i + 1) % pages.length)} aria-label="صفحهٔ بعد"><ChevronLeft size={16} /></button></>}<button type="button" onClick={() => setZ(Math.min(4, z * 1.35))} aria-label="بزرگ‌تر"><ZoomIn size={16} /></button><button type="button" onClick={() => setZ(Math.max(1, z / 1.35))} aria-label="کوچک‌تر"><ZoomOut size={16} /></button></nav></div>
}
