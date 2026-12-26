import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useWqStore } from '../store/useWqStore'
import * as repo from '../repo'
import { toGray, type Feat } from './detect'
import { ENGINE, type Found as EngineFound, type Plan } from '../film/engine'
import { runEngine } from '../film/run'
import { scaleCheck, type Ruler as FilmRuler } from '../film/ruler'
import { segmentHours } from './coverage'
import { clockOnFilm } from './filmplan'
import { learnedCode, pReal } from './learn'
import { aiSamples, currentJudge, currentModel, iou, recordAi } from './aiSamples'
import { patchOf } from '../film/judge'
import { CODE_FA, type Code } from './api1104'
import { fa, useQc } from './useQc'
import { defectRow, newDraft, type DefectDraft, type DefectSave } from '../components/DefectForm'

/** the engine's measures in the shape the learning step reads */
const featOf = (m: EngineFound['m'], beadMm: number): Feat => ({ cnr: m.z, area: m.lenMm * m.widMm, len: m.lenMm, wid: m.widMm, elong: m.elong, angle: m.angle, pos: m.pos, fill: m.fill, voidLike: 1, lenRel: m.lenMm / beadMm, widRel: m.widMm / beadMm, through: m.through })
/** a candidate of the assistant, in the film's own pixels; `p` = share of similar past candidates the interpreters kept */
export type Cand = Omit<EngineFound, 'code'> & { f: Feat; patch: string; code: string | null; idx: number; p: number | null; ruleCode: string | null }
export interface Geo { x1: number; y1: number; x2: number; y2: number }
export const geoLen = (g: Geo) => Math.hypot(g.x2 - g.x1, g.y2 - g.y1)
export interface AiNote { decisions: number; learned: boolean; cv: number | null; hidden: number; /** our own network took part */ net: boolean }

export const pixelsOf = (img: HTMLImageElement, maxSide: number) => {
  const k = Math.min(1, maxSide / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k))
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')!; x.drawImage(img, 0, 0, w, h)
  return { k, w, h, data: x.getImageData(0, 0, w, h).data }
}
/** a film through a short-lived signed link */
export async function loadFilm(f: { displayPath: string | null; path: string }): Promise<HTMLImageElement> {
  const url = await repo.signedUrl(f.displayPath ?? f.path); if (!url) throw new Error('دسترسی به فایل فیلم ممکن نشد.')
  return new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => rej(new Error('تصویر قابل خواندن نیست (فرمت پشتیبانی‌نشده یا فایل خراب). فرمت‌های JPG، PNG و WebP پشتیبانی می‌شوند.')); im.src = url })
}
const rulerIn = (r: FilmRuler, k: number): FilmRuler => ({ ...r, step: r.step / k, plates: r.plates.map((v) => v / k), y: r.y / k, pxPerMm: r.pxPerMm / k })

/**
 * The work on one film, whichever table it lies on (the light table of the computer or the plain viewer of a phone): loading
 * it, the engine's reading and the ranking learnt from past decisions, the scale, recording a flaw, a measure or a rejection.
 */
