import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { ArrowLeft, History, Radar, Search } from 'lucide-react'
import { useMasterDataStore } from '../../../../modules/masterdata/store/useMasterDataStore'
import { PROJECT_STATUS_LABEL_FA } from '../../../../modules/masterdata/types'
import { ModuleHeaderActions } from '../../../common/ModuleHeaderActions'
import { timeElapsed } from '../projectNav'
import { usePickerProjects } from '../usePickerProjects'
import { EXECUTION, STAGES, kindName, netGroups, plain, spotOf, type GroupBy, type NetGroup, type NetProject, type Placed } from './networkCore'
import air from './air.webp'
import './projectNetwork.css'

const fa = (n: number) => n.toLocaleString('fa-IR')
const COLORS = ['#58c4ff', '#ffc454', '#5fdca6', '#b9a2ff', '#a9d85a', '#ff9fd0', '#6fe0dc', '#ffb38a']
const TABS: [GroupBy, string][] = [['program', 'طرح'], ['portfolio', 'سبد'], ['kind', 'نوع پروژه']]
/** room for the arrow on the left, and the rows' heights */
const EDGE = 78, GROUP_H = 84, ROW_H = 74, TRAIN = 66
const SHORT = ['تعریف', 'شفاف‌سازی', 'برنامه', 'مشاور', 'پایه', 'مناقصه', 'اجرا', 'راه‌اندازی', 'نگهداری', 'تسویه']
type Go = (stage: number, share: number) => number
const vars = (o: Record<string, string | number>) => o as CSSProperties
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * The radar's front page on a computer: the projects as a network of lines seen from the air. Every line is a programme (or a
 * portfolio, or a kind of project) running from definition to settlement; the circles count the projects standing in each
 * stage. A click branches the line into its projects, each a train on its own track. Always dark, like the home page; phones
 * and tablets keep the cards (RadarProjectPicker).
 */
