import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, Stamp, X } from 'lucide-react'
import { fa } from '../../execution/components/common'
import { demoFileUrl, useEpcStore } from '../../execution/store/useEpcStore'
import { useBdStore } from '../useBdStore'
import { W } from '../words'
import { GAP, scaleOf, SIZE, STYLES, type Style } from '../../../../supabase/functions/esign/stampArt.ts'
import { StampArt } from './StampArt'
import { faceOf, lastPlace, lastStyle, STYLE_FA, putStamps, stampPlan, useStamps, type Place, type StampDoc, type StampPlan } from './stampStore'

const CORNERS: [string, number, number][] = [['بالا راست', 1, 1], ['بالا چپ', 0, 1], ['پایین راست', 1, 0], ['پایین چپ', 0, 0]]

/** the dialog, over whichever page asked for it */
export function StampHost({ projectId }: { projectId: string }) {
  const open = useStamps((s) => s.open), show = useStamps((s) => s.show)
  return open && <StampDialog key={open.join()} projectId={projectId} ids={open} onClose={() => show(null)} />
}
/** «درج مهر»: the approving side puts the AFD / AFC stamp on the approved PDFs; the maker sends nothing again */
function StampDialog({ projectId, ids, onClose }: { projectId: string; ids: string[]; onClose: () => void }) {
  const [plan, setPlan] = useState<StampPlan | null>(null), [err, setErr] = useState(''), [off, setOff] = useState<Set<string>>(new Set()), [look, setLook] = useState<string | null>(null)
  const [place, setPlace] = useState<Place>(lastPlace), [busy, setBusy] = useState<number | null>(null), [bad, setBad] = useState<{ no: string; why: string }[]>([]), [made, setMade] = useState(0)
  useEffect(() => { let live = true; void stampPlan(projectId, ids.length ? ids : null).then((p) => { if (!live) return; if (typeof p === 'string') setErr(p); else setPlan(p) }); return () => { live = false } }, [projectId, ids])
  const rows = plan?.docs.filter((d) => d.need) ?? [], ready = rows.filter((d) => d.pdf), sel = ready.filter((d) => !off.has(d.id)), first = ready.find((d) => d.id === look) ?? sel[0] ?? ready[0]
  const [style, setStyle] = useState<Style>(lastStyle), [own, setOwn] = useState<Map<string, Style>>(new Map()), styleOf = (id: string) => own.get(id) ?? style, face = useMemo(() => first && faceOf(first, 'afd'), [first])
  const run = async () => {
    setBusy(0); setErr(''); setBad([])
    const r = await putStamps(projectId, sel, place, setBusy, Object.fromEntries(sel.map((d) => [d.id, styleOf(d.id)])))
    await useEpcStore.getState().fetchAll()
    setBusy(null); if (typeof r === 'string') { setErr(r); return }
    if (!r.failed.length) { onClose(); return }
    setBad(r.failed); setMade((n) => n + r.done.length); const p = await stampPlan(projectId, ids.length ? ids : null); if (typeof p !== 'string') setPlan(p)
  }
  return createPortal(
    <div className="im-root bd-dlg" role="dialog" aria-modal="true" aria-label={W('درج مهر AFD')} onKeyDown={(e) => { if (e.key === 'Escape' && busy == null) onClose() }}>
      <form className="im-card bd-form is-wide" onSubmit={(e) => { e.preventDefault(); void run() }}>
        <div className="bd-head"><div><h2>{W('درج الکترونیک مهر AFD')}</h2><p>{W('مهر با نام تأییدکننده، تاریخ و شمارهٔ ترانسمیتال روی همان PDF تأییدشده می‌نشیند؛ مشاور طراح لازم نیست چیزی دوباره بفرستد.')}</p></div><button type="button" className="im-btn im-btn-sm" disabled={busy != null} onClick={onClose} aria-label="بستن"><X size={14} /></button></div>
        {!plan && !err && <p role="status"><Loader2 size={14} className="animate-spin" style={{ display: 'inline' }} aria-hidden /> در حال آماده‌سازی…</p>}
        {plan && !plan.may && <p className="bd-note is-bad">{W('درج مهر با رئیس مهندسی است.')}</p>}
        {plan && !rows.length && <p className="bd-wl-none">مدرکی منتظر مهر نیست.</p>}
        {face && <fieldset className="st-lib" disabled={busy != null}><legend>طرح مهر</legend>{STYLES.map((s) => <label key={s} className={style === s ? 'on' : undefined}><input type="radio" name="st-style" checked={style === s} onChange={() => { setStyle(s); setOwn(new Map()) }} /><StampArt style={s} face={face} /><span><b>{STYLE_FA[s].name}</b><small>{STYLE_FA[s].why}</small></span></label>)}</fieldset>}
        {rows.length > 0 && <div className="st-two">
          <div>
            <div className="bd-wl-wrap" style={{ maxHeight: 300 }}><table className="bd-wl-t"><thead><tr><th className="k" /><th>شماره</th><th className="w">عنوان</th><th>Rev</th><th>طرح</th></tr></thead><tbody>{rows.map((d) => (
              <tr key={d.id} className={first?.id === d.id ? 'is-on' : undefined}><td className="k"><input type="checkbox" checked={d.pdf && !off.has(d.id)} disabled={!d.pdf || busy != null} aria-label={`مهر ${d.no}`} onChange={() => setOff((s) => { const n = new Set(s); if (!n.delete(d.id)) n.add(d.id); return n })} /></td>
                <td className="code" dir="ltr"><button type="button" className="rv-link" disabled={!d.pdf} title="نمایش در پیش‌نمایش" onClick={() => setLook(d.id)}>{d.no}</button></td><td className="w" title={d.title}>{d.pdf ? d.title : <span className="ex-bad">فایل PDF ندارد؛ نسخهٔ مهرشده را دستی بارگذاری کنید</span>}{d.op && <em className="st-op">+ مهر بهره‌بردار</em>}</td><td dir="ltr">{d.rev}</td><td>{d.pdf && <select className="st-pick" value={styleOf(d.id)} disabled={busy != null} aria-label={`طرح مهر ${d.no}`} onChange={(e) => { setOwn(new Map(own).set(d.id, e.target.value as Style)); setLook(d.id) }}>{STYLES.map((s) => <option key={s} value={s}>{STYLE_FA[s].name}</option>)}</select>}</td></tr>))}</tbody></table></div>
            <div className="bd-row" role="group" aria-label="جای مهر">{CORNERS.map(([l, x, y]) => <button key={l} type="button" className={`im-btn im-btn-sm${place.x === x && place.y === y ? ' im-btn-primary' : ''}`} aria-pressed={place.x === x && place.y === y} onClick={() => setPlace({ ...place, x, y })}>{l}</button>)}</div>
            <label className="bd-check"><input type="checkbox" checked={place.pages === 'all'} onChange={(e) => setPlace({ ...place, pages: e.target.checked ? 'all' : 'first' })} /> روی همهٔ صفحه‌ها (بدون تیک: فقط صفحهٔ اول)</label>
          </div>
          {first && <Preview d={first} style={styleOf(first.id)} place={place} onPlace={(x, y) => setPlace({ ...place, x, y })} />}
        </div>}
        {bad.length > 0 && <div className="bd-note is-bad" role="alert">{made > 0 && `${fa(made)} مدرک مهر شد. `}مهر این مدارک درج نشد:{bad.map((b) => <div key={b.no + b.why}><bdi>{b.no}</bdi>: {b.why}</div>)}</div>}
        {err && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{err}</p>}
        <div className="bd-row"><button type="submit" className="im-btn im-btn-primary" disabled={!plan?.may || !sel.length || busy != null}>{busy != null ? <><Loader2 size={14} className="animate-spin" /> {fa(busy)} از {fa(sel.length)}</> : <><Stamp size={14} aria-hidden /> {W('درج مهر AFD')} روی {fa(sel.length)} مدرک</>}</button><button type="button" className="im-btn im-btn-sm" disabled={busy != null} onClick={onClose}>بعداً</button></div>
      </form>
    </div>, document.body)
}