export function useFilmWork(filmId: string, weld: repo.QcWeld, readOnly: boolean) {
  const st = useWqStore(), q = useQc(), row = q.byId.get(weld.id), film = st.films.find((f) => f.id === filmId)!
  const defects = useMemo(() => st.defects.filter((d) => d.filmId === filmId && !d.removed), [st.defects, filmId]), marks = useMemo(() => st.marks.filter((m) => m.filmId === filmId), [st.marks, filmId])
  const [img, setImg] = useState<HTMLImageElement | null>(null), [err, setErr] = useState('')
  const [cands, setCands] = useState<Cand[] | null>(null), [aiBusy, setAiBusy] = useState(false), [share, setShare] = useState(0), [aiNote, setAiNote] = useState<AiNote | null>(null)
  const [ruler, setRuler] = useState<FilmRuler | null>(null), [plan, setPlan] = useState<(Plan & { k: number }) | null>(null), [trust, setTrust] = useState(false)
  const [draft, setDraft] = useState<DefectDraft | null>(null), [aiCand, setAiCand] = useState<Cand | null>(null)
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const ppm = film?.pxPerMm ?? null, canWrite = !readOnly && st.caps.submit
  /** `trust`: the interpreter says the recorded scale is right although the belt reads otherwise */
  const scale = trust ? 'ok' as const : scaleCheck(ppm, ruler), wrong = scale === 'ten' || scale === 'off'
  /** what the finds are measured by: the film's own belt when the recorded scale contradicts it or there is none */
  const eff = ruler && scale !== 'ok' ? ruler.pxPerMm : ppm

  /** the clock position of a point of the film: by its place on the girth and the diameter; older films: the segment written as hours («12-3») */
  const clockAt = (x: number, by: number | null = ppm): string => {
    const byPlace = img && row?.odMm ? clockOnFilm(film, x, img.width, by, row.odMm) : null
    if (byPlace != null) return String(byPlace)
    const hrs = segmentHours(film?.segment ?? '')
    if (!hrs || !img) return ''
    const [a, b] = hrs, span = ((b - a + 12) % 12) || 12
    return String(Math.round(((a + (x / img.width) * span) % 12) * 10) / 10)
  }

  /** the middle of a place along the weld: a film scanned upright runs downwards */
  const mid = (b: { x: number; y: number; w: number; h: number }, turned = !!plan?.bead.turned) => (turned ? b.y + b.h / 2 : b.x + b.w / 2)

  useEffect(() => {
    let off = false; loadFilm(film).then((im) => { if (!off) setImg(im) }).catch((e: Error) => { if (!off) setErr(e.message) }); return () => { off = true }
  }, [film.path]) // eslint-disable-line react-hooks/exhaustive-deps

  /** find the bead and the scale, measure what stands out of the film's grain, rank it by what the interpreters decided before.
   *  `planOnly` stops at the bead; `keep` leaves an earlier record of the same engine on the film as it is (its decisions with it) */
  const read = useCallback((o: { planOnly?: boolean; keep?: boolean } = {}) => {
    if (!img) return
    setAiBusy(true); setShare(0)
    void (async () => {
      try {
        const p = pixelsOf(img, 16000), known = o.planOnly ? null : Promise.all([currentModel(), aiSamples(), currentJudge()]), gray = toGray(p.data, p.w, p.h); let ready: Awaited<typeof known> = null; void known?.then((r) => { ready = r }).catch(() => undefined)
        const rankAll = (items: EngineFound[], beadMm: number, [{ model }, past, judge]: NonNullable<Awaited<typeof known>>) => {
          const mine = past.filter((x) => x.filmId === film.id && x.bbox); let hidden = 0
          const found: Cand[] = items.map((c, idx) => {
            const f = featOf(c.m, beadMm), patch = patchOf(gray, c, beadPpm), pn = judge && !c.stray ? judge.p(patch, f) : null, pr = pn ?? (model ? pReal(model, f) : null), lc = model ? learnedCode(model, f) : null, other = lc && lc.code !== c.code
            return { ...c, f, patch, code: other ? lc.code : c.code, ruleCode: c.code, why: other ? `${c.why} در ${fa(lc.votes)} از ${fa(lc.of)} مورد مشابه، مفسران «${CODE_FA[lc.code as Code] ?? lc.code}» ثبت کرده‌اند.` : c.why, p: pr, confidence: pr == null ? c.confidence : Math.round(((c.confidence + 2 * pr) / 3) * 100) / 100, idx, x: c.x / p.k, y: c.y / p.k, w: c.w / p.k, h: c.h / p.k, lengthPx: c.lengthPx / p.k, widthPx: c.widthPx / p.k, axis: c.axis.map((v) => v / p.k) as Cand['axis'] }
          }).filter((c) => (c.stray || !judge ? c.usual : (c.p ?? 0) >= judge.cut)).filter((c) => {
            // already decided on this film (a recorded defect, or a candidate dismissed before): not shown again
            const now = useWqStore.getState().defects.filter((d) => d.filmId === film.id && !d.removed), done = now.some((d) => d.bbox && iou(d.bbox, c) > 0.3) || mine.some((x) => x.action === 'dismissed' && iou(x.bbox!, c) > 0.5)
            if (done) hidden++
            return !done
          }).sort((x, y) => Number(x.stray) - Number(y.stray) || y.confidence - x.confidence)
          return { found, hidden }
        }
        let beadMm = 20, beadPpm = 5; if (known) await Promise.race([known.catch(() => null), new Promise((q) => setTimeout(q, 2500))])
        const eager = (ready as Awaited<typeof known>)?.[2] ? 1.8 : 1.2
        const r = await runEngine(gray, { eager, pxPerMm: ppm ? ppm * p.k : null, planOnly: o.planOnly,
          onPlan: (pl) => { if (!alive.current) return; beadMm = pl.bead.width / pl.pxPerMm; beadPpm = pl.pxPerMm; setPlan({ ...pl, k: p.k }); setRuler(pl.ruler ? rulerIn(pl.ruler, p.k) : null) },
          onStep: (s, items) => { if (!alive.current) return; setShare(s); if (ready) setCands(rankAll(items, beadMm, ready).found) } })
        if (!alive.current) return
        if (known) {
          const k = await known.catch(() => [{ model: null, decisions: 0 }, [], null] as unknown as NonNullable<Awaited<typeof known>>), { found, hidden } = rankAll(r.items, beadMm, k), { model, decisions } = k[0]
          if (!alive.current) return
          setCands(found); setAiNote({ decisions, learned: !!model, cv: model?.cv ?? null, hidden, net: !!k[2] })
          const old = useWqStore.getState().films.find((f) => f.id === film.id)?.ai, by = r.pxPerMm / p.k
          if (canWrite && !(o.keep && old?.version === r.version)) void repo.updateFilm(film.id, { ai: { at: new Date().toISOString(), band: !!r.bead, version: r.version, items: found.map((c) => { const at = clockAt(mid(c, !!r.bead?.turned), by); return { code: c.code, why: c.why, confidence: c.confidence, clock: at ? Number(at) : null, bbox: { x: c.x, y: c.y, w: c.w, h: c.h }, action: '' } }) } }).catch(() => undefined)
        }
      } catch { if (alive.current) { setCands([]); setAiNote(null) } }
      if (alive.current) setAiBusy(false)
    })()
  }, [img, film?.id, ppm, canWrite]) // eslint-disable-line react-hooks/exhaustive-deps

  /** record what the interpreter did with a candidate of the last run — on the film (for the passport) and in the learning record */
  const markAi = (c: Cand, action: 'accepted' | 'modified' | 'dismissed', finalCode: string | null, defectId: string | null) => {
    const cur = useWqStore.getState().films.find((f) => f.id === film.id)?.ai
    const k = cur?.items.findIndex((it) => iou(it.bbox, c) > 0.9) ?? -1
    const jobs: Promise<unknown>[] = [recordAi({ project_id: st.projectId, weld_id: weld.id, film_id: film.id, detector: ENGINE, bbox: { x: c.x, y: c.y, w: c.w, h: c.h }, feats: c.f, patch: c.patch, ai_code: c.code, confidence: c.confidence, action, final_code: finalCode, defect_id: defectId, by_name: st.me() })]
    if (cur && k >= 0) jobs.push(repo.updateFilm(film.id, { ai: { ...cur, items: cur.items.map((it, i) => (i === k ? { ...it, action } : it)) } }))
    void st.run(action === 'dismissed' ? 'پیشنهاد دستیار رد شد و در سابقهٔ یادگیری ثبت شد' : 'پیشنهاد دستیار ثبت شد', () => Promise.all(jobs))
  }
  const drop = (c: Cand) => { markAi(c, 'dismissed', null, null); setCands((l) => l?.filter((x) => x.idx !== c.idx) ?? null) }
  /** the form opens filled with what was measured; `lengthMm` = the interpreter's own measure with the caliper */
  const startFrom = (c: Cand, lengthMm?: number) => { setAiCand(c); setDraft(newDraft({ code: (c.code ?? 'ISI') as Code, aiCode: c.code, bbox: { x: c.x, y: c.y, w: c.w, h: c.h }, lengthMm: lengthMm != null ? lengthMm.toFixed(1) : eff ? (c.lengthPx / eff).toFixed(1) : '', widthMm: eff ? (c.widthPx / eff).toFixed(1) : '', clock: clockAt(mid(c), eff), detectedBy: 'ai', confidence: c.confidence })) }
  const startBox = (b: { x: number; y: number; w: number; h: number }) => { setAiCand(null); setDraft(newDraft({ bbox: b, lengthMm: eff ? (Math.max(b.w, b.h) / eff).toFixed(1) : '', clock: clockAt(mid(b), eff) })) }
  const cancelDraft = () => { setDraft(null); setAiCand(null) }
  const saveDefect = async (d: DefectSave) => {
    let id: string | null = null
    const ok = await st.run(`«${CODE_FA[d.code]}» ثبت شد`, async () => { id = await repo.addDefect(defectRow(d, { project_id: st.projectId, weld_id: weld.id, film_id: film.id, round: film.round, created_name: st.me() })) })
    if (!ok) return ok
    if (aiCand) { markAi(aiCand, d.code !== aiCand.code ? 'modified' : 'accepted', d.code, id); setCands((c) => c?.filter((x) => x.idx !== aiCand.idx) ?? null); setAiCand(null) }
    // drawn by hand on a film the assistant had analysed and it had nothing there: a miss, kept for the record
    else if (d.bbox && film.ai && !(cands ?? []).some((c) => iou(c, d.bbox!) > 0.3)) void recordAi({ project_id: st.projectId, weld_id: weld.id, film_id: film.id, detector: film.ai.version ?? '', bbox: d.bbox, feats: null, ai_code: null, confidence: null, action: 'missed', final_code: d.code, defect_id: id, by_name: st.me() }).catch(() => undefined)
    return ok
  }
  const saveCalib = (g: Geo, mm: number) => { const v = geoLen(g) / mm; setTrust(false); return st.run(`مقیاس فیلم ثبت شد: هر میلی‌متر ${fa(v, 2)} پیکسل`, async () => {
    await repo.updateFilm(film.id, { px_per_mm: v })
    await repo.addMark({ project_id: st.projectId!, film_id: film.id, kind: 'calib', geom: g, label: `مرجع ${fa(mm, 1)} mm` })
  }) }
  /** the scale read from the film's own number belt; lengths already recorded on it are measured again from their boxes */
  const useRuler = () => { if (!ruler) return; const by = ppm ? ppm / ruler.pxPerMm : 1; void st.run(`مقیاس از روی شماره‌های سربی ثبت شد: هر میلی‌متر ${fa(ruler.pxPerMm, 2)} پیکسل`, async () => {
    await repo.updateFilm(film.id, { px_per_mm: ruler.pxPerMm })
    if (ppm && scale !== 'ok') for (const d of defects) if (d.bbox && !d.verdict) await repo.updateDefect(d.id, { length_mm: Math.round(d.lengthMm * by * 10) / 10, ...(d.widthMm ? { width_mm: Math.round(d.widthMm * by * 10) / 10 } : {}) })
  }) }
  const saveLine = (g: Geo) => st.run('اندازه روی فیلم ذخیره شد', () => repo.addMark({ project_id: st.projectId!, film_id: film.id, kind: 'line', geom: g, label: eff ? `${fa(geoLen(g) / eff, 1)} mm` : `${fa(geoLen(g))} px` }))
  const dropMark = (id: string) => void st.run('نشانه برداشته شد', () => repo.removeMark(id))
  return { st, q, row, film, defects, marks, img, err, ppm, eff, scale, wrong, ruler, plan, canWrite, cands, setCands, aiBusy, share, aiNote, read, drop, startFrom, startBox, draft, cancelDraft, saveDefect, saveCalib, useRuler, trustScale: () => setTrust(true), saveLine, dropMark, clockAt }
}
export type FilmWork = ReturnType<typeof useFilmWork>