export function ProjectNetwork({ onPick, onBack }: { onPick: (id: string) => void; onBack: () => void }) {
  const { loaded, projects, recentIds, progress, ordered } = usePickerProjects()
  const portfolios = useMasterDataStore((s) => s.portfolios), programs = useMasterDataStore((s) => s.programs)
  const [by, setBy] = useState<GroupBy>('program'), [q, setQ] = useState(''), [picked, setPicked] = useState<string | null | undefined>(undefined)
  const map = useRef<HTMLDivElement>(null), bubbles = useRef(new Map<string, DOMRect>())
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => { const el = map.current; if (!el) return; const read = () => setWidth(el.clientWidth); read(); const o = new ResizeObserver(read); o.observe(el); return () => o.disconnect() }, [])

  const list = useMemo(() => ordered.map((p): NetProject => {
    const prog = programs.find((x) => x.id === p.programId), port = portfolios.find((x) => x.id === (p.portfolioId ?? prog?.portfolioId)), code = p.projectIdCode || p.projectCode
    return { id: p.id, name: p.officialName, code, program: prog?.name ?? '', portfolio: port?.name ?? '', kind: kindName(p.projectCategory, p.officialName), status: p.status, progress: progress?.get(p.id) ?? null, find: plain([p.officialName, p.shortName, p.projectCode, p.projectIdCode, p.location, prog?.name, port?.name].filter(Boolean).join(' ')) }
  }), [ordered, programs, portfolios, progress])
  const spent = useMemo(() => new Map(projects.map((p) => [p.id, timeElapsed(p)])), [projects])
  const groups = useMemo(() => netGroups(list, by), [list, by])
  const colorOf = useMemo(() => new Map(groups.flatMap((g, i) => [...g.placed.map((x) => x.p), ...g.unplaced].map((p) => [p.id, COLORS[i % COLORS.length]]))), [groups])
  // a single line has nothing to be compared with: it stands open until the person closes it
  const open = picked === undefined ? (groups.length === 1 ? groups[0].key : null) : picked
  const needle = plain(q), found = needle ? list.filter((p) => p.find.includes(needle)) : null
  const recent = recentIds.map((id) => list.find((p) => p.id === id)).filter((p) => p != null).slice(0, 3)

  // names on the right; the execution stage, where most projects stand, is drawn two to three times as wide as the others
  const small = width < 1240, NAMES = small ? 310 : 420, WIDE = small ? 2 : 3.1, base = width - NAMES
  const unit = Math.max(0, base - EDGE) / (STAGES.length - 1 + WIDE), wide = (s: number) => unit * (s === EXECUTION ? WIDE : 1)
  const x: Go = (stage, share) => base - unit * (stage - 1 + (stage > EXECUTION ? WIDE - 1 : 0)) - wide(stage) * share
  const toggle = (g: NetGroup) => { bubbles.current = new Map([...(map.current?.querySelectorAll<HTMLElement>(`[data-group="${CSS.escape(g.key)}"] .pn-stop`) ?? [])].map((e) => [e.dataset.stage!, e.getBoundingClientRect()])); setPicked(open === g.key ? null : g.key) }
  const change = (k: GroupBy) => { setBy(k); setPicked(undefined) }
  // Enter pressed before the projects have arrived is kept, and opens the first match as soon as they do
  const [entered, setEntered] = useState(false), first = found?.[0]?.id
  const enter = (e: KeyboardEvent) => { if (e.key !== 'Enter' || !needle) return; if (first) onPick(first); else if (!loaded) setEntered(true) }
  useEffect(() => { if (!entered) return; if (first) onPick(first); if (first || loaded) setEntered(false) }, [entered, first, loaded]) // eslint-disable-line react-hooks/exhaustive-deps

  // every row is placed by its own height, so an opened line pushes the ones below it down
  const rows: React.ReactNode[] = []; let y = 14
  const track = (t: Placed, i: number, color: string, from: 'group' | 'row' | null) => { rows.push(<Track key={`p${t.p.id}`} {...t} i={i} y={y} x={x} width={width} base={base} color={color} from={from} spent={spent.get(t.p.id) ?? null} bubbles={bubbles.current} onPick={onPick} />); y += ROW_H }
  const chips = (key: string, l: NetProject[]) => { if (!l.length) return; rows.push(<Unplaced key={key} y={y} list={l} known={progress !== undefined} onPick={onPick} />); y += Math.ceil(l.length / 2) * 52 + 46 }
  if (width && found) {
    const hit = found.flatMap((p) => { const at = spotOf(p.progress); return at ? [{ p, at }] : [] })
    hit.forEach((t, i) => track(t, i, colorOf.get(t.p.id) ?? COLORS[0], null)); chips('none', found.filter((p) => !spotOf(p.progress)))
  } else if (width) groups.forEach((g, gi) => {
    const color = COLORS[gi % COLORS.length], on = open === g.key
    rows.push(<Line key={g.key} g={g} i={gi} y={y} x={x} base={base} color={color} on={on} known={progress !== undefined} onToggle={() => toggle(g)} />); y += GROUP_H
    if (!on) return
    g.placed.forEach((t, i) => track(t, i, color, i ? 'row' : 'group')); chips(`${g.key}-none`, g.unplaced); y += 14
  })

  return (
    <div dir="rtl" className="pn" style={vars({ '--names': `${NAMES - 82}px` })}>
      <div className="pn-air" aria-hidden="true"><img src={air} alt="" width={2880} height={1620} decoding="async" /><i /><i /></div>
      <header className="launchpad-header pn-top"><span className="pn-brand"><Radar size={22} aria-hidden /></span><b>رادار پروژه‌ها</b><ModuleHeaderActions onExitToHub={onBack} hideModuleHome guideKey="radar" scene /></header>
      <div className="pn-head">
        <h1>هر پروژه حالا کجای راه است؟</h1>
        <label className="pn-find"><Search size={19} aria-hidden /><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setEntered(false) }} onKeyDown={enter} placeholder="نام، کد یا محل پروژه" aria-label="جستجوی پروژه" /></label>
        <div className="pn-tabs" role="group" aria-label="دسته‌بندی خط‌ها">{TABS.map(([k, t]) => <button key={k} type="button" aria-pressed={by === k} onClick={() => change(k)}>{t}</button>)}</div>
      </div>
      {!needle && recent.length > 0 && <div className="pn-recent"><span><History size={16} aria-hidden /> آخرین پروژه‌های شما</span>{recent.map((p) => <button key={p.id} type="button" title={p.name} onClick={() => onPick(p.id)}><b>{p.name}</b></button>)}</div>}
      <div className="pn-stages" aria-hidden="true">{width > 0 && STAGES.map((t, i) => <span key={t} data-hot={i + 1 === EXECUTION || undefined} style={{ left: x(i + 1, 1), width: wide(i + 1) }}>{small ? SHORT[i] : t}</span>)}</div>
      <main ref={map} className="pn-map" style={{ height: Math.max(y, 260) }} aria-busy={!loaded || progress === undefined}>
        {width > 0 && <><div className="pn-hot" style={{ left: x(EXECUTION, 1), width: wide(EXECUTION) }} />{STAGES.map((t, i) => <i key={t} className="pn-gate" style={{ left: x(i + 1, 1) }} />)}</>}
        {rows}
        {!projects.length ? <p className="pn-empty">{loaded ? <><b>هنوز پروژه‌ای تعریف نشده است.</b> پروژه‌ها از «مدیریت کاربران، اطلاعات پایه، پروژه‌ها» تعریف می‌شوند.</> : 'در حال خواندن پروژه‌ها…'}</p> : loaded && found && !found.length ? <p className="pn-empty"><b>پروژه‌ای با این نام، کد یا محل پیدا نشد.</b></p> : null}
      </main>
    </div>
  )
}