/** the first page with the stamp where it will be; a click moves it */
function Preview({ d, style, place, onPlace }: { d: StampDoc; style: Style; place: Place; onPlace: (x: number, y: number) => void }) {
  const cv = useRef<HTMLCanvasElement>(null), fileUrl = useBdStore((s) => s.fileUrl), afdUrl = useEpcStore((s) => s.afdUrl), [size, setSize] = useState<{ w: number; h: number } | null>(null), [bad, setBad] = useState(false)
  useEffect(() => {
    let live = true, close: (() => void) | undefined; setSize(null); setBad(false)
    void (async () => {
      const url = d.path.startsWith('demo/') ? demoFileUrl(d.path) : d.bucket === 'eng-afd' ? await afdUrl(d.path) : await fileUrl(d.path); if (!url || !live) { if (live) setBad(true); return }
      const { openPdf } = await import('../review/pdf'), o = openPdf(url); close = o.close
      const page = await (await o.ready).getPage(1), v = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 720 / Math.max(v.width, v.height) }), c = cv.current
      if (!live || !c) return
      c.width = vp.width; c.height = vp.height; await page.render({ canvas: c, viewport: vp }).promise; if (live) setSize({ w: v.width, h: v.height })
    })().catch(() => { if (live) setBad(true) })
    return () => { live = false; close?.() }
  }, [d.path, d.bucket, fileUrl, afdUrl])
  const { w: SW, h: SH } = SIZE[style], faces = useMemo(() => [faceOf(d, 'afd'), ...(d.op ? [faceOf(d, 'op')] : [])], [d])
  const k = size ? scaleOf(style, size.w, size.h) : 1, m = 10 * k, w = size ? (SW * k) / size.w : 0, h = size ? (SH * k) / size.h : 0, left = size ? (m + place.x * (size.w - 2 * m - SW * k)) / size.w : 0, bottom = size ? (m + place.y * (size.h - 2 * m - SH * k)) / size.h : 0
  const click = (e: MouseEvent) => { if (!size) return; const b = e.currentTarget.getBoundingClientRect(), f = (at: number, part: number, all: number, s: number) => Math.min(1, Math.max(0, (at - part / 2 - m / all) / (1 - 2 * m / all - s))); onPlace(f((e.clientX - b.left) / b.width, w, size.w, w), f(1 - (e.clientY - b.top) / b.height, h, size.h, h)) }
  return (
    <figure className="st-prev"><div onClick={click} style={{ aspectRatio: size ? `${size.w} / ${size.h}` : undefined }}><canvas ref={cv} dir="ltr" hidden={!size} />{!size && <span role="status">{bad ? 'پیش‌نمایش باز نشد' : 'در حال باز کردن…'}</span>}
      {size && faces.map((f, i) => { const step = ((SH + GAP) * k) / size.h, under = bottom - step >= m / size.h; return <i key={f.k} aria-hidden style={{ left: `${left * 100}%`, bottom: `${(bottom + (under ? -1 : 1) * i * step) * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }}><StampArt style={style} face={f} /></i> })}</div>
      <figcaption>برای جابه‌جایی مهر، روی صفحه کلیک کنید. مهر شفاف است و نوشتهٔ زیر آن خوانده می‌شود، جز زیر رمزینه؛ رمزینه را روی جای خالی بگذارید. نقش گل و رمزینهٔ هر مدرک هنگام درج ساخته می‌شود.</figcaption></figure>)
}
