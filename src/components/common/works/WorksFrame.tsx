import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react'
import { Loader2, Mountain, type LucideIcon } from 'lucide-react'
import { StorageErrorBanner } from '../../Layout/StorageErrorBanner'
import { PictureZoom, usePictureCamera } from '../picture/PictureCamera'
import { spread } from '../picture/spread'
import { ReliefTitle } from '../ReliefTitle'
import { useAppTheme } from '../useAppTheme'
import { useScene, type Point, type SceneKind } from './useScene'
export type { Point }
import '../picture/placeFrame.css'
import './works.css'

export type Tone = 'ok' | 'bad' | 'wait' | 'run' | 'still'
/** a label of the picture: what stands at a point of it, and what opens there */
export interface Mark { key: string; name: string; value: string; note?: string; tone: Tone; x: number; y: number; go?: () => void }
export interface Section<T extends string> { id: T; label: string; /** the name in the strip, when the full one is long */ short?: string; note?: string; tone?: 'bad' | 'wait'; /** a line before it: the kind of work changes */ cut?: boolean }
/** the sentence over the picture: where the work stands, then what is wrong with it, and how to read the picture */
export interface Said { first: string; strong: string; note?: string }
const HIGH = 41.667, NAMES = .768
const STILL: Record<string, string> = import.meta.glob('./art/*.webp', { eager: true, query: '?url', import: 'default' })

/**
 * The page of a control module on a computer, one frame for the family (testing, route stations, start-up, schedule, risks, stakeholders, issues, quality, both designs, health): the work
 * as a place, what is wrong said in one sentence, labels that open what they speak of, the sections at the picture's foot, then
 * what holds the work back, what to do today and the figures. Every section opens under the same picture with the pages, forms
 * and signatures it always had. Phones and tablets keep the row of tabs. The look is placeFrame.css; colours come from works.css.
 */
export function WorksFrame<I, T extends string>({ kind, data, marks, word, wide, label, icon: Icon, title, project, picker, sections, tab, home, onTab, onHome, back, said, live, wait, message, actions, extra, low, charts, children }: {
  kind: SceneKind; /** what the picture is drawn from; null until it is known */ data: object | null; marks: (info: I) => Mark[]
  /** the name in capitals, its drawn width and how it is read out */ word: string; wide: number; label: string
  icon: LucideIcon; title: string; project: string; /** a list to choose the project from, when the page is not opened for one */ picker?: ReactNode
  sections: Section<T>[]; tab: T; /** the first page is shown (not one of the sections, nor a record opened from it) */ home: boolean; onTab: (t: T) => void; onHome: () => void; /** the name of the way back */ back: string
  said: Said | null; /** the figures are there */ live: boolean; wait: boolean; /** shown instead of the page: no project, tables missing… */ message?: ReactNode
  actions: ReactNode; /** something more on the picture (the row of the stations) */ extra?: ReactNode; /** the columns and figures under the picture */ low?: ReactNode; /** the module's own dashboard, under them */ charts?: ReactNode; /** the open section */ children?: ReactNode
}) {
  const { dark } = useAppTheme(), box = useRef<HTMLDivElement>(null), kept = useRef(0), open = !home
  const scene = useScene<I>(kind, live ? data : null, dark), still = STILL[`./art/${kind}-${dark ? 'night' : 'day'}.webp`]
  useLayoutEffect(() => { box.current?.scrollTo({ top: home ? kept.current : 0 }) }, [home, tab])
  useEffect(() => { kept.current = 0 }, [project])
  const pick = (t: T) => { if (home) kept.current = box.current?.scrollTop ?? 0; onTab(t) }
  const cam = usePictureCamera({ bar: 0, home: (f) => ({ x: 0, y: Math.min(0, f.vh - f.h), z: 1 }), near: null, off: open, scrolled: () => (box.current?.scrollTop ?? 0) > 1 })
  const tags = useMemo(() => {
    if (open || !live || !scene.info) return []
    const T = marks(scene.info).sort((a, b) => b.x - a.x), at = spread(T.map((t) => t.x), Math.min(T.length > 6 ? .1 : .106, .86 / Math.max(1, T.length - 1)), .062, .945)
    return T.map((t, i) => ({ ...t, at: at[i] }))
  }, [open, live, scene.info, marks])
  return (
    <div className="sup wk" data-of={kind} dir="rtl" data-dark={dark || undefined} data-open={open || undefined}>
      <div className="sup-scroll" id="im-main" ref={box} onScroll={() => { if (home) kept.current = box.current?.scrollTop ?? 0 }}>
        <div className="sup-view" style={open ? { '--z': 1, '--tx': 0, '--ty': -.52 * HIGH } as CSSProperties : undefined}>
          <div ref={cam.box} className="sup-cam pic-cam" {...(open ? {} : cam.hold)}>
            <div className="sup-pic wk-pic" data-drawn={!!scene.url || undefined} data-failed={scene.failed || (live && !data) || undefined}>
              {still && <img className="wk-still" src={still} alt="" draggable={false} />}
              {scene.url && <img key={scene.url} className="wk-scene" src={scene.url} alt="" draggable={false} decoding="async" />}
              {tags.map((t) => <button key={t.key} type="button" className="sup-tag wk-tag" data-tone={t.tone} disabled={!t.go} style={{ left: `${t.x * 100}%`, top: `${Math.min(t.y, NAMES - .02) * 100}%`, '--stem': Math.max(.02, NAMES - t.y) * HIGH, '--shift': (t.at - t.x) * 100 } as CSSProperties} onClick={t.go}><i aria-hidden /><span><em>{t.name}</em><b>{t.value}{t.note && <> <small>{t.note}</small></>}</b></span></button>)}
            </div>
          </div>
          <div className="sup-veil" />
          <header className="sup-top">
            <span className="sup-logo"><Icon size={22} aria-hidden /></span>
            <div className="sup-id"><b>{title}</b>{!picker && <small title={project}>{project || '—'}</small>}</div>
            {picker}
            {open && <button type="button" className="sup-btn" onClick={onHome}><Mountain size={16} aria-hidden /> {back}</button>}
            <i className="sup-gap" />
            {actions}
          </header>
          {!open && <>
            <div className="sup-name" style={{ '--wide': wide } as CSSProperties}><ReliefTitle id={`wk-${kind}`} text={word} label={label} width={wide} /></div>
            {live && said && <section className="sup-say"><h1>{said.first}؛<br /><em>{said.strong}</em></h1>{said.note && <p>{said.note}</p>}</section>}
            {extra}
            <PictureZoom cam={cam} />
            {scene.busy && live && <p className="wk-busy" role="status"><Loader2 size={14} className="animate-spin" aria-hidden /> تصویر از روی دادهٔ پروژه ساخته می‌شود…</p>}
            {scene.failed && live && <p className="wk-busy">نمای نمونه؛ این مرورگر تصویر پروژه را نمی‌سازد. عددها درست‌اند.</p>}
          </>}
          <nav className="sup-nav" aria-label={`بخش‌های ${title}`}>
            {sections.map((s) => <button key={s.id} type="button" data-cut={s.cut || undefined} aria-pressed={open && tab === s.id} aria-label={s.label} title={s.label} onClick={() => pick(s.id)}><b>{s.short ?? s.label}</b><small data-tone={s.tone}>{live ? s.note : ' '}</small></button>)}
          </nav>
        </div>
        <StorageErrorBanner />
        {message ? <div className="sup-wait">{message}</div>
          : wait ? <div className="sup-wait"><Loader2 className="animate-spin" aria-label="در حال بارگذاری" /></div>
          : home ? <>{low}{charts && <div className="sup-page sup-charts">{charts}</div>}</>
          : <div className="sup-page">{children}</div>}
      </div>
    </div>
  )
}