/** One group: a thick line up to its furthest project, with a circle on every stage that holds some of them. */
function Line({ g, i, y, x, base, color, on, known, onToggle }: { g: NetGroup; i: number; y: number; x: Go; base: number; color: string; on: boolean; known: boolean; onToggle: () => void }) {
  const cy = GROUP_H / 2, start = base + 66, bend = base + 26, last = g.stops.at(-1), end = g.lead && last ? Math.min(x(g.lead.stage, g.lead.done), x(last.stage, last.at)) : null, thick = 6 + Math.min(12, g.total * 1.4)
  const branch = on && g.placed.length > 0, d = branch ? `M${start} ${cy}H${bend + 18}Q${bend} ${cy} ${bend} ${cy + 18}V${GROUP_H}` : end != null ? `M${start} ${cy}H${Math.min(end, start - 1)}` : null
  return (
    <button type="button" className="pn-row pn-group" data-group={g.key} aria-expanded={on} onClick={onToggle} style={vars({ '--c': color, '--i': i, height: `${GROUP_H}px`, transform: `translateY(${y}px)` })}>
      <svg aria-hidden="true">
        {!on && <path className="pn-ahead" d={`M${end ?? start} ${cy}H${x(STAGES.length, 1)}`} />}
        {d && <g key={branch ? 'b' : 'l'} className="pn-draw"><path d={d} pathLength={1} stroke={color} strokeWidth={thick + 14} strokeOpacity={.14} /><path d={d} pathLength={1} stroke={color} strokeWidth={branch ? 9 : thick} /></g>}
        {d && !branch && <path className="pn-flow" d={d} style={{ animationDelay: `${-i * 1.7}s` }} />}
      </svg>
      <span className="pn-name"><b title={g.name}>{g.name}</b><small>{fa(g.total)} پروژه{g.late > 0 && <> · <em>{fa(g.late)} عقب از برنامه</em></>}{g.lead && known && g.unplaced.length > 0 && <> · {fa(g.unplaced.length)} بدون جایگاه</>}{!g.lead && <> · {known ? 'جایگاه در چرخهٔ عمر ثبت نشده' : 'در حال خواندن جایگاه‌ها…'}</>}</small></span>
      {g.stops.map((s) => { const r = 34 + Math.min(26, s.count * 5); return <span key={s.stage} className="pn-stop" data-stage={s.stage} title={`${fa(s.count)} پروژه در مرحلهٔ ${STAGES[s.stage - 1]}${s.late ? `؛ ${fa(s.late)} عقب از برنامه` : ''}`} style={vars({ left: `${x(s.stage, s.at)}px`, width: `${r}px`, height: `${r}px`, fontSize: `${15 + Math.min(8, s.count * 1.3)}px`, '--late': s.late / s.count })}>{fa(s.count)}</span> })}
      <ArrowLeft className="pn-turn" size={18} aria-hidden />
    </button>
  )
}

