import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Columns2, Layers, Loader2, MessageSquarePlus, ScanSearch, X } from 'lucide-react'
import { fa } from '../../execution/components/common'
import type { EngCycleRow } from '../../execution/epcTypes'
import { diffInk, explained, inkOf, wordDiff, type Area, type PageDiff } from './diff'
import { openPdf, pageText, wordsIn, type Pdf } from './pdf'
import type { Box } from './reviewCore'

interface Done { d: PageDiff; words: { gone: string[]; come: string[] }; url: string; missing?: 'old' | 'new' }
/** a page as ink, drawn on a sheet of the given size */
async function draw(pdf: Pdf, n: number, w: number, h: number) {
  const pg = await pdf.getPage(n), v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: Math.min(w / v1.width, h / v1.height) }), c = document.createElement('canvas'); c.width = w; c.height = h
  const x = c.getContext('2d', { willReadFrequently: true })!; x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); await pg.render({ canvas: c, viewport: vp }).promise
  return inkOf(x.getImageData(0, 0, w, h).data, w * h)
}
async function compare(a: Pdf, b: Pdf, n: number, off: number, wide: number, picture: boolean): Promise<Done> {
  const m = n + off, v = (await b.getPage(n)).getViewport({ scale: 1 }), w = Math.round(v.width >= v.height ? wide : wide * 0.75), h = Math.round((w * v.height) / v.width), none = m < 1 || m > a.numPages
  const now = await draw(b, n, w, h), old = none ? new Uint8Array(w * h) : await draw(a, m, w, h), d = diffInk(old, now, w, h, Math.max(2, Math.round(wide / 800)))
  const words = wordDiff(none ? '' : (await pageText(a, m)).text, (await pageText(b, n)).text)
  let url = ''
  if (picture) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')!, im = x.createImageData(w, h), px = new Uint32Array(im.data.buffer)
    for (let i = 0; i < px.length; i++) px[i] = d.gone[i] ? 0xff2626dc : d.come[i] ? 0xffd06a00 : d.same[i] ? 0xff9a9a9a : 0xffffffff // ABGR: red gone, blue come, grey same
    x.putImageData(im, 0, 0); url = c.toDataURL('image/png')
  }
  return { d, words, url, missing: none ? 'old' : undefined }
}
/**
 * The revision on the desk against an earlier one: what went in red, what came in blue, page by page. A change that no
 * comment stands on is marked «undeclared».
 */
