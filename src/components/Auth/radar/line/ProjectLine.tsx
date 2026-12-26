import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { ArrowLeftRight, House, Moon, Search, Sun, X } from 'lucide-react'
import { PROJECT_STATUS_LABEL_FA, type MasterProject } from '../../../../modules/masterdata/types'
import type { ModuleKey } from '../../../../store/useModuleStore'
import { faRaw as fa } from '../../../../lib/faNum'
import { FarinMark } from '../../../common/Logo'
import { useAppTheme } from '../../../common/useAppTheme'
import { menuPeek } from '../menuPeek'
import { PeekCard } from '../PeekCard'
import { navFor, type ProjectNavGroup, type ProjectNavItem } from '../projectNav'
import { useRadarPeek } from '../radarPeek'
import { LINE_ICON } from './lineIcons'
import { GROUP, layLine, matches, panelTop } from './lineModel'
import { landsOf } from './lands'
import './line.css'

interface Props {
  project: MasterProject
  active: string
  canSee: (key: ModuleKey) => boolean
  badgeFor: (key: ModuleKey) => number
  onItem: (item: ProjectNavItem) => void
  onSwitch: () => void
  onHome: () => void
}
const colour = (id: string) => ({ '--c': `var(--pl-${id})` }) as CSSProperties
const waiting = (n: number) => (n ? `، ${fa(n)} کار منتظر شما` : '')
/** where the last stop was pressed: the next module mounts a new menu under a resting pointer, which must not open by itself */
let pressed = { x: -9, y: -9 }
/** the name without its long bracket, for the map */
const brief = (label: string) => label.replace(/\s*\([^)]{8,}\)/, '')

/**
 * The project menu on a computer: a pipeline down the side of every project page. Its five coloured runs are the groups of
 * the menu, every module is a stop on it, always in the same place and never scrolled away; a red mark on the pipe says that
 * something there waits for the person. Pointing at a run opens its names, and the Farin mark opens the map of the project.
 * Tablets and phones keep RadarSidebar.
 */