/** One project: its track with the gates passed, the train at the share of the stage done, and the red gap up to the plan. */
function Track({ p, at, i, y, x, width, base, color, from, spent, bubbles, onPick }: Placed & { i: number; y: number; x: Go; width: number; base: number; color: string; from: 'group' | 'row' | null; spent: number | null; bubbles: Map<string, DOMRect>; onPick: (id: string) => void }) {
  const train = useRef<HTMLSpanElement>(null), cy = ROW_H / 2, bend = base + 26, pos = x(at.stage, at.done), due = at.behind && at.plan != null ? x(at.stage, at.plan) : null, delay = Math.min(i, 10) * 28
  // the train leaves the circle that counted it
  useLayoutEffect(() => {
    const el = train.current, b = bubbles.get(String(at.stage)); if (!el || calm()) return
    if (from && b) { const r = el.closest('.pn-map')!.getBoundingClientRect(); el.animate([{ transform: `translate(${b.left + b.width / 2 - r.left - pos - TRAIN / 2}px, ${b.top - r.top + b.height / 2 - y - cy}px) scale(.7)`, opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: 560, delay, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'backwards' }) } else el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: Math.min(delay, 140), fill: 'backwards' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const d = from ? `M${bend} ${from === 'row' ? cy - ROW_H - 18 : 0}V${cy - 18}Q${bend} ${cy} ${bend - 18} ${cy}H${Math.min(pos + 20, bend - 19)}` : `M${bend} ${cy}H${Math.min(pos + 20, bend - 1)}`
  const stage = STAGES[at.stage - 1], done = `${fa(Math.round(at.done * 100))}٪`, plan = at.plan == null ? null : `${fa(Math.round(at.plan * 100))}٪`, right = pos + TRAIN + 330 > base
  const more = [at.epcOnly ? `پیشرفت مهندسی، کالا و اجرا: ${done}` : `${stage}: ${done}`, plan && `برنامه ${plan}`, spent != null && `زمان سپری‌شدهٔ قرارداد ${fa(spent)}٪`].filter(Boolean).join('، ')
  return (
    <button type="button" className="pn-row pn-project" data-still={!from || undefined} onClick={() => onPick(p.id)} aria-label={`${p.name}؛ پیشرفت کل ${fa(at.pct)}٪؛ مرحلهٔ ${stage}؛ ${more}`} style={vars({ '--c': color, '--i': Math.min(i, 10), height: `${ROW_H}px`, transform: `translateY(${y}px)` })}>
      <svg aria-hidden="true">
        <path className="pn-ahead" d={`M${pos} ${cy}H${x(STAGES.length, 1)}`} />
        {due != null && <><path className="pn-gap" d={`M${pos} ${cy}H${due}`} /><path className="pn-due" d={`M${due} ${cy - 14}v28`} /></>}
        <g className="pn-draw"><path d={d} pathLength={1} stroke={color} strokeWidth={20} strokeOpacity={.16} /><path d={d} pathLength={1} stroke={color} strokeWidth={9} /></g>
        <path className="pn-flow" d={d} style={{ animationDelay: `${-i * 1.3}s` }} />
        {STAGES.map((t, k) => <circle key={t} cx={x(k + 1, 1)} cy={cy} r={k + 1 < at.stage ? 6 : 4.5} data-passed={k + 1 < at.stage || undefined} />)}
      </svg>
      <span className="pn-name"><b title={p.name}>{p.name}</b><small>{p.code && <bdi>{p.code}</bdi>}{p.status !== 'executing' && <> · {PROJECT_STATUS_LABEL_FA[p.status as keyof typeof PROJECT_STATUS_LABEL_FA] ?? p.status}</>}{at.behind > 0 && <> · <em>{fa(at.behind)} واحد عقب از برنامه</em></>}</small></span>
      <span ref={train} className="pn-train" style={{ left: pos }}>{fa(at.pct)}٪</span>
      <span className="pn-more" style={right ? { right: width - pos + 14 } : { left: pos + TRAIN + 12 }}>{more}</span>
    </button>
  )
}

/** Projects the lifecycle module says nothing about: they have no place on the line, but open like the others. */
function Unplaced({ y, list, known, onPick }: { y: number; list: NetProject[]; known: boolean; onPick: (id: string) => void }) {
  return <div className="pn-none" style={{ transform: `translateY(${y}px)` }}><p>{known ? 'جایگاه این پروژه‌ها در چرخهٔ عمر هنوز ثبت نشده است:' : 'در حال خواندن جایگاه پروژه‌ها…'}</p><div>{list.map((p) => <button key={p.id} type="button" title={p.name} onClick={() => onPick(p.id)}><b>{p.name}</b>{p.code && <bdi>{p.code}</bdi>}</button>)}</div></div>
}
