import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Orbit, X } from 'lucide-react'
import { ReliefTitle } from '../../../components/common/ReliefTitle'
import { homeCam } from '../../../components/common/picture/camera'
import { PictureZoom, usePictureCamera } from '../../../components/common/picture/PictureCamera'
import { useAppTheme } from '../../../components/common/useAppTheme'
import { STAGES } from '../../../components/Auth/radar/network/networkCore'
import { formatJalaliFa } from '../../../lib/jalali'
import { todayTehran } from '../../../lib/today'
import { between, daysTo, keyState, pointAt, roadOf, roadPath, saidOf, type GateKey, type GateView, type Road, type RoadGate } from './gatesModel'
import { BLUR, GATE_SPOTS, ROAD } from './gatesScene'
import day from './day-2560.webp'
import daySmall from './day-1920.webp'
import night from './night-2560.webp'
import nightSmall from './night-1920.webp'
import './gates.css'

const fa = (v: number) => Math.round(v).toLocaleString('fa-IR'), pct = (v: number | null) => (v == null ? '—' : `${fa(v)}٪`)
/** the short name on the picture; the full title is in the panel and the lists */
const short = (g: { code: string; title: string }) => STAGES[Number(g.code.slice(1)) - 1] ?? g.title
const late = (d: number) => (d > 0 ? `${fa(d)} روز دیرتر` : d < 0 ? `${fa(-d)} روز زودتر` : 'به‌موقع')
/** the height of the answers, which lie see-through over the foot of the picture */
const LOW = 208
/** the lowest and the highest gate in the picture, as shares of its height */
const FOOT = Math.max(...GATE_SPOTS.flatMap((g) => [g.a[1], g.b[1]])) + .02, HEAD = Math.min(...GATE_SPOTS.map((g) => g.top[1]))
type Panel = 'left' | 'delay' | 'time'
const TITLE: Record<Panel, string> = { left: 'کارهای جامانده پشت گیت‌ها', delay: 'زمان باز شدن گیت‌ها', time: 'زمان پروژه' }

/**
 * The lifecycle on a computer: the project as a mountain road with ten gates. The radar says where the problems are, the
 * dashboard whether the summit is reached; this page says which gate the project stands at, what opens it, and what work was
 * left behind the gates already passed. The picture is a rendered still (scripts/gates-scene); the road, the lights and the
 * names are drawn over it, and it is dragged and zoomed like a map. Data entry stays on the phases' own pages. Phones and tablets keep the orbit and the list.
 */
