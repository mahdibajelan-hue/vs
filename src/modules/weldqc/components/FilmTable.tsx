import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Loader2, RotateCcw, Trash2, X } from 'lucide-react'
import type { QcWeld } from '../repo'
import type { Bead } from '../film/bead'
import { toGray } from '../lib/detect'
import { runEngine } from '../film/run'
import { CODE_FA, type Code } from '../lib/api1104'
import { PASSES, weldersAt } from '../lib/crew'
import { PASS_FA, VERDICT_FA } from '../lib/rules'
import { segmentHours } from '../lib/coverage'
import { circOf, mmOfClock } from '../lib/filmplan'
import { MIN_REAL } from '../lib/learn'
import { codeOf, fa } from '../lib/useQc'
import { loadFilm, pixelsOf, useFilmWork, type Cand, type Geo } from '../lib/filmWork'
import { LightTable, clockFa, type TableFilm, type TableItem, type TableMark, type TableSaved } from '../table/LightTable'
import { DefectForm } from './DefectForm'
import { FilmLetters } from './FilmLetters'

type Box = { x: number; y: number; w: number; h: number }
/** a film scanned upright lies on the table turned; places go there and back by changing x and y */
const flipBox = (b: Box): Box => ({ x: b.y, y: b.x, w: b.h, h: b.w })
const turned = (im: HTMLImageElement) => { const c = document.createElement('canvas'); c.width = im.height; c.height = im.width; const x = c.getContext('2d', { alpha: false })!; x.setTransform(0, 1, 1, 0, 0, 0); x.drawImage(im, 0, 0); return c }
const idOf = (c: { x: number; y: number }) => `${Math.round(c.x)}-${Math.round(c.y)}`
const nameOf = (c: string) => (CODE_FA[c as Code] ?? c).replace(/\s*\([^)]*\)\s*$/, '')
const inBead = (b: Bead, k: number): Bead => ({ ...b, block: b.block / k, top: b.top.map((v) => v / k), bottom: b.bottom.map((v) => v / k), width: b.width / k })

