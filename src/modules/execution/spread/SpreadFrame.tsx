import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Grid3x3, HardHat, X } from 'lucide-react'
import { ReliefTitle } from '../../../components/common/ReliefTitle'
import { useAppTheme } from '../../../components/common/useAppTheme'
import { formatJalaliFa } from '../../../lib/jalali'
import { FORM_BY_KEY } from '../lib/formCatalog'
import { CREWS, crewLine, crewOf, headline, TABLE, type CrewId, type JointFacts, type MinuteFacts, type Mode, type SectionRow } from './spreadModel'
import { BLUR } from './spreadScene'
import day from './art/day-2880.webp'
import daySmall from './art/day-1920.webp'
import night from './art/night-2880.webp'
import nightSmall from './art/night-1920.webp'
import './spread.css'

const fa = (n: number, d = 0) => n.toLocaleString('fa-IR', { maximumFractionDigits: d })
export interface Shell { /** the module's shortcut bar */ actions: ReactNode; projectName: string; /** the module's other pages */ sections: { id: string; label: string; count: number }[]; onSection: (id: string) => void; /** pipeline / station switch of a hybrid project */ scope?: ReactNode }
export interface Ready { key: string; title: string; note: string; go?: { step: Mode; sec?: number; label: string } }
export interface SpreadData {
  wait: Partial<Record<Mode, number>>; rowsOf: (m: Mode) => number; lastOf: (c: CrewId) => string | null
  table: SectionRow[]; joints: JointFacts; minutes: MinuteFacts; ready: Ready[]; hasLine: boolean
}

/**
 * The line workbench on a computer: the pipeline spread seen from the side, every crew where it works, from the bulldozers
 * to the bund. A crew opens its own steps under the picture — the very steps, forms and signatures of the workbench, which
 * this frame neither changes nor hides. Before one is chosen the page answers three things: how far each section is, what
 * is ready to be recorded, and which minutes were left behind. The picture shows the order of the work, not a place on the
 * map. Phones and tablets keep the row of steps.
 */