export function GatesPage({ view, projectName, picker, actions, onClassic }: { view: GateView | null; projectName: string; /** the project selector, outside a project */ picker: ReactNode; actions: ReactNode; onClassic: () => void }) {
  const { dark } = useAppTheme(), [near, setNear] = useState<number | null>(null), [open, setOpen] = useState<Panel | null>(null)
  const road = useMemo(() => (view ? roadOf(view) : null), [view]), said = road && saidOf(road, short), gate = near == null ? null : road?.gates[near] ?? null
  useEffect(() => { if (near == null) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setNear(null) }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [near])
  const cam = usePictureCamera({ bar: LOW, home: (f) => ({ ...homeCam(f, FOOT, HEAD, 130), x: 0 }), near: near == null ? null : GATE_SPOTS[near].at, room: (vw) => [Math.min(vw * .55, 560), vw * .88] })
  return (
    <div className="gt" dir="rtl" data-dark={dark || undefined}>
      <div className="gt-page">
        <div className="gt-view">
          <div ref={cam.box} className="gt-scene pic-cam" data-near={near != null || undefined} style={{ backgroundImage: `url(${dark ? BLUR.night : BLUR.day})`, '--ground': `url(${dark ? nightSmall : daySmall})` } as CSSProperties} {...cam.hold}>
            <Picture key={dark ? 'night' : 'day'} small={dark ? nightSmall : daySmall} large={dark ? night : day} />
            {road && <><Lines road={road} />{road.gates.map((g, i) => <Chip key={g.code} g={g} i={i} onOpen={() => setNear(i)} hidden={near != null} />)}</>}
          </div>
          <div className="gt-veil" />
          <header className="gt-top">
            <span className="gt-logo"><Orbit size={22} aria-hidden /></span>
            <div className="gt-id"><b>چرخهٔ عمر پروژه</b>{picker ?? <small title={projectName}>{projectName}</small>}</div>
            <div className="gt-name"><ReliefTitle id="gt-letters" text="THE GATES" label="The Gates، دروازه‌های پروژه" width={400} /></div>
            {actions}
          </header>
          <section className="gt-say" aria-busy={!view}>
            {said ? <><h1 data-tone={said.tone}><em>{said.strong}</em> {said.rest}</h1><p>{said.detail}</p></> : <h1>در حال خواندن گیت‌های پروژه…</h1>}
            {road?.current && <Keys g={road.current} />}
          </section>
          <PictureZoom cam={cam} bottom={LOW + (gate ? 24 : 76)} />
          {view && !gate && <button type="button" className="gt-btn gt-classic" onClick={onClassic}>نمای مدار و فهرست مراحل</button>}
          {gate && view && <Near g={gate} onEnter={() => view.select(gate.code)} onBack={() => setNear(null)} />}
        </div>
        {road ? <Answers road={road} onOpen={setOpen} /> : <div className="gt-low" />}
      </div>
      {open && road && view && <Sheet title={TITLE[open]} onClose={() => setOpen(null)}>{open === 'left' ? <LeftList road={road} onOpen={view.select} /> : open === 'delay' ? <DelayTable road={road} onOpen={view.select} /> : <TimeList view={view} />}</Sheet>}
    </div>
  )
}

function Picture({ small, large }: { small: string; large: string }) {
  const [shown, setShown] = useState(false)
  return <img alt="" draggable={false} decoding="async" fetchPriority="high" src={small} srcSet={`${small} 1920w, ${large} 2560w`} sizes="max(100vw, 140vh)" data-shown={shown || undefined} onLoad={() => setShown(true)} />
}

const W = 1600, H = 900, xy = (p: [number, number]) => `${(p[0] * W).toFixed(1)} ${(p[1] * H).toFixed(1)}`
const mix = (a: [number, number], b: [number, number], f: number): [number, number] => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
function Lines({ road }: { road: Road }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      {road.gates.map((g, k) => {
        const s0 = k / 10, len = 1 / 10, w = 3 + Math.max(0, pointAt(ROAD, s0 + len / 2)[1] - .24) * 13, dash = { strokeWidth: w, strokeDasharray: `${w * .9} ${w * .8}` }
        // a passed gate without a figure: the road up to it was travelled, only the share is unknown
        const done = g.actual == null ? (g.state === 'passed' ? 1 : 0) : Math.min(1, g.actual / 100), m = s0 + len * done, plan = g.planned == null ? 0 : s0 + len * Math.min(1, g.planned / 100), here = pointAt(ROAD, m)
        return <g key={g.code}>
          {done > 0 && <path className="gt-done" d={roadPath(ROAD, s0, m, W, H)} style={{ strokeWidth: w }} />}
          {done > 0 && g.state === 'current' && <path className="gt-flow" d={roadPath(ROAD, s0, m, W, H)} style={{ strokeWidth: w * .3 }} />}
          {g.left > 4 && <path className="gt-left" d={roadPath(ROAD, m + .003, s0 + len - .003, W, H)} style={dash} />}
          {g.state === 'current' && plan > m + .005 && <path className="gt-gap" d={roadPath(ROAD, m, plan, W, H)} style={dash} />}
          {g.state === 'current' && <circle className="gt-here" cx={here[0] * W} cy={here[1] * H} r={w * 1.05} />}
        </g>
      })}
      {road.gates.map((g, k) => {
        const q = GATE_SPOTS[k], h = Math.abs(q.a[1] - q.ta[1]) * H, frame = `M${xy(q.a)}L${xy(q.ta)}L${xy(q.tb)}L${xy(q.b)}`, open = g.gate === 'conditional'
        return <g key={g.code} className={`gt-arch is-${open ? 'cond' : g.state}`}>
          <path className="gt-fill" d={`${frame}Z`} /><path d={frame} style={{ strokeWidth: Math.max(2, h * .05) }} />
          {g.state === 'current' && !open && [.3, .62].map((f) => { const d = `M${xy(mix(q.a, q.ta, f))}L${xy(mix(q.b, q.tb, f))}`; return <g key={f}><path d={d} style={{ strokeWidth: h * .11 }} /><path className="gt-stripe" d={d} style={{ strokeWidth: h * .11, strokeDasharray: `${h * .12} ${h * .14}` }} /></g> })}
        </g>
      })}
    </svg>
  )
}

