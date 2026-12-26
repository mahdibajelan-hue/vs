import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { HardHat, Loader2, Route } from 'lucide-react'
import { StorageErrorBanner } from '../../../components/Layout/StorageErrorBanner'
import { PictureZoom, usePictureCamera } from '../../../components/common/picture/PictureCamera'
import { ReliefTitle } from '../../../components/common/ReliefTitle'
import { useAppTheme } from '../../../components/common/useAppTheme'
import { fa, pct } from '../components/common'
import { isClimate, outlook } from '../lib/engine/outlook'
import { forecast } from '../lib/forecast'
import { outlookInputs } from '../lib/outlookData'
import { addDays, jalaliText } from '../lib/periods'
import { deviationDrivers } from '../lib/progress'
import type { ExecutionModel } from '../lib/useExecutionModel'
import type { ExTab } from '../ExecutionApp'
import { alongX, behind, END, headline, pace, SPANS, spansOf, spread, type Finish } from './buildModel'
import { BuildHome } from './BuildHome'
import { BuildPicture, type Tag } from './BuildPicture'
import { GapPanel } from './GapPanel'
import '../../../components/common/picture/placeFrame.css'
import './build.css'

const HIGH = 41.667
/** a line is drawn where the kind of work changes: recording, following, reporting */
const PART: Partial<Record<ExTab, number>> = { station: 1, daily: 1, review: 1, welds: 1, progress: 2, outlook: 2, plan: 2, assistant: 3, reports: 3, photos: 3, gaps: 3, settings: 3 }
const SHORT: Partial<Record<ExTab, string>> = { station: 'ایستگاه', welds: 'سرجوش‌ها', outlook: 'پیش‌بینی اتمام', plan: 'برنامهٔ کوتاه‌مدت', reports: 'گزارش‌ها', photos: 'عکس‌ها', gaps: 'کسری گزارش‌ها' }

/** The finish the crews of today lead to. It reads every daily report, so it is worked out after the page is on the screen. */
function useFinish(m: ExecutionModel, on: boolean): { finish: Finish | null; waiting: boolean } {
  const [got, setGot] = useState<{ m: ExecutionModel; finish: Finish | null } | null>(null)
  useEffect(() => {
    if (!on) return
    const t = setTimeout(() => {
      let finish: Finish | null = null
      try {
        const o = outlook({ ...outlookInputs(m), groupWeights: m.settings.groupWeights, today: m.today, scenario: { crews: {}, climate: isClimate(m.settings.climate) ? m.settings.climate : 'west_semi_arid', workDays: m.settings.workDays } })
        const date = o.finish ?? o.finishKnown, end = m.activities.filter((a) => a.active && a.approval === 'approved' && a.plannedEnd).map((a) => a.plannedEnd as string).sort().pop(), week = o.curve.find((p) => p.date >= addDays(m.today, 7))
        finish = { date, atLeast: !o.finish && !!o.finishKnown, slip: date && end ? Math.round((Date.parse(date) - Date.parse(end)) / 86400000) : null, weekGain: week && o.curve.length ? week.expected - o.curve[0].expected : null }
      } catch (e) { console.error('finish', e) }
      setGot({ m, finish })
    }, 60)
    return () => clearTimeout(t)
  }, [m, on])
  return { finish: got?.m === m ? got.finish : null, waiting: got?.m !== m }
}

/**
 * Execution on a computer: the project as a pipe laid over a valley, span by span, from the camp to the finish. The page says first
 * how far the approved work is from the plan and when it ends; a label opens what it speaks of, and every section of the module
 * opens under the same picture with the pages, forms and signatures it always had. The line workbench keeps its own page
 * (SpreadFrame); phones and tablets keep the row of tabs.
 */
