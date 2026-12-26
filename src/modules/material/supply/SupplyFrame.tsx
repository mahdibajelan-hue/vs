import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Loader2, PackageCheck, Route } from 'lucide-react'
import { ModuleHeaderActions } from '../../../components/common/ModuleHeaderActions'
import { StorageErrorBanner } from '../../../components/Layout/StorageErrorBanner'
import { PictureZoom, usePictureCamera } from '../../../components/common/picture/PictureCamera'
import { ReliefTitle } from '../../../components/common/ReliefTitle'
import { useAppTheme } from '../../../components/common/useAppTheme'
import { ItemDrawer } from '../components/control/ItemDrawer'
import { fa } from '../components/control/common'
import type { MaterialModel } from '../lib/control/useMaterialModel'
import type { MatTab } from '../MaterialApp'
import { SECTIONS } from '../lib/control/nav'
import { PlacePanel } from './PlacePanel'
import { headline, pipeWorth, supplyOf, type Place } from './supplyModel'
import { SupplyHome, type Go } from './SupplyHome'
import { amount, SPOT, SupplyPicture } from './SupplyPicture'
import '../../../components/common/picture/placeFrame.css'

const HIGH = 41.667 // the picture's height for a width of 100
/** a line is drawn where the kind of work changes: before the purchase, the way of the goods, after it */
const PART = Object.fromEntries(SECTIONS.map((s) => [s.id, s.part])) as Record<MatTab, number>

/**
 * Material control on a computer: the way of the goods from the air, with the project's own piles at the maker, on the road, at the
 * inspection gate and in the store. The page says first where the goods are; a place opens the items that lie there, and every
 * section of the module opens under the same picture with the pages, forms and approvals it always had. Phones and tablets keep
 * the row of tabs.
 */