const stateOf = (g: RoadGate) => (g.gate === 'conditional' ? 'مشروط' : g.gate === 'blocked' ? 'مسدود' : g.state === 'passed' ? 'باز' : g.state === 'current' ? (g.ready ? 'آمادهٔ تصمیم' : 'بسته') : '')
const when = (g: RoadGate) => (g.state === 'passed' ? (g.passedOn ? `باز شد ${formatJalaliFa(g.passedOn)}${g.delay == null ? '' : `، ${late(g.delay)}`}` : 'باز شده است') : g.plannedFinish ? `برنامهٔ باز شدن ${formatJalaliFa(g.plannedFinish)}` : 'تاریخ برنامه ثبت نشده')
function Chip({ g, i, hidden, onOpen }: { g: RoadGate; i: number; hidden: boolean; onOpen: () => void }) {
  const [x, y] = GATE_SPOTS[i].top, s = g.state === 'current' || g.gate === 'blocked' ? stateOf(g) : ''
  return (
    <button type="button" className={`gt-gate is-${g.state}`} style={{ left: `${x * 100}%`, top: `${y * 100}%` }} onClick={onOpen} tabIndex={hidden ? -1 : undefined} aria-label={`گیت ${fa(g.n)}، ${g.title}${stateOf(g) && `، ${stateOf(g)}`}`}>
      <span><i>{fa(g.n)}</i><b>{short(g)}{s && `، ${s}`}</b>{g.left > 0 && <u>{pct(g.actual)}</u>}</span>
      <div className="gt-tip">{g.actual == null ? 'درصد کار ثبت نشده' : `انجام‌شده ${pct(g.actual)}، برنامه ${pct(g.planned)}`}<br />{when(g)}</div>
    </button>
  )
}

const WORD = { criterion: { ok: 'تأیید شده', wait: 'منتظر تأیید', bad: 'ناموفق', open: 'انجام نشده' }, output: { ok: 'تأیید شده', wait: 'در بررسی', bad: 'رد شده', open: '' } }
function Rows({ kind, rows }: { kind: 'criterion' | 'output'; rows: GateKey[] }) {
  return <ul>{rows.map((r, i) => { const s = keyState(kind, r.status), w = WORD[kind][s]; return <li key={i} data-s={s}><i /><span>{r.title}{w && <small> · {w}</small>}</span></li> })}</ul>
}
/** Only the mandatory criteria open a gate; the outputs are listed apart, for information. */
function Keys({ g }: { g: RoadGate }) {
  const left = g.criteria.filter((c) => keyState('criterion', c.status) !== 'ok').length
  return (
    <div className="gt-key">
      <h2>{!g.criteria.length ? 'این گیت معیار الزامی ندارد' : left ? `گیت با تأیید ${fa(left)} معیار باز می‌شود` : 'همهٔ معیارهای گیت تأیید شده'}</h2>
      <Rows kind="criterion" rows={g.criteria.slice(0, 4)} />
      {g.outputs.length > 0 && <><h3>مدارک این مرحله <small>{fa(g.outputs.filter((o) => keyState('output', o.status) === 'ok').length)} از {fa(g.outputs.length)} تأیید شده</small></h3><Rows kind="output" rows={g.outputs.slice(0, 5)} /></>}
    </div>
  )
}