// ── what stands under the picture ────────────────────────────────────────────
export interface Row { key: string; name: string; /** 0–100 */ value: number; text: string; tone?: Tone; /** where the plan is, 0–100 */ plan?: number | null; go?: () => void }
export function Bars({ rows }: { rows: Row[] }) {
  return <ul className="wk-bars">{rows.map((r) => { const body = <><b title={r.name}>{r.name}</b><u aria-hidden><i style={{ width: `${Math.max(r.value > 0 ? 2 : 0, Math.min(100, r.value))}%` }} />{r.plan != null && <s style={{ insetInlineStart: `${Math.min(99, r.plan)}%` }} />}</u><em>{r.text}</em></>; return <li key={r.key} data-tone={r.tone}>{r.go ? <button type="button" onClick={r.go}>{body}</button> : <span>{body}</span>}</li> })}</ul>
}
export interface Todo { key: string; title: string; note: string; door: string; go: () => void }
export function Todos({ list, none }: { list: Todo[]; none: string }) {
  return list.length ? <ul className="sup-todo">{list.slice(0, 3).map((t, i) => <li key={t.key}><span><b>{t.title}</b><small>{t.note}</small></span><button type="button" className="sup-btn" data-first={i === 0 || undefined} onClick={t.go}>{t.door}</button></li>)}</ul> : <p>{none}</p>
}
export type Fact = [string, string, (() => void)?]
export function Low({ columns, facts }: { columns: [title: string, note: string, body: ReactNode][]; facts: Fact[] }) {
  return <><div className="sup-low">{columns.map(([h, p, body]) => <section key={h}><h2>{h}</h2>{p && <p>{p}</p>}{body}</section>)}</div>
    <dl className="sup-facts">{facts.map(([k, v, go]) => <div key={k}><dt>{k}</dt><dd>{go ? <button type="button" onClick={go}>{v}</button> : v}</dd></div>)}</dl></>
}