export function SpreadFrame({ shell, data, mode, open, onOpen, onHome, controls, steps, onPaper, children }: {
  shell: Shell; data: SpreadData; mode: Mode; open: boolean; onOpen: (m: Mode, sec?: number) => void; onHome: () => void
  /** date and front */ controls: ReactNode; /** the open crew's steps */ steps: ReactNode; onPaper: (id: string) => void; children: ReactNode
}) {
  const { dark } = useAppTheme(), [left, setLeft] = useState(false), scroll = useRef<HTMLDivElement>(null)
  const crew = open ? crewOf(mode) : null, today = CREWS.reduce((t, c) => t + c.steps.reduce((s, m) => s + data.rowsOf(m), 0), 0)
  useEffect(() => { scroll.current?.scrollTo({ top: 0 }) }, [open, crew])
  const said = headline(data.joints, today, data.hasLine)
  // a crew opens on the first of its steps that has work waiting
  const enter = (id: CrewId) => { const c = CREWS.find((x) => x.id === id)!; onOpen(c.steps.find((s) => (data.wait[s] ?? 0) > 0) ?? c.steps[0]) }
  return (
    <div className="spr" dir="rtl" data-dark={dark || undefined} data-open={open || undefined}>
      <div className="spr-scroll" ref={scroll}>
        <div className="spr-view" style={{ backgroundImage: `url(${dark ? BLUR.night : BLUR.day})` }}>
          <div className="spr-frame"><Picture key={dark ? 'n' : 'd'} small={dark ? nightSmall : daySmall} large={dark ? night : day} /></div>
          <div className="spr-veil" />
          <header className="spr-top">
            <span className="spr-logo"><HardHat size={22} aria-hidden /></span>
            <div className="spr-id"><b>میز کار خط</b><small title={shell.projectName}>{shell.projectName}</small></div>
            <Sections shell={shell} />
            {open ? <button type="button" className="spr-btn" onClick={onHome}><Grid3x3 size={16} aria-hidden /> کل خط</button> : null}
            <div className="spr-name">{open ? controls : <ReliefTitle id="spr-letters" text="THE SPREAD" label="The Spread، گروه‌های کاری خط" width={400} />}</div>
            {shell.actions}
          </header>
          {!open && <>
            <section className="spr-say"><h1><em>{said.strong}</em> {said.rest}</h1><p>{said.detail}</p></section>
            <div className="spr-acts">{controls}<div className="spr-day"><button type="button" className="spr-btn" onClick={() => onOpen('site')}>وضعیت کارگاه</button><button type="button" className="spr-btn" onClick={() => onOpen('plan')}>سکشن‌بندی</button></div>{shell.scope}</div>
            {data.joints.buried > 0 && <button type="button" className="spr-flag" onClick={() => onOpen('repair')}>{fa(data.joints.buried)} سرجوش منتظر تعمیر در لولهٔ خوابانده‌شده</button>}
          </>}
          <nav className="spr-crews" aria-label="گروه‌های کاری خط">
            {CREWS.map((c) => { const l = crewLine(c.id, data.wait, c.steps.reduce((t, m) => t + data.rowsOf(m), 0), data.lastOf(c.id)); return <button key={c.id} type="button" aria-pressed={crew === c.id} onClick={() => enter(c.id)}><b>{c.label}</b><small data-tone={l.tone}>{l.text}</small></button> })}
          </nav>
        </div>
        {open ? <div className="spr-work">{steps}{children}</div> : (
          <div className="spr-low">
            <section><h2>هر سکشن تا کجا رفته؟</h2>{data.table.length ? <><p>هر خانه یک کار از یک سکشن است؛ با زدن آن، همان کار باز می‌شود.</p><Table rows={data.table} onOpen={onOpen} /></> : <p>پس از ریسهٔ اولین لوله‌ها، سکشن‌ها این‌جا دیده می‌شوند.</p>}</section>
            <section><h2>چه کاری آمادهٔ ثبت است؟</h2><ul className="spr-ready">{data.ready.map((r, i) => <li key={r.key}><span><b>{r.title}</b><small>{r.note}</small></span>{r.go && <button type="button" className="spr-btn" data-first={i === 0 || undefined} onClick={() => onOpen(r.go!.step, r.go!.sec)}>{r.go.label}</button>}</li>)}</ul></section>
            <section><h2>کدام صورتجلسه‌ها مانده؟</h2>
              <dl className="spr-left">
                <div><dt data-bad={data.minutes.unsent.length > 0 || undefined}>{fa(data.minutes.unsent.length)}</dt><dd>صورتجلسه پر شده ولی ارسال نشده{data.minutes.unsent[0] ? `؛ قدیمی‌ترین از ${formatJalaliFa(data.minutes.unsent[0].date)}` : ''}</dd></div>
                <div><dt>{fa(data.minutes.waiting)}</dt><dd>ارسال شده و منتظر بررسی ناظر</dd></div>
                <div><dt>{fa(data.minutes.empty)}</dt><dd>پیش‌نویس خالی، بدون هیچ ردیف</dd></div>
              </dl>
              {data.minutes.unsent.length > 0 && <button type="button" className="spr-btn" onClick={() => setLeft(true)}>دیدن و امضای مانده‌ها</button>}
            </section>
          </div>
        )}
      </div>
      {left && <LeftSheet minutes={data.minutes} onPaper={onPaper} onClose={() => setLeft(false)} />}
    </div>
  )
}

function Picture({ small, large }: { small: string; large: string }) {
  const [shown, setShown] = useState(false)
  return <img alt="" className="spr-pic" decoding="async" fetchPriority="high" src={small} srcSet={`${small} 1920w, ${large} 2880w`} sizes="100vw" data-shown={shown || undefined} onLoad={() => setShown(true)} />
}