function Near({ g, onEnter, onBack }: { g: RoadGate; onEnter: () => void; onBack: () => void }) {
  const go = useRef<HTMLButtonElement>(null)
  useEffect(() => { go.current?.focus({ preventScroll: true }) }, [])
  return (
    <aside className="gt-near" aria-label={g.title}>
      <h3>گیت {fa(g.n)}: {g.title}</h3>{g.gateName && <p>{g.gateName}</p>}
      <dl><div><dt>انجام‌شده</dt><dd>{pct(g.actual)}</dd></div><div><dt>برنامه</dt><dd>{pct(g.planned)}</dd></div></dl>
      <p>{when(g)}{g.late && <>. قدیمی‌ترین کار باز: «{g.late.title}»، <em>{fa(g.late.days)} روز</em> گذشته از مهلت</>}</p>
      <footer><button ref={go} type="button" className="is-go" onClick={onEnter}>ورود به صفحهٔ این مرحله</button><button type="button" onClick={onBack}>برگشت</button></footer>
    </aside>
  )
}

function Answers({ road, onOpen }: { road: Road; onOpen: (p: Panel) => void }) {
  const c = road.current, dated = road.passed.filter((g) => g.delay != null), top = Math.max(1, ...dated.map((g) => Math.abs(g.delay ?? 0))), left = c && daysTo(c, todayTehran()), more = road.behind.length - 4
  return (
    <div className="gt-low">
      <button type="button" onClick={() => onOpen('left')}>
        <h2>کارهای جامانده پشت گیت‌ها</h2>
        <p>{road.behind.length ? `آبی انجام‌شده، زرد مانده${more > 0 ? `؛ و ${fa(more)} مرحلهٔ دیگر` : ''}` : road.unknown ? 'درصد کار مراحل ردشده ثبت نشده است' : road.passed.length ? 'کاری پشت گیت‌های بازشده نمانده است' : 'هنوز گیتی باز نشده است'}</p>
        <div className="gt-behind">{road.behind.slice(0, 4).map((g) => <div key={g.code}><span>{short(g)}</span><s><i style={{ width: `${g.actual}%` }} /></s><span>{g.late ? `${fa(g.late.days)} روز دیر` : 'بدون دیرکرد'}</span></div>)}</div>
      </button>
      <button type="button" onClick={() => onOpen('delay')}>
        <h2>گیت‌ها چند روز دیر باز شدند؟</h2><p>{dated.length ? `نسبت به تاریخ برنامه${dated.some((g) => (g.delay ?? 0) < 0) ? '؛ منفی یعنی زودتر' : ''}` : 'هنوز گیتی با تاریخ برنامه باز نشده است'}</p>
        <div className="gt-bars">{dated.map((g) => { const d = g.delay ?? 0; return <span key={g.code} data-ok={d <= 0 || undefined} title={late(d)}>{d > 0 ? fa(d) : d < 0 ? `${fa(-d)}−` : 'به‌موقع'}<i style={{ height: `${(Math.abs(d) / top) * 48}px` }} /><small>گیت {fa(g.n)}</small></span> })}</div>
      </button>
      <button type="button" onClick={() => onOpen('time')}>
        <h2>{c ? `تا گیت «${short(c)}»` : 'زمان پروژه'}</h2>
        {!c ? <p>همهٔ گیت‌ها باز شده‌اند</p> : <>
          {left == null ? <p>تاریخ برنامهٔ این گیت ثبت نشده است</p> : <p className="gt-big" data-past={left < 0 || undefined}>{fa(Math.abs(left))} روز <small>{left < 0 ? 'از مهلت گذشته' : 'مهلت'}، {formatJalaliFa(c.plannedFinish)}</small></p>}
          <p>{c.actual == null ? 'درصد کار این مرحله ثبت نشده است' : c.planned != null && c.planned - c.actual >= 1 ? `کار ${pct(c.actual)} است و باید ${pct(c.planned)} می‌بود` : `کار ${pct(c.actual)} است، مطابق برنامه یا جلوتر`}</p>
          {c.actual != null && <div className="gt-track"><i style={{ width: `${Math.min(100, c.actual)}%` }} />{c.planned != null && c.planned > 0 && <u style={{ right: `${Math.min(99, c.planned)}%` }} />}</div>}</>}
      </button>
    </div>
  )
}

