import { useEffect, useMemo, useRef, useState } from 'react'
import { BoxSelect, Check, GraduationCap, Loader2, Plus, Sparkles, Trash2, X } from 'lucide-react'
import * as repo from '../repo'
import { useWqStore } from '../store/useWqStore'
import type { Found, Plan } from '../film/engine'
import { runEngine } from '../film/run'
import { CODES, CODE_FA, type Code } from '../lib/api1104'
import { toGray, type Gray } from '../lib/detect'
import { loadFilm, pixelsOf } from '../lib/filmWork'
import { matchRows, measureBox, over, placeOf, samplesOf } from '../lib/teachFilm'
import { readReport } from '../lib/filmAi'
import { fa } from '../lib/useQc'
import { LightTable, type TableFilm, type TableItem, type TableSaved, type Tool } from '../table/LightTable'
import { ReportView, reportPages } from './ReportView'

const name = (c: string) => (CODE_FA[c as Code] ?? c).replace(/\s*\([^)]*\)\s*$/, '')
const num = (t: string) => { const v = t.replace('٫', '.').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))), x = Number(v); return v.trim() !== '' && Number.isFinite(x) && x >= 0 ? x : null }
const blank = (): repo.ReportRow => ({ id: crypto.randomUUID(), code: '', cm: null, clock: null, lengthMm: null, result: '', note: '', box: null, byEngine: false })
/** a number as it is being typed */
function Num({ v, set, label, w = 62 }: { v: number | null; set: (n: number | null) => void; label: string; w?: number }) { const [t, setT] = useState(v == null ? '' : String(v)); useEffect(() => { setT((o) => (num(o) === v ? o : v == null ? '' : String(v))) }, [v]); return <input inputMode="decimal" dir="ltr" value={t} style={{ width: w }} aria-label={label} onChange={(e) => { setT(e.target.value); set(num(e.target.value)) }} /> }