/** the module's other pages, since this page takes the place of the module's own header */
function Sections({ shell }: { shell: Shell }) {
  const [on, setOn] = useState(false), ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!on) return
    const out = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOn(false) }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOn(false) }
    addEventListener('pointerdown', out); addEventListener('keydown', esc); return () => { removeEventListener('pointerdown', out); removeEventListener('keydown', esc) }
  }, [on])
  return (
    <div className="spr-sections" ref={ref}>
      <button type="button" className="spr-btn" aria-expanded={on} onClick={() => setOn(!on)}>بخش‌های اجرا <ChevronDown size={15} aria-hidden /></button>
      {on && <ul>{shell.sections.map((s) => <li key={s.id}><button type="button" onClick={() => { setOn(false); shell.onSection(s.id) }}>{s.label}{s.count > 0 && <i>{fa(s.count)}</i>}</button></li>)}</ul>}
    </div>
  )
}

/** sections across, works down; chainage grows to the right, as on the line strips and in the picture */
function Table({ rows, onOpen }: { rows: SectionRow[]; onOpen: (m: Mode, sec?: number) => void }) {
  const box = useRef<HTMLDivElement>(null), front = useMemo(() => rows.filter((r) => r.cells[1].v > 0).length, [rows])
  // more sections than fit: show the working front
  useEffect(() => { const el = box.current; if (el) el.scrollLeft = Math.max(0, (front / Math.max(1, rows.length)) * el.scrollWidth - el.clientWidth * .6) }, [front, rows.length])
  return (
    <div className="spr-table"><div className="spr-cells" ref={box} style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(23px, 1fr))` }}>
      {TABLE.map((t, i) => rows.map((r) => { const c = r.cells[i], what = `سکشن ${fa(r.sec)}، ${t.label}: ${fa(c.v * 100)}٪${c.n ? (c.bad ? `، ${fa(c.n)} سرجوش در تعمیر` : `، ${fa(c.n)} سرجوش منتظر`) : ''}`; return <button key={`${t.key}${r.sec}`} type="button" title={what} aria-label={what} data-bad={c.bad || undefined} data-wait={(c.n > 0 && !c.bad) || undefined} onClick={() => onOpen(c.step, r.sec)}><i style={{ transform: `scaleX(${c.v})` }} />{c.n > 0 && <b>{fa(c.n)}</b>}</button> }))}
      {rows.map((r) => <small key={r.sec}>{fa(r.sec)}</small>)}
    </div><div className="spr-names">{TABLE.map((t) => <span key={t.key}>{t.label}</span>)}<small>سکشن</small></div></div>
  )
}

function LeftSheet({ minutes, onPaper, onClose }: { minutes: MinuteFacts; onPaper: (id: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const el = ref.current; if (el && !el.open) el.showModal() }, [])
  return (
    <dialog ref={ref} className="spr-sheet" aria-labelledby="spr-sheet-t" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close() }}><div>
      <header><h2 id="spr-sheet-t">صورتجلسه‌های پرشدهٔ ارسال‌نشده</h2><button type="button" onClick={() => ref.current?.close()} aria-label="بستن"><X size={20} aria-hidden /></button></header>
      <p>هر برگ را باز کنید، ببینید و با امضای خودش بفرستید. ترتیب امضاها همان است که برای هر فرم تعریف شده.</p>
      <ul>{minutes.unsent.map((x) => <li key={x.id}><span><b>{x.form === 'work' ? 'گزارش وضعیت کارگاه' : FORM_BY_KEY[x.form]?.title ?? x.form}</b><small><bdi>{x.no}</bdi> · {formatJalaliFa(x.date)}{x.front && ` · ${x.front}`}{x.rows > 0 && ` · ${fa(x.rows)} ردیف`}</small></span><button type="button" className="spr-btn" onClick={() => { ref.current?.close(); onPaper(x.id) }}>باز کردن برگ</button></li>)}</ul>
    </div></dialog>
  )
}