export function ProjectLine({ project, active, canSee, badgeFor, onItem, onSwitch, onHome }: Props) {
  const groups = useMemo(() => navFor(project).map((g) => ({ ...g, items: g.items.filter((i) => !i.module || canSee(i.module)) })).filter((g) => g.items.length), [canSee, project.projectType]) // eslint-disable-line react-hooks/exhaustive-deps
  const count = (i: ProjectNavItem) => (i.module ? badgeFor(i.module) : 0), sum = (g: ProjectNavGroup) => g.items.reduce((s, i) => s + count(i), 0)
  const rail = useRef<HTMLElement>(null), panel = useRef<HTMLDivElement>(null), timer = useRef<number | undefined>(undefined)
  const [height, setHeight] = useState(() => window.innerHeight), [map, setMap] = useState(false)
  const [at, setAt] = useState<{ g: string; i: string | null } | null>(null), [top, setTop] = useState(12)
  useEffect(() => { const ro = new ResizeObserver(([e]) => setHeight(e.contentRect.height)); ro.observe(rail.current!); return () => { ro.disconnect(); window.clearTimeout(timer.current) } }, [])
  const line = useMemo(() => layLine(groups.map((g) => g.items.length), height), [groups, height])
  const gi = groups.findIndex((g) => g.id === at?.g), open = gi >= 0 ? groups[gi] : null

  const figures = useRadarPeek((s) => s.byProject[project.id]), looking = !!open || map
  // the figures need most of the project's tables: the module in front of the person reads its own first, unless the menu is looked at
  useEffect(() => { const t = setTimeout(() => useRadarPeek.getState().ensure(project), looking ? 0 : 6000); return () => clearTimeout(t) }, [project, looking])
  const lit = open?.items.find((i) => i.id === at?.i), card = lit ? menuPeek(lit.module, figures) : null, LitIcon = lit && LINE_ICON[lit.id]

  const point = (g: string, i: string | null) => { window.clearTimeout(timer.current); setAt({ g, i }) }
  const enter = (e: PointerEvent, g: string, i: string | null) => { if (Math.abs(e.clientX - pressed.x) + Math.abs(e.clientY - pressed.y) > 3) { pressed = { x: -9, y: -9 }; point(g, i) } }
  const leave = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setAt(null), 180) }
  const ends = gi >= 0 ? line.stops[gi] : null, middle = ends ? (ends[0] + ends[ends.length - 1]) / 2 : 0
  useEffect(() => { if (panel.current) setTop(panelTop(middle, panel.current.offsetHeight, height)) }, [middle, height, at?.g])
  useEffect(() => { if (!at) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setAt(null) }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [at])
  const go = (i: ProjectNavItem) => { setAt(null); setMap(false); onItem(i) }

  return (
    <div className="pl" dir="rtl">
      <nav ref={rail} className="pl-rail" aria-label="منوی پروژه" onPointerLeave={leave} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) leave() }}>
        <button type="button" className="pl-mark" onClick={() => { setAt(null); setMap(true) }} aria-haspopup="dialog" aria-label="نقشهٔ پروژه: همهٔ بخش‌ها، جستجو و تعویض پروژه" title="نقشهٔ پروژه"><FarinMark size={28} /></button>
        <i className="pl-pipe" style={{ top: line.top, height: line.bottom - line.top }} />
        {groups.map((g, k) => {
          const ys = line.stops[k], n = sum(g), a = ys[0], b = ys[ys.length - 1]
          return (
            <div key={g.id} style={{ ...colour(g.id), '--s': `${line.size}px` } as CSSProperties} role="group" aria-label={g.label}>
              <i className="pl-run" style={{ top: a - 2, height: b - a + 4 }} />
              <button type="button" className="pl-group" tabIndex={-1} aria-hidden data-lit={at?.g === g.id || undefined} style={{ top: (a + b) / 2 }} onPointerEnter={(e) => enter(e, g.id, null)} onClick={() => point(g.id, null)}><b>{GROUP[g.id]?.short ?? g.label}</b>{n > 0 && <span>{fa(n)}</span>}</button>
              {g.items.map((i, j) => {
                const Icon = LINE_ICON[i.id] ?? i.icon, w = count(i)
                return <button key={i.id} type="button" className="pl-stop" style={{ top: ys[j] }} aria-current={active === i.id ? 'page' : undefined} aria-label={i.label + waiting(w)} data-lit={at?.i === i.id || undefined} data-wait={w > 0 || undefined} onClick={(e) => { pressed = { x: e.clientX, y: e.clientY }; go(i) }} onPointerEnter={(e) => enter(e, g.id, i.id)} onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) point(g.id, i.id) }}><Icon strokeWidth={1.75} aria-hidden /></button>
              })}
            </div>
          )
        })}
        <button type="button" className="pl-home" onClick={onHome} aria-label="صفحهٔ اصلی و ابزارهای سازمانی" title="صفحهٔ اصلی و ابزارهای سازمانی"><House size={20} strokeWidth={1.75} aria-hidden />خانه</button>
      </nav>

      {open && (
        <div className="pl-side" style={{ ...colour(open.id), top }} onPointerEnter={() => window.clearTimeout(timer.current)} onPointerLeave={leave}>
          <div ref={panel} key={open.id} className="pl-panel" aria-hidden>
            <h2>{open.label}</h2><p>{fa(open.items.length)} بخش{waiting(sum(open))}</p>
            {open.items.map((i) => {
              const Icon = LINE_ICON[i.id] ?? i.icon, w = count(i), v = menuPeek(i.module, figures)
              return <button key={i.id} type="button" tabIndex={-1} className="pl-row" data-on={active === i.id || undefined} data-lit={at?.i === i.id || undefined} onClick={() => go(i)} onPointerEnter={() => point(open.id, i.id)}><Icon size={20} strokeWidth={1.75} aria-hidden /><span>{i.label}</span>{v && <small>{v.row}</small>}{w > 0 && <em>{fa(w)}</em>}</button>
            })}
          </div>
          {card && LitIcon && <div key={`card-${lit.id}`} className="pmenu-card pl-card" aria-hidden><PeekCard icon={LitIcon} peek={card} /></div>}
        </div>
      )}
      {map && <ProjectMap project={project} groups={groups} active={active} count={count} onItem={go} onHome={onHome} onSwitch={onSwitch} onClose={() => setMap(false)} />}
    </div>
  )
}