export function SupplyFrame({ sections, tab, tasks, model, loading, projects, projectId, locked, onProject, onTab, onOrder, onGo, onGuide, guiding, onExitToHub, onBackToRadar, charts, children }: {
  sections: { id: MatTab; label: string }[]; tab: MatTab; tasks: number; model: MaterialModel; loading: boolean
  projects: { id: string; officialName: string }[]; projectId: string | null; locked: boolean; onProject: (id: string) => void
  onTab: (t: MatTab) => void; onOrder: (id: string) => void; onGo: Go; onGuide?: () => void; guiding: boolean; onExitToHub: () => void; onBackToRadar: () => void
  /** the charts of the dashboard, under the first page */ charts: ReactNode; /** the open section's page */ children: ReactNode
}) {
  const { dark } = useAppTheme(), box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<Place | null>(null), [item, setItem] = useState<string | null>(null)
  const home = tab === 'dashboard', place = home ? at : null, open = !home || !!place, name = projects.find((p) => p.id === projectId)?.officialName ?? ''
  const supply = useMemo(() => (loading || !projectId ? null : supplyOf(model.materials, model.positions)), [loading, projectId, model.materials, model.positions])
  const said = supply && headline(supply), kept = useRef(0)
  const show = (p: Place | null) => { if (p && !place) kept.current = box.current?.scrollTop ?? 0; setAt(p) }
  useLayoutEffect(() => { box.current?.scrollTo({ top: place ? 0 : kept.current }) }, [place])
  useEffect(() => { setAt(null); setItem(null); kept.current = 0 }, [projectId])
  const pick = (t: MatTab) => { kept.current = 0; setAt(null); onTab(t); box.current?.scrollTo({ top: 0 }) }
  const go: Go = (t, sub) => { setAt(null); onGo(t, sub) }
  const cam = usePictureCamera({ bar: 0, home: (f) => ({ x: 0, y: Math.min(0, f.vh - f.h), z: 1 }), near: null, off: open, scrolled: () => (box.current?.scrollTop ?? 0) > 1 })

  // with something open the picture is a band: the opened place comes to its middle, twice as large; a section shows the road
  const band = useMemo((): CSSProperties | undefined => {
    if (!open) return undefined
    const z = place ? 1.9 : 1, [x, y] = place ? SPOT[place].middle : [.5, .56]
    return { '--z': z, '--tx': Math.max(100 - 100 * z, Math.min(0, 46 - x * 100 * z)), '--ty': -y * HIGH * z } as CSSProperties
  }, [open, place])
  const notes = useMemo((): Partial<Record<MatTab, [string, ('bad' | 'wait')?]>> => {
    const disc = model.discrepancies.filter((d) => d.status === 'open' || d.status === 'in_review').length, late = model.track.orders.filter((o) => o.late > 0).length, stop = model.priorities.filter((p) => p.stopRisk).length, gate = supply?.places.wait.rows.length ?? 0
    return {
      myTasks: tasks ? [`${fa(tasks)} مورد`, 'wait'] : ['کاری نمانده'], mto: disc ? [`${fa(disc)} مغایرت باز`, 'bad'] : stop ? [`${fa(stop)} قلم کسری`, 'bad'] : ['مغایرت باز ندارد'],
      packages: late ? [`${fa(late)} سفارش عقب‌افتاده`, 'bad'] : [`${fa(model.track.orders.length)} سفارش`], make: ['بازرسی و ترخیص'],
      receive: gate ? [`${fa(gate)} قلم منتظر بازرسی`, 'wait'] : ['منتظر بازرسی ندارد'], stock: [`${fa(supply?.places.store.rows.length ?? 0)} قلم موجود`], use: ['مصرف در برابر نیاز'], reports: ['چاپ و خروجی'], settings: ['نقش‌ها و وزن‌ها'],
    }
  }, [model, tasks, supply])
  let part: number | undefined
  return (
    <div className="sup" dir="rtl" data-dark={dark || undefined} data-open={open || undefined}>
      <div className="sup-scroll" id="im-main" ref={box}>
        <div className="sup-view" style={band}>
          <div ref={cam.box} className="sup-cam pic-cam" {...(open ? {} : cam.hold)}><SupplyPicture supply={supply} dark={dark} open={open} onPlace={show} /></div>
          <div className="sup-veil" />
          <header className="sup-top">
            <span className="sup-logo"><PackageCheck size={22} aria-hidden /></span>
            <div className="sup-id"><b>کنترل و تأمین کالا</b>{locked && <small title={name}>{name}</small>}</div>
            {!locked && projects.length > 0 && <select className="sup-select" value={projectId ?? ''} onChange={(e) => onProject(e.target.value)} aria-label="پروژه">{projects.map((p) => <option key={p.id} value={p.id}>{p.officialName}</option>)}</select>}
            {open && <button type="button" className="sup-btn" onClick={() => (home ? show(null) : pick('dashboard'))}><Route size={16} aria-hidden /> کل مسیر کالا</button>}
            <i className="sup-gap" />
            <ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} onGuide={onGuide} guideActive={guiding} />
          </header>
          {!open && <>
            <div className="sup-name"><ReliefTitle id="sup-letters" text="THE SUPPLY" label="The Supply، مسیر کالا" width={430} /></div>
            {said && supply && <section className="sup-say"><h1>{said.before}<em>{said.strong}</em>{said.rest}</h1>
              {supply.need > 0 && <p>{supply.money ? <>نیاز پروژه {amount(supply, supply.need)} میلیارد ریال است و {amount(supply, supply.arrived)} آن در انبار یا مصرف شده.<br />هر لوله در تصویر، {amount(supply, pipeWorth(supply))} میلیارد ریال کالاست.</> : <>قیمت اقلام ثبت نشده است؛ هر لوله در تصویر {fa(pipeWorth(supply))} قلم کالاست.</>}</p>}</section>}
            <PictureZoom cam={cam} />
          </>}
          <nav className="sup-nav" aria-label="بخش‌های کنترل و تأمین کالا">
            {sections.filter((s) => s.id !== 'dashboard').map((s, i) => {
              const cut = i > 0 && PART[s.id] !== part; part = PART[s.id]
              const n = notes[s.id]
              return <button key={s.id} type="button" data-cut={cut || undefined} aria-pressed={tab === s.id} onClick={() => pick(s.id)}><b>{s.label}</b><small data-tone={n?.[1]}>{supply ? n?.[0] : ' '}</small></button>
            })}
          </nav>
        </div>
        <StorageErrorBanner />
        {loading ? <div className="sup-wait"><Loader2 className="animate-spin" aria-label="در حال بارگذاری" /></div>
          : !projectId || !supply ? <p className="sup-wait">{projects.length ? 'یک پروژه را از بالای صفحه انتخاب کنید.' : 'ابتدا از «اطلاعات پایه» یک پروژه تعریف کنید.'}</p>
          : !home ? <div className="im-root fn-root mt-root sup-page">{children}</div>
          : place ? <PlacePanel key={place} place={place} model={model} supply={supply} onPlace={show} onItem={setItem} onOrder={onOrder} onGo={go} />
          : <>{model.materials.length > 0 && <SupplyHome model={model} supply={supply} onItem={setItem} onOrder={onOrder} onPlace={show} onGo={go} />}<div className="im-root fn-root mt-root sup-page sup-charts">{charts}</div></>}
        {item && <div className="im-root fn-root mt-root sup-over"><ItemDrawer model={model} materialId={item} onClose={() => setItem(null)} /></div>}
      </div>
    </div>
  )
}