export function BuildFrame({ sections, tab, badge, model: m, loading, failed, projects, projectId, locked, onProject, onTab, onGo, actions, scope, charts, children }: {
  sections: { id: ExTab; label: string }[]; tab: ExTab; badge: (t: ExTab) => number; model: ExecutionModel; loading: boolean; /** what to show when the data could not be read */ failed: ReactNode
  projects: { id: string; officialName: string }[]; projectId: string | null; locked: boolean; onProject: (id: string) => void
  onTab: (t: ExTab) => void; onGo: (t: ExTab, s?: string) => void; /** the module's shortcut bar */ actions: ReactNode; /** pipeline / station switch of a hybrid project */ scope?: ReactNode
  /** the panels of the dashboard, under the first page */ charts: ReactNode; /** the open section's page */ children: ReactNode
}) {
  const { dark } = useAppTheme(), box = useRef<HTMLDivElement>(null), kept = useRef(0), [gap, setGap] = useState(false)
  const home = tab === 'dashboard', shown = home && gap, open = !home || shown, name = projects.find((p) => p.id === projectId)?.officialName ?? '', live = !loading && !!projectId
  const started = live && (m.activities.length > 0 || m.reports.length > 0), approved = m.approved.overall, planned = started ? m.planned.overall : null, dev = planned == null ? null : approved - planned
  const { finish, waiting } = useFinish(m, started && home)
  const show = (v: boolean) => { if (v && !gap) kept.current = box.current?.scrollTop ?? 0; setGap(v) }
  useLayoutEffect(() => { box.current?.scrollTo({ top: shown ? 0 : kept.current }) }, [shown])
  useEffect(() => { setGap(false); kept.current = 0 }, [projectId])
  const pick = (t: ExTab) => { kept.current = 0; setGap(false); onTab(t); box.current?.scrollTo({ top: 0 }) }
  const go = (t: ExTab, s?: string) => { setGap(false); onGo(t, s) }
  const cam = usePictureCamera({ bar: 0, home: (f) => ({ x: 0, y: Math.min(0, f.vh - f.h), z: 1 }), near: null, off: open, scrolled: () => (box.current?.scrollTop ?? 0) > 1 })

  const drivers = useMemo(() => behind(started ? deviationDrivers({ activities: m.activities, baselines: m.baselines, blines: m.blines, reports: m.workReports, lines: m.workLines, asOf: m.today, groupWeights: m.settings.groupWeights, employer: (m.settings as unknown as { employerStep?: string }).employerStep === 'binding' ? 'binding' : 'off' }) : []), [m, started])
  const fc = useMemo(() => forecast({ curve: m.curve, actual: m.approved.overall, planned: m.planned.overall, activities: m.activities, today: m.today }), [m])
  const spans = spansOf(started ? approved : 0, planned), today = m.reports.filter((r) => r.reportDate === m.today && r.status !== 'draft').length
  const tags = useMemo((): Tag[] => {
    if (!started || open) return []
    const a = alongX(spans.solid / SPANS), b = alongX(spans.planned / SPANS), T: Omit<Tag, 'at'>[] = [
      { key: 'camp', name: 'کارگاه، امروز', value: fa(today), note: 'گزارش رسیده', tone: 'work', x: .932, y: .55, go: () => go('daily', 'line') },
      { key: 'done', name: 'تأییدشده', value: pct(approved, 1), note: 'کار', tone: 'ok', x: a, y: .485, go: () => go('progress') },
    ]
    if (dev != null && planned != null) {
      if (Math.abs(dev) >= .005) T.push({ key: 'gap', name: dev < 0 ? 'عقب از برنامه' : 'جلوتر از برنامه', value: fa(Math.abs(dev) * 100, 1), note: 'واحد درصد', tone: dev < 0 ? 'bad' : 'ok', x: (a + b) / 2, y: .5, go: () => show(true) })
      T.push({ key: 'plan', name: 'برنامهٔ امروز', value: pct(planned, 0), note: 'کار', tone: 'plan', x: b, y: .49, go: () => go('progress') })
    }
    const late = (finish?.slip ?? 0) > 0
    T.push({ key: 'end', name: 'پایان پیش‌بینی‌شده', value: waiting ? '…' : finish?.date ? jalaliText(finish.date) : 'نامعلوم', note: '', tone: late ? 'bad' : 'plan', x: END + .02, y: .46, go: () => go('outlook') })
    T.sort((p, q) => q.x - p.x)
    const at = spread(T.map((t) => t.x), .118, .105, .938)
    return T.map((t, i) => ({ ...t, at: at[i] }))
  }, [started, open, spans.solid, spans.planned, today, approved, planned, dev, finish, waiting]) // eslint-disable-line react-hooks/exhaustive-deps

  const band = useMemo((): CSSProperties | undefined => {
    if (!open) return undefined
    const z = shown ? 1.7 : 1, x = shown ? (alongX(spans.solid / SPANS) + alongX(Math.max(spans.solid, spans.planned) / SPANS)) / 2 : .5
    return { '--z': z, '--tx': Math.max(100 - 100 * z, Math.min(0, 50 - x * 100 * z)), '--ty': -.5 * HIGH * z } as CSSProperties
  }, [open, shown, spans.solid, spans.planned])
  const said = live ? headline({ approved, planned, finish, started }) : null
  const notes = useMemo((): Partial<Record<ExTab, [string, ('bad' | 'wait')?]>> => {
    const wait = badge('review'), drafts = m.reports.filter((r) => r.status === 'draft').length, back = badge('daily'), lost = badge('gaps')
    return {
      daily: back ? [`${fa(back)} برگشت‌خورده`, 'bad'] : drafts ? [`${fa(drafts)} پیش‌نویس`, 'wait'] : ['پیش‌نویسی نیست'], review: wait ? [`${fa(wait)} منتظر نظارت`, 'bad'] : ['منتظری نیست'], station: ['پایپینگ و تجهیزات'], welds: ['پروندهٔ جوش'],
      progress: [planned == null ? pct(approved, 1) : `${pct(approved, 1)} از ${pct(planned, 0)}`, dev != null && dev < -.03 ? 'bad' : undefined], outlook: ['تاریخ و اکیپ‌ها'], plan: ['سه هفتهٔ پیش رو'], assistant: ['پرسش از داده‌ها'], reports: ['چاپ و خروجی'], photos: ['گالری کارگاه'],
      gaps: lost ? [`${fa(lost)} مورد`, 'bad'] : ['کسری ندارد'], settings: ['نقش‌ها و پیمان'],
    }
  }, [m, approved, planned, dev]) // eslint-disable-line react-hooks/exhaustive-deps
  let part: number | undefined
  return (
    <div className="sup bld" dir="rtl" data-dark={dark || undefined} data-open={open || undefined}>
      <div className="sup-scroll" id="im-main" ref={box}>
        <div className="sup-view" style={band}>
          <div ref={cam.box} className="sup-cam pic-cam" {...(open ? {} : cam.hold)}><BuildPicture solid={spans.solid} planned={spans.planned} dark={dark} tags={tags} /></div>
          <div className="sup-veil" />
          <header className="sup-top">
            <span className="sup-logo"><HardHat size={22} aria-hidden /></span>
            <div className="sup-id"><b>مدیریت اجرا</b>{locked && <small title={name}>{name}</small>}</div>
            {!locked && projects.length > 0 && <select className="sup-select" value={projectId ?? ''} onChange={(e) => onProject(e.target.value)} aria-label="پروژه">{projects.map((p) => <option key={p.id} value={p.id}>{p.officialName}</option>)}</select>}
            {open && <button type="button" className="sup-btn" onClick={() => (home ? show(false) : pick('dashboard'))}><Route size={16} aria-hidden /> کل کار</button>}
            {scope}
            <i className="sup-gap" />
            {actions}
          </header>
          {!open && <>
            <div className="sup-name"><ReliefTitle id="bld-letters" text="THE BUILD" label="The Build، پیشرفت ساخت" width={390} /></div>
            {said && <section className="sup-say"><h1>{said.before}<em>{said.strong}</em>{said.rest}{said.second && <>؛<br />{said.second}</>}</h1>
              {started && <p>هر دهانه {fa(100 / SPANS, 1)}٪ کار است{planned != null && spans.planned > spans.solid && '؛ دهانه‌های شیشه‌ای از برنامه جا مانده‌اند'}.</p>}</section>}
            <PictureZoom cam={cam} />
          </>}
          <nav className="sup-nav" aria-label="بخش‌های مدیریت اجرا">
            {sections.filter((s) => s.id !== 'dashboard').map((s, i) => {
              const cut = i > 0 && PART[s.id] !== part; part = PART[s.id]
              const n = notes[s.id]
              return <button key={s.id} type="button" data-cut={cut || undefined} aria-pressed={tab === s.id} aria-label={s.label} title={s.label} onClick={() => pick(s.id)}><b>{SHORT[s.id] ?? s.label}</b><small data-tone={n?.[1]}>{live ? n?.[0] : ' '}</small></button>
            })}
          </nav>
        </div>
        <StorageErrorBanner />
        {failed ? <div className="im-root fn-root mt-root ex-root sup-page">{failed}</div>
          : loading ? <div className="sup-wait"><Loader2 className="animate-spin" aria-label="در حال بارگذاری" /></div>
          : !projectId ? <p className="sup-wait">{projects.length ? 'یک پروژه را از بالای صفحه انتخاب کنید.' : 'ابتدا از «اطلاعات پایه» یک پروژه تعریف کنید.'}</p>
          : !home ? <div className="im-root fn-root mt-root ex-root sup-page">{children}</div>
          : shown ? <GapPanel m={m} list={drivers.list} total={drivers.total} onGo={go} />
          : <>{started && <BuildHome m={m} list={drivers.list} speed={pace({ approved, plannedFinish: fc.plannedFinish, today: m.today, weekGain: finish?.weekGain ?? null, recentPerDay: fc.ratePerDay })} plannedFinish={fc.plannedFinish} waitingFinish={waiting} onGo={go} onGap={() => show(true)} />}<div className="im-root fn-root mt-root ex-root sup-page sup-charts">{charts}</div></>}
      </div>
    </div>
  )
}