/** نقشهٔ پروژه — the whole window: five lands, each with its modules; the search box, the other projects and the theme above them. */
function ProjectMap({ project, groups, active, count, onItem, onHome, onSwitch, onClose }: { project: MasterProject; groups: ProjectNavGroup[]; active: string; count: (i: ProjectNavItem) => number; onItem: (i: ProjectNavItem) => void; onHome: () => void; onSwitch: () => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null), find = useRef<HTMLInputElement>(null), [q, setQ] = useState(''), { dark, toggle } = useAppTheme()
  useEffect(() => { const d = box.current!; if (!d.open) d.showModal(); find.current?.focus({ preventScroll: true }); return () => d.close() }, [])
  const hit = (i: ProjectNavItem) => !q.trim() || matches(i.label, q), first = q.trim() ? groups.flatMap((g) => g.items).find(hit) : undefined, code = project.projectIdCode || project.projectCode, lands = landsOf(dark)
  return (
    <dialog ref={box} className="pl-map" aria-label="نقشهٔ پروژه" onCancel={(e) => { e.preventDefault(); onClose() }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); onClose() } }}>
      <header>
        <button type="button" className="pl-mark" onClick={onClose} aria-label="بستن نقشه"><FarinMark size={28} /></button>
        <div className="pl-who"><b title={project.officialName}>{project.officialName}</b><small>{PROJECT_STATUS_LABEL_FA[project.status] ?? project.status}{code && <> · <bdi dir="ltr">{code}</bdi></>}</small></div>
        <form role="search" onSubmit={(e) => { e.preventDefault(); if (first) onItem(first) }}><Search size={17} aria-hidden /><input ref={find} value={q} onChange={(e) => setQ(e.target.value)} placeholder="نام بخش را بنویسید" aria-label="جستجوی بخش‌های پروژه" /></form>
        <button type="button" className="pl-btn" onClick={onSwitch}><ArrowLeftRight size={17} aria-hidden />پروژهٔ دیگر</button>
        <button type="button" className="pl-btn" onClick={toggle}>{dark ? <Sun size={17} aria-hidden /> : <Moon size={17} aria-hidden />}{dark ? 'تم روشن' : 'تم تیره'}</button>
        <button type="button" className="pl-btn" onClick={onHome}><House size={17} aria-hidden />خانه</button>
        <button type="button" className="pl-btn" onClick={onClose} aria-label="بستن نقشه" title="بستن (Esc)"><X size={18} aria-hidden /></button>
      </header>
      <div className="pl-lands" aria-live="polite">
        {groups.map((g) => {
          const n = g.items.reduce((s, i) => s + count(i), 0)
          return (
            <section key={g.id} aria-label={g.label} style={{ '--c': GROUP[g.id]?.light, '--grow': 1 + Math.max(0, g.items.length - 4) * 0.05 } as CSSProperties}>
              <img alt="" src={lands[g.id]} decoding="async" />
              <h2>{g.label}{n > 0 && <small>{fa(n)} کار منتظر شما</small>}</h2>
              <ul>{g.items.map((i) => {
                const Icon = LINE_ICON[i.id] ?? i.icon, w = count(i)
                return <li key={i.id}><button type="button" title={i.label} aria-current={active === i.id ? 'page' : undefined} aria-label={i.label + waiting(w)} data-off={!hit(i) || undefined} data-first={first === i || undefined} onClick={() => onItem(i)}><Icon size={21} strokeWidth={1.75} aria-hidden /><span>{brief(i.label)}</span>{w > 0 && <em>{fa(w)}</em>}</button></li>
              })}</ul>
            </section>
          )
        })}
        {q.trim() && !first && <p className="pl-none">بخشی با این نام پیدا نشد.</p>}
      </div>
    </dialog>
  )
}