/** «میز نور» on a real film: the table itself is in table/LightTable; here it gets its film, its weld and its records */
export function FilmTable({ filmId, weld, readOnly, onClose, onFilm, onNoLight }: { filmId: string; weld: QcWeld; readOnly: boolean; onClose: () => void; onFilm: (id: string) => void; onNoLight: () => void }) {
  const w = useFilmWork(filmId, weld, readOnly), { film, img, plan, row, canWrite, eff, cands } = w
  const [calib, setCalib] = useState<Geo | null>(null), [calMm, setCalMm] = useState(''), [unit, setUnit] = useState<'cm' | 'mm'>('cm')
  const [other, setOther] = useState<HTMLCanvasElement | null>(null)
  // the table reads the film as soon as it lies on it
  const began = useRef(false); const read = w.read
  useEffect(() => { if (img && !began.current) { began.current = true; read(canWrite ? { keep: true } : { planOnly: true }) } }, [img, read, canWrite])

  const od = row?.odMm ?? null, circ = circOf(od ?? 1000), ready = !!img && (!!plan || !w.aiBusy) && began.current, flip = !!plan?.bead.turned
  const placeOf = (f: { startMm: number | null; segment: string }) => { if (!od) return null; if (f.startMm != null) return f.startMm; const h = segmentHours(f.segment); return h ? mmOfClock(h[0], circ) : null }
  const image = useMemo(() => (img ? (flip ? turned(img) : img) : null), [img, flip])
  const ppm = eff ?? (plan ? plan.pxPerMm / plan.k : null), start = placeOf(film)
  const table = useMemo<TableFilm | null>(() => {
    if (!image || !ready) return null
    const h = image.height, bead = plan ? inBead(plan.bead, plan.k) : { turned: false, light: true, block: image.width, top: [h * 0.3], bottom: [h * 0.7], width: h * 0.4 }
    return { image, w: image.width, h, bead, ruler: plan?.ruler ? { ...plan.ruler, step: plan.ruler.step / plan.k, plates: plan.ruler.plates.map((v) => v / plan.k), y: plan.ruler.y / plan.k, pxPerMm: plan.ruler.pxPerMm / plan.k } : null, pxPerMm: ppm ?? bead.width / 20, rough: !eff, startMm: start }
  }, [image, ready, plan, ppm, eff, start])

  const lay = (b: Box) => (flip ? flipBox(b) : b), P = table?.pxPerMm ?? 1
  const items = useMemo<TableItem[]>(() => (cands ?? []).map((c) => ({ ...c, ...(flip ? flipBox(c) : {}), axis: flip ? [c.axis[1], c.axis[0], c.axis[3], c.axis[2]] : c.axis, id: idOf(c), code: (c.code ?? c.ruleCode ?? 'ISI') as TableItem['code'], stray: c.stray || (c.p != null && c.p < 0.2), why: c.p != null && c.p < 0.2 && !c.stray ? `${c.why.replace(/[.\s]+$/, '')}. مفسران موارد مشابه را بیشتر رد کرده‌اند` : c.why, m: { ...c.m, lenMm: c.lengthPx / P, widMm: c.widthPx / P } })), [cands, flip, P])
  const candOf = (i: TableItem): Cand | undefined => cands?.find((c) => idOf(c) === i.id)
  const saved: TableSaved[] = w.defects.map((d) => ({ id: d.id, name: nameOf(codeOf(d) || d.type), more: `${fa(d.lengthMm, 1)} میلی‌متر${d.clock != null ? `، ساعت ${clockFa(d.clock)}` : ''}${d.verdict ? `، ${VERDICT_FA[d.verdict]}` : ''}`, box: d.bbox ? lay(d.bbox) : null }))
  const marks: TableMark[] = w.marks.map((m) => { const a = { x: m.geom.x1, y: m.geom.y1 }, b = { x: m.geom.x2, y: m.geom.y2 }, f = (q: typeof a) => (flip ? { x: q.y, y: q.x } : q); return { id: m.id, label: m.label.replace(/\bmm\b/, 'میلی‌متر'), calib: m.kind === 'calib', a: f(a), b: f(b) } })
  const geo = (a: { x: number; y: number }, b: { x: number; y: number }): Geo => (flip ? { x1: a.y, y1: a.x, x2: b.y, y2: b.x } : { x1: a.x, y1: a.y, x2: b.x, y2: b.y })

  // the same stretch of the girth in another round: the one just before, else the one after
  const span = (f: typeof film) => { const s = placeOf(f), l = f.id === film.id && table ? table.w / table.pxPerMm : f.lenMm ?? (f.pxPerMm && f.width ? f.width / f.pxPerMm : null); return s == null || !l ? null : { s, l } }
  const twin = useMemo(() => {
    const me = span(film), over = (f: typeof film) => { const o = span(f); if (!me || !o) return f.seq != null && f.seq === film.seq ? 1 : film.segment && f.segment === film.segment ? 1 : 0; const d = ((o.s - me.s) % circ + circ) % circ, k = d > circ / 2 ? d - circ : d; return Math.max(0, Math.min(me.l, k + o.l) - Math.max(0, k)) }
    return w.st.films.filter((f) => f.weldId === weld.id && f.round !== film.round).map((f) => ({ f, n: over(f) })).filter((x) => x.n > 0).sort((a, b) => Number(b.f.round < film.round) - Number(a.f.round < film.round) || Math.abs(a.f.round - film.round) - Math.abs(b.f.round - film.round) || b.n - a.n)[0]?.f ?? null
  }, [w.st.films, weld.id, film, circ, table?.w, P]) // eslint-disable-line react-hooks/exhaustive-deps
  const fetchTwin = () => { if (!twin || !table) return; void (async () => {
    try {
      const raw = await loadFilm(twin), p = pixelsOf(raw, 8000), r = await runEngine(toGray(p.data, p.w, p.h), { pxPerMm: twin.pxPerMm ? twin.pxPerMm * p.k : null, planOnly: true }), src = r.bead?.turned ? turned(raw) : raw
      // laid on this film's points: by its own scale, its place on the girth, and weld on weld
      const g = r.bead ? table.pxPerMm / (r.pxPerMm / p.k) : table.w / src.width, s2 = placeOf(twin), sc = Math.min(1, 16000 / table.w); let dx = 0
      if (start != null && s2 != null) { const d = ((s2 - start) % circ + circ) % circ; dx = (d > circ / 2 ? d - circ : d) * table.pxPerMm }
      const centre = (b: Bead, x: number) => { const i = Math.max(0, Math.min(b.top.length - 1, Math.floor(x / b.block))); return (b.top[i] + b.bottom[i]) / 2 }, x0 = Math.max(0, dx) + 1, dy = r.bead ? centre(table.bead, x0) - (centre(r.bead, ((x0 - dx) / g) * p.k) / p.k) * g : (table.h - src.height * g) / 2
      const c = document.createElement('canvas'); c.width = Math.round(table.w * sc); c.height = Math.round(table.h * sc); const x = c.getContext('2d', { alpha: false })!; x.imageSmoothingQuality = 'high'; x.drawImage(src, dx * sc, dy * sc, src.width * g * sc, src.height * g * sc); setOther(c)
    } catch (e) { void w.st.run('', async () => { throw e }) }
  })() }

  if (w.err || !table) return (
    <div className="lt is-wait" role="dialog" aria-modal="true" aria-label="میز نور"><button type="button" className="lt-x" onClick={onClose} aria-label="بستن میز نور"><X size={18} /></button><p>{w.err || <><Loader2 size={20} className="animate-spin" aria-hidden /> {img ? 'پیدا کردن جوش و خط‌کش سربی…' : 'آوردن فیلم…'}</>}</p></div>
  )

  const passes = PASSES.map((p) => ({ key: p, name: PASS_FA[p].replace(/\s*\([^)]*\)\s*$/, ''), quarters: ([1, 2, 3, 4] as const).map((q) => weldersAt(p, q, row?.crew ?? [], weld.sides).keys.join('، ')) }))
  const same = w.st.films.filter((f) => f.weldId === weld.id && f.round === film.round).sort((a, b) => (a.seq ?? 99) - (b.seq ?? 99)), nth = same.findIndex((f) => f.id === film.id) + 1
  const covered = same.flatMap((f) => { const s = span(f); return s ? [{ fromMm: s.s, toMm: s.s + s.l, here: f.id === film.id }] : [] }).sort((a, b) => Number(!!a.here) - Number(!!b.here))
  const { ruler, scale, wrong, aiNote } = w

  const alert = ruler && scale !== 'ok' && canWrite ? <>
    <p><b>{scale === 'ten' ? 'مقیاس این فیلم ده برابر اشتباه است.' : scale === 'off' ? 'مقیاس ثبت‌شده با شماره‌های سربی نمی‌خواند.' : 'مقیاس فیلم از روی شماره‌های سربی پیدا شد.'}</b> {fa(ruler.plates.length)} پلاک با فاصلهٔ ۱۰ سانتی‌متر دیده شد؛ هر میلی‌متر {fa(ruler.pxPerMm, 2)} پیکسل{w.ppm ? ` و مقدار ثبت‌شده ${fa(w.ppm, 2)} است` : ''}.{w.defects.some((d) => d.verdict) && scale !== 'none' ? ' عیب‌های ارزیابی‌شده خودکار تغییر نمی‌کنند و این سرجوش باید دوباره ارزیابی شود.' : ''}</p>
    <button type="button" className="is-main" onClick={w.useRuler}><Check size={15} /> استفاده از همین مقیاس</button>{wrong && <button type="button" onClick={w.trustScale}>مقیاس ثبت‌شده درست است</button>}
  </> : !eff ? <p><b>مقیاس این فیلم ثبت نشده است.</b> اندازه‌ها تقریبی‌اند؛ با ابزار «کالیبره» روی یک طول معلوم خط بکشید.</p> : null

  const closeCalib = () => { setCalib(null); setCalMm('') }
  const mm = Number(calMm.replace('٫', '.').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))) * (unit === 'cm' ? 10 : 1)
  const panel = w.draft ? <><header><b>عیب جدید روی این فیلم</b></header><DefectForm key={JSON.stringify(w.draft.bbox)} weld={weld} crew={row?.crew ?? []} odMm={od} init={w.draft} onCancel={w.cancelDraft} onSave={w.saveDefect} /></>
    : calib ? <form className="wq-form" onSubmit={(e) => { e.preventDefault(); if (mm > 0) void w.saveCalib(calib, mm).then((ok) => { if (ok) closeCalib() }) }}>
      <header className="is-wide"><b>طول واقعی این خط چقدر است؟</b></header>
      <p className="is-wide">شماره‌های سربی کنار جوش سانتی‌متر هستند؛ از ۱۰ تا ۲۰ یعنی ۱۰ سانتی‌متر.</p>
      <div className="is-wide wq-inline"><input inputMode="decimal" value={calMm} onChange={(e) => setCalMm(e.target.value)} placeholder="مثلاً ۱۰" aria-label="طول" autoFocus /><select value={unit} onChange={(e) => setUnit(e.target.value as 'cm' | 'mm')} aria-label="واحد طول"><option value="cm">سانتی‌متر</option><option value="mm">میلی‌متر</option></select><button type="submit" className="ps-btn is-ok" disabled={!(mm > 0)}><Check size={14} aria-hidden /> ثبت مقیاس</button><button type="button" className="ps-btn is-ghost" onClick={closeCalib}><X size={14} aria-hidden /> انصراف</button></div>
    </form> : null

  const note = <div className="lt-note">
    {img && <FilmLetters film={film} img={img} ppm={eff} weld={weld} od={od} thk={row?.thk ?? null} canWrite={canWrite} start={!w.aiBusy} />}
    {canWrite && <p>{plan ? 'موتور داخلی جاهایی را نشان می‌دهد که از بافت همان تکهٔ فیلم تیره‌ترند. تشخیص قطعی نیست و هر مورد را باید خودتان بررسی کنید. فیلم به بیرون فرستاده نمی‌شود.' : 'نوار جوش روی این فیلم پیدا نشد؛ ابزارها کار می‌کنند و عیب را با «کادر عیب» ثبت کنید.'}{aiNote?.hidden ? ` ${fa(aiNote.hidden)} مورد که قبلاً دربارهٔ آن تصمیم گرفته‌اید دوباره نشان داده نشد.` : ''}</p>}
    {canWrite && aiNote && <p className="is-dim">{aiNote.net ? 'شبکهٔ تشخیص خودمان در این خواندن نقش داشته است.' : aiNote.learned ? `رتبه‌بندی با یادگیری از ${fa(aiNote.decisions)} تصمیم قبلی مفسران${aiNote.cv != null ? ` (هم‌خوانی با تصمیم‌های دیده‌نشده ${fa(aiNote.cv * 100)}٪)` : ''}.` : `یادگیری هنوز فعال نیست: ${fa(aiNote.decisions)} تصمیم ثبت شده؛ با ${fa(MIN_REAL)} تصمیم (تأیید و رد) رتبه‌بندی از تصمیم‌های شما یاد می‌گیرد.`}</p>}
    {start == null && <p className="is-dim">شروع این فیلم روی لوله ثبت نشده است؛ با واردکردن آن در فهرست فیلم‌ها، ساعت هر عیب خودکار خوانده می‌شود.</p>}
    {w.marks.length > 0 && <ul>{w.marks.map((m) => <li key={m.id}><i data-calib={m.kind === 'calib' || undefined} />{m.label.replace(/\bmm\b/, 'میلی‌متر')}{canWrite && <button type="button" aria-label={`حذف نشانهٔ ${m.label}`} onClick={() => w.dropMark(m.id)}><Trash2 size={14} aria-hidden /></button>}</li>)}</ul>}
    {canWrite && !w.aiBusy && <button type="button" className="again" onClick={() => w.read()}><RotateCcw size={14} aria-hidden /> خواندن دوبارهٔ فیلم</button>}
  </div>

  const title = `سرجوش ${weld.weld}`, inch = od ? Math.round((od / 25.4) * 100) / 100 : null
  return <LightTable film={table} second={other} canCompare={!!twin} onCompare={fetchTwin} secondName={twin ? [`راند ${fa(film.round)} (همین فیلم)`, `راند ${fa(twin.round)}`] : undefined}
    weld={{ label: title, odMm: od ?? 1000, passes, covered: covered, facts: [inch ? `قطر ${fa(inch, 2)} اینچ` : '', row?.thk ? `ضخامت ${fa(row.thk, 1)} میلی‌متر` : '', film.round ? `راند ${fa(film.round)}` : '', same.length > 1 ? `فیلم ${fa(nth)} از ${fa(same.length)}` : film.segment ? `فیلم ${film.segment}` : ''].filter(Boolean) }}
    films={same.length <= 10 ? same.map((f, i) => ({ id: f.id, label: fa(f.seq ?? i + 1), on: f.id === film.id })) : undefined} onFilm={onFilm}
    items={canWrite ? items : []} saved={saved} marks={marks} status={canWrite && w.aiBusy ? w.share : null} onClose={onClose} onNoLight={onNoLight}
    keepOff={wrong ? 'نخست مقیاس فیلم را درست کنید' : undefined} alert={alert} note={note} panel={panel} onPanelClose={() => { w.cancelDraft(); closeCalib() }}
    onKeep={canWrite ? (i, len) => { const c = candOf(i); if (c) w.startFrom(c, len) } : undefined} onDrop={canWrite ? (i) => { const c = candOf(i); if (c) w.drop(c) } : undefined}
    onDraw={canWrite ? (b) => { if (!wrong) w.startBox(flip ? flipBox(b) : b) } : undefined} onCalib={canWrite ? (a, b) => setCalib(geo(a, b)) : undefined} onSaveLine={canWrite ? (a, b) => void w.saveLine(geo(a, b)) : undefined} />
}
