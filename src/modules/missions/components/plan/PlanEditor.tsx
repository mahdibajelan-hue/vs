import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Check, ChevronDown, ClipboardList, Loader2, Plus, Sparkles, Trash2, Wand2 } from 'lucide-react'
import { faNum, shamsiLong } from '../../lib/fa'
import { checkPlan, daysOf, layoutStations, retime, suggestTemplate, type PlanItem, type PlanTemplate } from '../../lib/visitPlan'
import { loadPlan, loadTemplates, savePlan } from '../../repo/planRepo'
import { PreVisitCard, type PreVisitItem } from './PreVisitCard'
import type { MissionDiscipline, VisitType } from '../../types'

const MINUTES = [15, 20, 30, 45, 60, 90, 120, 150, 180, 240, 300]
const dur = (m: number) => (m >= 60 ? `${faNum(Math.floor(m / 60))} ساعت${m % 60 ? ` و ${faNum(m % 60)} دقیقه` : ''}` : `${faNum(m)} دقیقه`)
const WEEKDAY = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه']

/**
 * «برنامهٔ بازدید» in the request form: stations laid out on the days of the trip from the template of the visitor's
 * field, then edited (time, length, day, order, what to look at). Saved as it changes. The team follows this one plan.
 */
export function PlanEditor({ missionId, discipline, visitType, start, end, editable, onItems }: {
  missionId: string; discipline: MissionDiscipline; visitType: VisitType; start: string; end: string; editable: boolean; onItems?: (items: PlanItem[]) => void
}) {
  const [templates, setTemplates] = useState<PlanTemplate[]>([])
  const [tplKey, setTplKey] = useState('')
  const [items, setItems] = useState<PlanItem[] | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [err, setErr] = useState('')
  const [confirmReplace, setConfirmReplace] = useState(false)
  const timer = useRef<number | null>(null)
  const days = useMemo(() => daysOf(start, end), [start, end])

  useEffect(() => {
    let live = true
    Promise.all([loadTemplates(), loadPlan(missionId)]).then(([t, p]) => {
      if (!live) return
      setTemplates(t.templates)
      setTplKey(p[0]?.templateKey || suggestTemplate(t.templates, discipline, visitType)?.key || '')
      setItems(p)
    }).catch((e) => live && setErr(e instanceof Error ? e.message : String(e)))
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missionId])
  useEffect(() => { if (items) onItems?.(items) /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [items])

  const tpl = templates.find((t) => t.key === tplKey) ?? null
  const save = (next: PlanItem[]) => {
    setItems(next)
    if (!editable) return
    if (timer.current) window.clearTimeout(timer.current)
    setState('saving')
    timer.current = window.setTimeout(async () => {
      try { await savePlan(missionId, next); setItems(await loadPlan(missionId)); setState('saved'); setErr('') }
      catch (e) { setState('error'); setErr(e instanceof Error ? e.message : String(e)) }
    }, 700)
  }
  // a station moved, resized or re-dayed: keep the days in order and re-flow their times
  const commit = (next: PlanItem[]) => save(retime([...next].sort((a, b) => (a.day === b.day ? 0 : a.day < b.day ? -1 : 1))))
  const patch = (i: number, p: Partial<PlanItem>) => commit(items!.map((x, j) => (j === i ? { ...x, ...p } : x)))
  const move = (i: number, dir: -1 | 1) => {
    const list = [...items!]; const j = i + dir
    if (j < 0 || j >= list.length || list[j].day !== list[i].day) return
    // the day keeps its start time whichever station opens it
    const first = list.findIndex((x) => x.day === list[i].day)
    const dayStart = list[first].startTime
    ;[list[i], list[j]] = [{ ...list[j], startTime: '' }, { ...list[i], startTime: '' }]
    list[first] = { ...list[first], startTime: dayStart }
    commit(list); setOpen(null)
  }
  // a station sent to another day goes to the end of that day
  const toDay = (i: number, day: string) => { const it = { ...items![i], day, startTime: '' }; commit([...items!.filter((_, j) => j !== i), it]); setOpen(null) }
  const fromTemplate = () => {
    if (!tpl) return
    save(layoutStations(tpl.stations, tpl.key, start, end)); setConfirmReplace(false); setOpen(null)
  }
  const unused = tpl ? tpl.stations.filter((s) => !items?.some((i) => i.stationKey === s.key && i.templateKey === tpl.key)) : []
  const addStation = (key: string) => {
    const last = items!.at(-1)
    const s = tpl?.stations.find((x) => x.key === key)
    const day = last?.day ?? start
    const base: PlanItem = s
      ? { day, startTime: '', minutes: s.minutes, title: s.title, stationKey: s.key, templateKey: tpl!.key, guidance: s.guidance, checklist: s.checklist.map((text) => ({ text })), evidence: [...s.evidence], status: 'planned', note: '' }
      : { day, startTime: '', minutes: 60, title: '', stationKey: '', templateKey: '', guidance: '', checklist: [], evidence: [], status: 'planned', note: '' }
    const list = [...items!, base]
    commit(list)
    if (!s) setOpen(list.length - 1)
  }

  // an open item of an earlier visit becomes a follow-up station on the first day of this one
  const addFollowUp = (it: PreVisitItem) => {
    const day = items![0]?.day ?? start
    const title = it.kind === 'station' ? it.title : `پیگیری: ${it.title}`
    const guidance = it.kind === 'station' ? (it.guidance ?? '') : `از بازدید ${it.mission}. وضعیت فعلی را ببینید و اگر هنوز باز است، علت و اقدام بعدی را با مسئول آن روشن کنید.`
    const st: PlanItem = { day, startTime: '', minutes: it.minutes ?? 30, title, stationKey: it.stationKey ?? '', templateKey: it.templateKey ?? '', guidance,
      checklist: it.kind === 'station' ? [] : [{ text: 'وضعیت فعلی در محل دیده شد' }, { text: 'مسئول پیگیری و مهلت تازه روشن شد' }], evidence: [], status: 'planned', note: '' }
    commit([...items!, st])
  }

  if (err && !items) return <p role="alert" className="text-[12.5px]" style={{ color: 'var(--ms-bad)' }}>{err}</p>
  if (!items) return <p className="ms-muted flex items-center gap-2 text-[12.5px]"><Loader2 size={14} className="animate-spin" aria-hidden /> در حال خواندن برنامه…</p>
  const check = checkPlan(items, start, end)

  return (
    <div className="ms-plan">
      {/* the template of the visitor's field lays the plan out in one click */}
      {editable && (
        <div className="ms-plan-tpl">
          <label className="ms-plan-tpl-pick">
            <span className="ms-muted text-[11.5px] font-bold">الگوی بازدید</span>
            <select className="ms-select" value={tplKey} onChange={(e) => setTplKey(e.target.value)}>
              {templates.filter((t) => t.active).map((t) => <option key={t.key} value={t.key}>{t.title}</option>)}
            </select>
          </label>
          {tpl && <p className="ms-muted text-[12px] leading-6">{tpl.description} · {faNum(tpl.stations.length)} ایستگاه، حدود {dur(tpl.stations.reduce((s, x) => s + x.minutes, 0))}</p>}
          {items.length === 0 || !confirmReplace
            ? <button type="button" className="ms-btn ms-btn-primary ms-btn-sm" disabled={!tpl} onClick={() => (items.length ? setConfirmReplace(true) : fromTemplate())}><Wand2 size={14} aria-hidden /> {items.length ? 'چیدن دوبارهٔ برنامه از این الگو' : 'چیدن برنامه از این الگو'}</button>
            : <span className="flex flex-wrap items-center gap-2 text-[12px]">برنامهٔ فعلی جایگزین می‌شود.<button type="button" className="ms-btn ms-btn-sm" onClick={fromTemplate}>بله، جایگزین کن</button><button type="button" className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => setConfirmReplace(false)}>انصراف</button></span>}
        </div>
      )}

      <PreVisitCard missionId={missionId} editable={editable} planned={items.map((x) => x.title)} onAdd={addFollowUp} />

      {items.length === 0 ? (
        <div className="ms-plan-empty"><ClipboardList size={20} aria-hidden /><p>هنوز ایستگاهی در برنامه نیست. برنامه را از الگو بچینید یا ایستگاه دلخواه اضافه کنید.</p></div>
      ) : days.map((day, di) => {
        const list = items.map((it, i) => ({ it, i })).filter((x) => x.it.day === day)
        const total = list.reduce((s, x) => s + x.it.minutes, 0)
        return (
          <section key={day} className="ms-plan-day">
            <header><b>روز {faNum(di + 1)}</b><span>{WEEKDAY[new Date(`${day}T12:00:00Z`).getUTCDay()]} {shamsiLong(day)}</span><span className="ms-muted">{list.length ? `${faNum(list.length)} ایستگاه · ${dur(total)}` : 'بدون ایستگاه (روز سفر یا آزاد)'}</span></header>
            {list.map(({ it, i }) => (
              <div key={it.id ?? `n${i}`} className={`ms-plan-row${open === i ? ' is-open' : ''}`}>
                <div className="ms-plan-main">
                  <input className="ms-input ms-plan-time" aria-label="ساعت شروع" dir="ltr" value={it.startTime} disabled={!editable} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, startTime: e.target.value } : x)))} onBlur={(e) => patch(i, { startTime: e.target.value })} />
                  <input className="ms-input ms-plan-title" aria-label="ایستگاه" value={it.title} placeholder="مثلاً بازدید از انبار" disabled={!editable} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} onBlur={() => save(items)} />
                  <select className="ms-select ms-plan-min" aria-label="مدت" value={it.minutes} disabled={!editable} onChange={(e) => patch(i, { minutes: +e.target.value })}>
                    {[...new Set([...MINUTES, it.minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{dur(m)}</option>)}
                  </select>
                  <select className="ms-select ms-plan-dayp" aria-label="روز" value={it.day} disabled={!editable} onChange={(e) => toDay(i, e.target.value)}>
                    {days.map((d, k) => <option key={d} value={d}>روز {faNum(k + 1)}</option>)}
                  </select>
                  <span className="ms-plan-tools">
                    {editable && <><button type="button" className="ms-btn ms-btn-ghost ms-btn-icon" aria-label="بالاتر" onClick={() => move(i, -1)}><ArrowUp size={14} aria-hidden /></button>
                      <button type="button" className="ms-btn ms-btn-ghost ms-btn-icon" aria-label="پایین‌تر" onClick={() => move(i, 1)}><ArrowDown size={14} aria-hidden /></button></>}
                    <button type="button" className="ms-btn ms-btn-ghost ms-btn-icon" aria-expanded={open === i} aria-label="چک‌لیست و راهنما" onClick={() => setOpen(open === i ? null : i)}><ChevronDown size={15} aria-hidden style={{ transform: open === i ? 'rotate(180deg)' : undefined }} /></button>
                    {editable && <button type="button" className="ms-btn ms-btn-ghost ms-btn-icon" aria-label="حذف ایستگاه" onClick={() => { commit(items.filter((_, j) => j !== i)); setOpen(null) }}><Trash2 size={14} aria-hidden /></button>}
                  </span>
                </div>
                {open !== i ? (it.checklist.length > 0 && <p className="ms-plan-peek">{faNum(it.checklist.length)} مورد برای بررسی{it.evidence.length ? ` · ${faNum(it.evidence.length)} مدرک/عکس لازم` : ''}</p>) : (
                  <div className="ms-plan-more">
                    <label><span>راهنما</span><textarea className="ms-textarea" rows={2} value={it.guidance} disabled={!editable} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, guidance: e.target.value } : x)))} onBlur={() => save(items)} /></label>
                    <label><span>چه چیزهایی بررسی شود (هر خط یک مورد)</span><textarea className="ms-textarea" rows={Math.max(3, it.checklist.length)} value={it.checklist.map((c) => c.text).join('\n')} disabled={!editable}
                      onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, checklist: e.target.value.split('\n').map((text, k) => ({ ...(x.checklist[k] ?? {}), text })) } : x)))}
                      onBlur={() => save(items.map((x, j) => (j === i ? { ...x, checklist: x.checklist.filter((c) => c.text.trim()) } : x)))} /></label>
                    <label><span>مدرک یا عکس لازم (هر خط یک مورد)</span><textarea className="ms-textarea" rows={2} value={it.evidence.join('\n')} disabled={!editable}
                      onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, evidence: e.target.value.split('\n') } : x)))}
                      onBlur={() => save(items.map((x, j) => (j === i ? { ...x, evidence: x.evidence.filter((v) => v.trim()) } : x)))} /></label>
                  </div>
                )}
              </div>
            ))}
          </section>
        )
      })}

      {editable && (
        <div className="ms-plan-add">
          {unused.length > 0 && <select className="ms-select" value="" aria-label="افزودن ایستگاه از الگو" onChange={(e) => e.target.value && addStation(e.target.value)}>
            <option value="">افزودن ایستگاه از الگو…</option>{unused.map((s) => <option key={s.key} value={s.key}>{s.title}</option>)}
          </select>}
          <button type="button" className="ms-btn ms-btn-sm" onClick={() => addStation('')}><Plus size={14} aria-hidden /> ایستگاه دلخواه</button>
        </div>
      )}

      {(check.errors.length > 0 || check.warnings.length > 0) && (
        <ul className="ms-plan-check">{check.errors.map((t) => <li key={t} className="bad">• {t}</li>)}{check.warnings.map((t) => <li key={t}>• {t}</li>)}</ul>
      )}
      {editable && <p className="ms-muted flex items-center gap-1.5 text-[11.5px]">{state === 'saving' ? <><Loader2 size={12} className="animate-spin" aria-hidden /> در حال ذخیره…</> : state === 'saved' ? <><Check size={12} aria-hidden /> برنامه ذخیره شد</> : state === 'error' ? <span style={{ color: 'var(--ms-bad)' }}>{err || 'ذخیره نشد'}</span> : <><Sparkles size={12} aria-hidden /> تغییرات خودکار ذخیره می‌شود. صبح هر روز سفر، برنامهٔ همان روز در سامانه و بله یادآوری می‌شود.</>}</p>}
    </div>
  )
}