/** the film on the light table with its paper report beside it: each row of the report is laid on its place, and that is the lesson */
export function TrainDesk({ film, onClose, onDone, onNoLight }: { film: repo.TrainFilm; onClose: () => void; onDone: () => void; onNoLight: () => void }) {
  const st = useWqStore(), can = st.caps.submit
  const [img, setImg] = useState<HTMLImageElement | null>(null), [err, setErr] = useState(''), [gray, setGray] = useState<{ g: Gray; k: number } | null>(null), [plan, setPlan] = useState<Plan | null>(null), [finds, setFinds] = useState<Found[] | null>(null), [share, setShare] = useState<number | null>(0)
  const [rows, setRows] = useState<repo.ReportRow[]>(film.rows), [complete, setComplete] = useState(film.complete), [from, setFrom] = useState<number | null>(film.beltFrom), [act, setAct] = useState<string | null>(null), [pages, setPages] = useState<string[] | null>(null), [pErr, setPErr] = useState(''), [busy, setBusy] = useState(''), [aiSay, setAiSay] = useState('')
  const [focus, setFocus] = useState<{ x: number; y: number; w: number; h: number; n: number } | null>(null), [want, setWant] = useState<{ tool: Tool; n: number } | null>(null), drawn = useRef(new Map<string, Found>()), nth = useRef(0), began = useRef(false)
  useEffect(() => { let off = false; loadFilm(film).then((i) => { if (!off) setImg(i) }).catch((e: Error) => { if (!off) setErr(e.message) }); reportPages(film.reports).then((p) => { if (!off) setPages(p) }).catch(() => { if (!off) setPErr('گزارش باز نشد؛ فایل PDF یا تصویر سالم لازم است.') }); return () => { off = true } }, [film]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!img || began.current) return; began.current = true; const p = pixelsOf(img, 16000), g = toGray(p.data, p.w, p.h); setGray({ g, k: p.k }); let off = false
    void runEngine(g, { pxPerMm: film.pxPerMm ? film.pxPerMm * p.k : null, eager: 1.8, onPlan: (q) => setPlan(q), onStep: (s, i) => { setShare(s); setFinds(i) } }).then((r) => { if (off) return; setFinds(r.items); setShare(null); setRows((l) => (l.some((x) => x.box) ? l : matchRows(l, r.items, placeBy(r.ruler?.plates[0] ?? 0, r.pxPerMm)))) }).catch(() => { setFinds([]); setShare(null) }) }, [img]) // eslint-disable-line react-hooks/exhaustive-deps
  const placeBy = (zeroPx: number, pxPerMm: number) => ({ zeroPx, pxPerMm, beltFrom: from ?? 0, odMm: film.odMm })
  const k = gray?.k ?? 1, by = plan ? placeBy(plan.ruler?.plates[0] ?? 0, plan.pxPerMm) : null
  // everything here is in the points of the copy the engine read
  const table = useMemo<TableFilm | null>(() => (img && gray && (plan || share == null) ? { image: img, w: gray.g.w, h: gray.g.h, bead: plan?.bead ?? { turned: false, light: true, block: gray.g.w, top: [gray.g.h * 0.3], bottom: [gray.g.h * 0.7], width: gray.g.h * 0.4 }, ruler: plan?.ruler ?? null, pxPerMm: plan?.pxPerMm ?? 4, rough: plan?.scaleFrom === 'bead', startMm: film.odMm ? (from ?? 0) * 10 - (plan?.ruler?.plates[0] ?? 0) / (plan?.pxPerMm ?? 4) : null } : null), [img, gray, plan, share == null, from]) // eslint-disable-line react-hooks/exhaustive-deps
  const free = (finds ?? []).filter((q) => (q.usual || rows.length > 0) && !rows.some((r) => r.box && over(q, r.box) > 0.5)), items: TableItem[] = free.filter((q) => q.usual || rows.some((r) => !r.box)).map((q) => ({ ...q, id: `${Math.round(q.x)}-${Math.round(q.y)}` }))
  const saved: TableSaved[] = rows.flatMap((r, i) => (r.box ? [{ id: r.id, name: `${fa(i + 1)}. ${r.code ? name(r.code) : 'ردیف گزارش'}`, more: r.lengthMm ? `${fa(r.lengthMm, 1)} میلی‌متر` : '', box: r.box }] : []))
  const edit = (id: string, p: Partial<repo.ReportRow>) => setRows((l) => l.map((r) => (r.id === id ? { ...r, ...p } : r))), look = (r: repo.ReportRow) => { setAct(r.id); const at = r.box ?? (by && plan ? (() => { const x = placeOf(r, by); return x == null ? null : { x: x - 12 * plan.pxPerMm, y: (plan.bead.top[0] + plan.bead.bottom[0]) / 2 - 20, w: 24 * plan.pxPerMm, h: 40 } })() : null); if (at) setFocus({ ...at, n: ++nth.current }) }
  const lay = (id: string, q: Found) => { edit(id, { box: { x: q.x, y: q.y, w: q.w, h: q.h }, byEngine: true, ...(rows.find((r) => r.id === id)?.code ? {} : { code: q.code as Code }) }); drawn.current.delete(id); setAct(null) }
  const draw = async (b: { x: number; y: number; w: number; h: number }) => { if (!gray || !plan) return; let id = act; if (!id) { const r = blank(); r.cm = by ? Math.round(((b.x + b.w / 2 - by.zeroPx) / plan.pxPerMm / 10 + (from ?? 0)) * 10) / 10 : null; r.lengthMm = Math.round((Math.max(b.w, b.h) / plan.pxPerMm) * 10) / 10; id = r.id; setRows((l) => [...l, r]) } edit(id, { box: b, byEngine: false }); setBusy('اندازه‌گیری…'); const q = await measureBox(gray.g, b, plan).catch(() => null); if (q) drawn.current.set(id, q); setBusy(''); setAct(null); setWant({ tool: 'hand', n: ++nth.current }) }
  const askAi = async () => { if (!pages?.length) return; setBusy('خواندن گزارش…'); setAiSay(''); const r = await readReport(pages.slice(0, 4), { joint: film.joint }); setBusy(''); if ('error' in r) { setAiSay(r.error); return } const l = r.rows.map((x) => ({ ...blank(), ...x })), next = [...rows.filter((x) => x.code || x.box || x.cm != null), ...l]; setRows(by && finds ? matchRows(next, finds, by) : next); setAiSay(l.length ? `${fa(l.length)} ردیف خوانده شد؛ هر کدام را با گزارش مقایسه کنید.` : r.clean ? 'در گزارش برای این سرجوش عیبی نوشته نشده است.' : 'ردیفی برای این سرجوش پیدا نشد؛ دستی وارد کنید.') }
  const openRows = rows.filter((r) => !r.box).length
  const save = async (ready: boolean) => {
    if (!gray) return; const left = free.filter((q) => q.usual && !q.stray).length
    if (ready && !rows.length && left > 0 && !window.confirm(`در گزارش، این فیلم بی‌عیب است؟ هر ${fa(left)} مورد مشکوک، هشدار کاذب یاد گرفته می‌شود.`)) return
    let g: Gray = gray.g; if (plan?.bead.turned) { const { turn } = await import('../film/bead'); if (g.h > g.w) g = turn(g) }
    const samples = ready && plan && finds ? samplesOf({ film: film.id, g, plan, rows, finds, drawn: drawn.current, complete }) : []
    const ok = await st.run(ready ? `این فیلم با ${fa(samples.length)} نمونه به آموزش افزوده شد` : 'پیش‌نویس ذخیره شد', () => repo.updateTrainFilm(film.id, { rows, samples, complete, belt_from: from ?? 0, status: ready ? 'ready' : 'draft', px_per_mm: plan && plan.scaleFrom !== 'bead' ? plan.pxPerMm / k : film.pxPerMm })); if (ok) { if (ready) onDone(); else onClose() }
  }
  if (err || !table) return <div className="lt is-wait" role="dialog" aria-modal="true" aria-label="میز آموزش"><button type="button" className="lt-x" onClick={onClose} aria-label="بستن"><X size={18} /></button><p>{err || <><Loader2 size={20} className="animate-spin" aria-hidden /> {img ? 'پیدا کردن جوش و خط‌کش سربی…' : 'آوردن فیلم…'}</>}</p></div>

  const panel = <div className="tr-desk">
    <div className="tr-rows">
      <header><b>ردیف‌های گزارش</b><span>{share != null ? `خواندن فیلم ${fa(share * 100)}٪` : busy || (rows.length ? `${fa(rows.length - openRows)} از ${fa(rows.length)} روی فیلم نشسته` : '')}</span>{can && <button type="button" onClick={() => void askAi()} disabled={!pages?.length || !!busy}><Sparkles size={15} aria-hidden /> خواندن گزارش با هوش مصنوعی</button>}</header>
      {aiSay && <p className="tr-say" role="status">{aiSay}</p>}
      <table><thead><tr><th>کد عیب</th><th>جا روی نوار (cm)</th><th>طول (mm)</th><th>نتیجه</th><th>روی فیلم</th><th /></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id} data-on={r.id === act || undefined} onClick={() => look(r)}>
          <td><select value={r.code} aria-label="کد عیب" onChange={(e) => edit(r.id, { code: e.target.value as Code })}><option value="">انتخاب کد</option>{CODES.map((c) => <option key={c} value={c}>{c} · {name(c)}</option>)}</select></td>
          <td><Num v={r.cm} set={(cm) => edit(r.id, { cm })} label="جا روی نوار، سانتی‌متر" /></td><td><Num v={r.lengthMm} set={(lengthMm) => edit(r.id, { lengthMm })} label="طول، میلی‌متر" /></td>
          <td><select value={r.result} aria-label="نتیجه" onChange={(e) => edit(r.id, { result: e.target.value as repo.ReportRow['result'] })}><option value="">—</option><option value="accept">قبول</option><option value="reject">مردود</option></select></td>
          <td>{r.box ? <span className="ok"><Check size={14} aria-hidden /> {r.byEngine ? 'موتور یافت' : 'شما کشیدید'}</span> : <span className="no">پیدا نشد</span>}</td>
          <td onClick={(e) => e.stopPropagation()}><button type="button" title="کادر را روی فیلم بکشید" aria-label="کشیدن کادر این ردیف" onClick={() => { look(r); setWant({ tool: 'mark', n: ++nth.current }) }}><BoxSelect size={15} /></button><button type="button" aria-label="حذف ردیف" onClick={() => setRows((l) => l.filter((x) => x.id !== r.id))}><Trash2 size={15} /></button></td></tr>)}</tbody></table>
      {!rows.length && <p className="tr-none">ردیف‌های گزارش را وارد کنید یا با هوش مصنوعی بخوانید. اگر این فیلم طبق گزارش بی‌عیب است، همین‌طور خالی تأیید کنید.</p>}
      <div className="tr-foot"><button type="button" onClick={() => { const r = blank(); setRows((l) => [...l, r]); setAct(r.id) }}><Plus size={15} aria-hidden /> ردیف تازه</button>
        <label>نخستین شمارهٔ نوار روی این فیلم <Num v={from} set={setFrom} label="نخستین شمارهٔ نوار" w={56} /></label>
        <button type="button" onClick={() => { if (by && finds) setRows((l) => matchRows(l, finds, by)) }} disabled={!openRows || !finds}>جفت‌کردن دوباره</button></div>
      <label className="tr-all"><input type="checkbox" checked={complete} onChange={(e) => setComplete(e.target.checked)} /> <span>گزارش همهٔ عیب‌های این فیلم را دارد. آن‌چه موتور نشان داده و در گزارش نیست، «هشدار کاذب» یاد گرفته می‌شود.</span></label>
      {can && <div className="tr-act"><button type="button" className="is-main" disabled={share != null || !!busy || openRows > 0 || rows.some((r) => !r.code)} title={openRows ? 'نخست همهٔ ردیف‌ها را روی فیلم بنشانید یا حذف کنید' : undefined} onClick={() => void save(true)}><GraduationCap size={16} aria-hidden /> تأیید و افزودن به آموزش</button><button type="button" onClick={() => void save(false)}>ذخیرهٔ پیش‌نویس</button>{openRows > 0 && <span>{fa(openRows)} ردیف هنوز جایی روی فیلم ندارد.</span>}</div>}
    </div>
    <ReportView pages={pages} error={pErr} />
  </div>
  return <LightTable film={table} weld={{ label: film.joint ? `سرجوش ${film.joint}` : film.title || 'فیلم آموزشی', odMm: film.odMm ?? 1000, passes: [], covered: table.startMm != null ? [{ fromMm: table.startMm, toMm: table.startMm + table.w / table.pxPerMm, here: true }] : [], facts: ['میز آموزش', film.odMm ? `قطر ${fa(film.odMm / 25.4, 2)} اینچ` : '', act ? 'روی عیبِ همین ردیف در فیلم کلیک کنید یا دور آن کادر بکشید' : ''].filter(Boolean) }}
    items={items} saved={saved} status={share} onClose={onClose} onNoLight={onNoLight} focus={focus} ask={want} tall panel={panel} onPanelClose={() => setAct(null)} onDraw={can ? (b) => void draw(b) : undefined}
    onPick={(i) => { const q = finds?.find((x) => `${Math.round(x.x)}-${Math.round(x.y)}` === i.id); if (!q || !can) return; if (act) lay(act, q); else { const r = blank(); r.code = q.code as Code; r.lengthMm = q.m.lenMm; r.cm = by && plan ? Math.round(((q.x + q.w / 2 - by.zeroPx) / plan.pxPerMm / 10 + (from ?? 0)) * 10) / 10 : null; r.box = { x: q.x, y: q.y, w: q.w, h: q.h }; r.byEngine = true; setRows((l) => [...l, r]); setAct(r.id) } }} />
}