function LeftList({ road, onOpen }: { road: Road; onOpen: (code: string) => void }) {
  const rows = [...road.behind, ...(road.current?.late ? [road.current] : [])]
  if (!rows.length) return <p>{road.unknown ? 'درصد کار مراحل ردشده ثبت نشده است؛ آن را در جدول زمانی هر مرحله ثبت کنید.' : road.passed.length ? 'کاری پشت گیت‌های بازشده نمانده است.' : 'هنوز گیتی باز نشده است.'}</p>
  return <><p>در هر مرحله قدیمی‌ترین کار باز آمده است. برای دیدن و به‌روز کردن کارها روی مرحله بزنید.</p><div className="gt-rows">{rows.map((g) => <button key={g.code} type="button" onClick={() => onOpen(g.code)}><b>گیت {fa(g.n)}: {g.title}</b><span>{g.late ? g.late.title : 'کار دیرشده‌ای ندارد'}</span><small>{pct(g.actual)} انجام‌شده{g.state === 'current' && '، مرحلهٔ جاری'}</small>{g.late && <em>{fa(g.late.days)} روز دیر</em>}</button>)}</div></>
}
function DelayTable({ road, onOpen }: { road: Road; onOpen: (code: string) => void }) {
  return <table className="gt-table"><thead><tr><th>گیت</th><th>برنامه</th><th>باز شدن</th><th>اختلاف</th></tr></thead><tbody>{road.gates.map((g) => <tr key={g.code}><td><button type="button" onClick={() => onOpen(g.code)}>{fa(g.n)}. {g.title}</button></td><td>{g.plannedFinish ? formatJalaliFa(g.plannedFinish) : '—'}</td><td>{g.passedOn ? formatJalaliFa(g.passedOn) : stateOf(g) || '—'}</td><td>{g.delay == null ? '—' : late(g.delay)}</td></tr>)}</tbody></table>
}
function TimeList({ view }: { view: GateView }) {
  const p = view.plan, today = todayTehran(), date = (v: string | null) => (v ? formatJalaliFa(v) : '—'), span = (v: number | null) => (v == null ? '—' : `${fa(v)} روز`), last = view.phases.at(-1)?.plannedFinish ?? null, off = between(p.finish, last)
  const rows: [string, string][] = [['پیشرفت کل', `${pct(view.overall.actual)} از برنامهٔ ${pct(view.overall.planned)}`], ['ابلاغ پروژه', date(p.ordered)], ['شروع برنامه‌ای', date(p.start)], ['پایان قرارداد', date(p.finish)], ['پیش‌بینی پایان', date(p.forecast)], ['برنامهٔ گیت آخر', date(last)], ['مدت برنامه‌ای', span(between(p.start, p.finish))], ['سپری‌شده', span(p.start ? Math.max(0, between(p.start, today) ?? 0) : null)], ['مانده تا پایان پیش‌بینی‌شده', span(between(today, p.forecast))]]
  return <><dl className="gt-facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>{off != null && off > 0 && <p>برنامهٔ گیت آخر {fa(off)} روز پس از پایان قرارداد است؛ اگر دورهٔ نگهداری و تسویه در قرارداد نیست، این فاصله طبیعی است.</p>}</>
}

function Sheet({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const el = ref.current; if (el && !el.open) el.showModal() }, [])
  return <dialog ref={ref} className="gt-sheet" aria-labelledby="gt-sheet-t" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close() }}><div><header><h2 id="gt-sheet-t">{title}</h2><button type="button" onClick={() => ref.current?.close()} aria-label="بستن"><X size={20} aria-hidden /></button></header>{children}</div></dialog>
}