export function CompareView({ pdf, cycles, cycle, fileUrl, marksOf, writing, onComment, onClose }: {
  pdf: Pdf; cycles: EngCycleRow[]; cycle: EngCycleRow; fileUrl: (p: string) => Promise<string | null>; /** the comments' places on a page of the new revision, or on the old one when they have none here */ marksOf: (page: number, oldCycle: string, oldPage: number) => Box[]
  writing: boolean; onComment: (page: number, area: Box, words: string) => void; onClose: () => void
}) {
  const others = cycles.filter((c) => c.id !== cycle.id && c.filePath && /\.pdf$/i.test(c.filePath))
  const [oldId, setOldId] = useState(() => (others.find((c) => c.seq < cycle.seq) ?? others[0])?.id ?? ''), old = others.find((c) => c.id === oldId)
  const [a, setA] = useState<Pdf | null>(null), [err, setErr] = useState(''), [n, setN] = useState(1), [off, setOff] = useState(0), [res, setRes] = useState<Done | null>(null), [side, setSide] = useState(false), [hot, setHot] = useState(-1)
  const [scan, setScan] = useState<{ at: number; hits: Map<number, { n: number; free: number }> } | null>(null), stop = useRef(false)
  useEffect(() => {
    setA(null); setErr(''); setScan(null); stop.current = true; if (!old?.filePath) return
    let live = true, close: (() => void) | null = null
    void (async () => { const u = await fileUrl(old.filePath!); if (!u) { setErr('فایل ویرایش قبلی در دسترس نیست.'); return } const o = openPdf(u); close = o.close; try { const d = await o.ready; if (live) setA(d) } catch { if (live) setErr('فایل ویرایش قبلی باز نشد.') } })()
    return () => { live = false; close?.() }
  }, [old?.filePath, fileUrl])
  useEffect(() => { if (!a) return; let live = true; setRes(null); setHot(-1); const t = setTimeout(() => void compare(a, pdf, n, off, 1700, true).then((r) => live && setRes(r), () => live && setErr('مقایسهٔ این صفحه انجام نشد.')), 30); return () => { live = false; clearTimeout(t) } }, [a, pdf, n, off])
  const free = (d: PageDiff, page: number) => d.areas.filter((x) => !explained(x.box, marksOf(page, oldId, page + off)))
  const loose = useMemo(() => new Set(res ? free(res.d, n) : []), [res, n, oldId, off, marksOf]) // eslint-disable-line react-hooks/exhaustive-deps
  const all = async () => {
    if (!a) return
    stop.current = false; const hits = new Map<number, { n: number; free: number }>()
    for (let k = 1; k <= pdf.numPages && !stop.current; k++) { try { const r = await compare(a, pdf, k, off, 900, false); if (r.d.areas.length) hits.set(k, { n: r.d.areas.length, free: free(r.d, k).length }) } catch { /* a page that cannot be drawn is passed over */ } setScan({ at: k, hits: new Map(hits) }); await new Promise((r) => setTimeout(r, 0)) }
  }
  useEffect(() => () => { stop.current = true }, [])
  const Zone = ({ x, i }: { x: Area; i: number }) => <button type="button" className={`cmp-zone${loose.has(x) ? ' is-free' : ''}${hot === i ? ' on' : ''}`} style={{ left: `${x.box.x * 100}%`, top: `${x.box.y * 100}%`, width: `${x.box.w * 100}%`, height: `${x.box.h * 100}%` }} aria-label={`تغییر ${fa(i + 1)}`} onClick={() => setHot(i)} />
  return (
    <div className="cmp">
      <div className="cmp-bar"><b>مقایسه با</b><select value={oldId} aria-label="ویرایش مبنا" onChange={(e) => { setOldId(e.target.value); setOff(0) }}>{others.map((c) => <option key={c.id} value={c.id}>Rev {c.rev}</option>)}</select>
        <span className="rv-pages"><button type="button" className="rv-tb" aria-label="صفحهٔ قبل" disabled={n <= 1} onClick={() => setN(n - 1)}><ChevronUp size={16} /></button>صفحهٔ {fa(n)} از {fa(pdf.numPages)}<button type="button" className="rv-tb" aria-label="صفحهٔ بعد" disabled={n >= pdf.numPages} onClick={() => setN(n + 1)}><ChevronDown size={16} /></button></span>
        <label title="اگر صفحه‌ای اضافه یا حذف شده باشد، صفحهٔ متناظر را جابه‌جا کنید">صفحهٔ متناظر<input type="number" value={n + off} min={1} onChange={(e) => setOff(Number(e.target.value) - n)} /></label>
        <button type="button" className={`rv-tb${side ? '' : ' on'}`} aria-pressed={!side} title="روی هم" aria-label="روی هم" onClick={() => setSide(false)}><Layers size={16} /></button><button type="button" className={`rv-tb${side ? ' on' : ''}`} aria-pressed={side} title="کنار هم" aria-label="کنار هم" onClick={() => setSide(true)}><Columns2 size={16} /></button>
        <button type="button" className="im-btn im-btn-sm im-btn-ghost" disabled={!a || (!!scan && scan.at < pdf.numPages && !stop.current)} onClick={() => void all()}><ScanSearch size={14} aria-hidden /> بررسی همهٔ صفحه‌ها</button>
        <span className="cmp-key"><i style={{ background: '#dc2626' }} /> حذف‌شده <i style={{ background: '#006ad0' }} /> اضافه‌شده <i className="is-free" /> بدون کامنت متناظر</span><button type="button" className="rv-x" aria-label="پایان مقایسه" onClick={onClose}><X size={16} /></button></div>
      {scan && <div className="cmp-scan" role="status">{scan.at < pdf.numPages ? <span><Loader2 size={12} className="animate-spin" aria-hidden /> {fa(scan.at)} از {fa(pdf.numPages)}</span> : <span>{scan.hits.size ? `${fa(scan.hits.size)} صفحه تغییر کرده است:` : 'تغییری در هیچ صفحه‌ای پیدا نشد.'}</span>}{[...scan.hits].map(([k, h]) => <button key={k} type="button" className={k === n ? 'on' : ''} onClick={() => setN(k)}>ص {fa(k)} · {fa(h.n)}{h.free > 0 && <em>{fa(h.free)} اعلام‌نشده</em>}</button>)}</div>}
      <div className="cmp-body">
        <div className={`cmp-page${side ? ' is-side' : ''}`}>{err ? <p className="rv-err" role="alert">{err}</p> : !others.length ? <p>ویرایش دیگری با فایل PDF برای مقایسه نیست.</p> : !res ? <p role="status"><Loader2 size={20} className="animate-spin" aria-hidden /> در حال مقایسه…</p> : side
          ? <><Plain pdf={a!} n={n + off} label={`Rev ${old?.rev}`} areas={res.d.areas} hot={hot} /><Plain pdf={pdf} n={n} label={`Rev ${cycle.rev}`} areas={res.d.areas} hot={hot} /></>
          : <div className="cmp-sheet"><img src={res.url} alt={`تفاوت صفحهٔ ${fa(n)}`} />{res.d.areas.map((x, i) => <Zone key={i} x={x} i={i} />)}</div>}</div>
        {res && <aside className="cmp-list"><h3>{res.missing ? 'این صفحه در ویرایش قبلی نبوده است' : res.d.areas.length ? `${fa(res.d.areas.length)} محدودهٔ تغییر` : 'تغییری در این صفحه نیست'}</h3>
          <ul>{res.d.areas.map((x, i) => <li key={i} className={hot === i ? 'on' : ''}><button type="button" onClick={() => setHot(i)}><b>{fa(i + 1)}</b><span>{x.gone && x.come ? 'تغییر' : x.come ? 'اضافه' : 'حذف'}{loose.has(x) ? <em>بدون کامنت متناظر</em> : <small>کنار یک کامنت</small>}</span></button>{writing && <button type="button" className="rv-x" title="ثبت کامنت روی این تغییر" aria-label={`ثبت کامنت روی تغییر ${fa(i + 1)}`} onClick={() => void pageText(pdf, n).then((t) => onComment(n, x.box, wordsIn(t, x.box)))}><MessageSquarePlus size={15} /></button>}</li>)}</ul>
          {(res.words.gone.length > 0 || res.words.come.length > 0) && <><h3>متن‌ها و اعداد</h3><p className="cmp-words" dir="ltr">{res.words.gone.slice(0, 60).map((w, i) => <del key={i}>{w}</del>)}{res.words.come.slice(0, 60).map((w, i) => <ins key={i}>{w}</ins>)}</p></>}</aside>}
      </div>
    </div>)
}
function Plain({ pdf, n, label, areas, hot }: { pdf: Pdf; n: number; label: string; areas: Area[]; hot: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => { let live = true; void (async () => { if (n < 1 || n > pdf.numPages) return; const p = await pdf.getPage(n), v = p.getViewport({ scale: 1500 / p.getViewport({ scale: 1 }).width }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; await p.render({ canvas: c, viewport: v }).promise; const o = ref.current; if (live && o) { o.width = c.width; o.height = c.height; o.getContext('2d')!.drawImage(c, 0, 0) } })().catch(() => undefined); return () => { live = false } }, [pdf, n])
  return <figure><figcaption dir="ltr">{label}</figcaption><div className="cmp-sheet"><canvas ref={ref} />{areas.map((x, i) => <i key={i} className={`cmp-zone${hot === i ? ' on' : ''}`} style={{ left: `${x.box.x * 100}%`, top: `${x.box.y * 100}%`, width: `${x.box.w * 100}%`, height: `${x.box.h * 100}%` }} />)}</div></figure>
}
