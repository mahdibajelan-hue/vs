import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Loader2, Map as MapIcon, Sprout } from 'lucide-react'
import { PictureZoom, usePictureCamera } from '../../../components/common/picture/PictureCamera'
import { ModuleHeaderActions, ReliefTitle, StorageErrorBanner, useAppTheme } from '../platform'
import { HelpButton } from '../components/Help'
import type { ParcelTab } from '../components/ParcelDrawer'
import type { HelpKey } from '../lib/help'
import { faNum, fmtMonth } from '../lib/fa'
import { lateActions } from '../lib/kpis'
import { frontsOf } from '../lib/plan'
import { useLandAnalysis, useLandStore, type TabKey } from '../store/useLandStore'
import { CorridorHome } from './CorridorHome'
import { freeUntil, headline, pins } from './corridorModel'
import { ParcelFile } from './ParcelFile'
import { place, RoutePicture } from './RoutePicture'
import './corridor.css'

export interface CorridorNav { key: TabKey; label: string; /** the step of the four-step method; a line is drawn where it changes */ phase?: number }
const NOTHING: never[] = []

/**
 * Land acquisition on a computer: the route from the air, each parcel at its true length and kind, open where it is free. The page
 * says first how far the contractor can go; a parcel opens its own file under its place in the picture, and every section of the
 * module opens in the same place with the pages, forms and approvals it always had. Phones and tablets keep the row of tabs.
 */
export function CorridorFrame({ sections, tasks, loading, onExitToHub, onBackToRadar, children }: {
  /** every section: a computer has room for all, so nobody's list is shortened here */ sections: CorridorNav[]; tasks: number; loading: boolean
  onExitToHub: () => void; onBackToRadar: () => void; /** the open section's page */ children: ReactNode
}) {
  const { dark } = useAppTheme(), box = useRef<HTMLDivElement>(null), kept = useRef(0)
  const data = useLandStore((s) => s.data), tab = useLandStore((s) => s.tab), setTab = useLandStore((s) => s.setTab), selectedId = useLandStore((s) => s.selectedId), select = useLandStore((s) => s.selectParcel), selectCrossing = useLandStore((s) => s.selectCrossing)
  const projects = useLandStore((s) => s.projects), projectId = useLandStore((s) => s.projectId), selectProject = useLandStore((s) => s.selectProject)
  const { rows, stations, crossings, byId, actions, today } = useLandAnalysis(), route = data?.route ?? null
  const startKm = route?.startKm ?? 0, totalKm = route?.totalKm || 1
  const file = selectedId ? byId.get(selectedId) : undefined, home = tab === 'tower', open = !!file || !home, mode = file ? 'file' : home ? 'home' : tab
  // a parcel opened from a list covers the list without closing it: on the way back it stands where it was
  const [door, setDoor] = useState<{ id: string; tab: ParcelTab } | null>(null)
  const openParcel = (id: string, t: ParcelTab = 'summary') => { setDoor({ id, tab: t }); select(id) }
  useLayoutEffect(() => { box.current?.scrollTo({ top: file ? 0 : kept.current }) }, [file?.parcel.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const seen = useRef(tab)
  useEffect(() => { if (seen.current === tab) return; seen.current = tab; kept.current = 0; box.current?.scrollTo({ top: 0 }) }, [tab])
  const go = (t: TabKey) => { kept.current = 0; select(null); setTab(t) }

  const until = useMemo(() => freeUntil(rows, startKm), [rows, startKm]), marks = useMemo(() => pins(rows, startKm, totalKm), [rows, startKm, totalKm])
  const said = useMemo(() => headline({ rows, startKm, endKm: startKm + totalKm, activities: data?.activities ?? NOTHING, crossings, today }), [rows, startKm, totalKm, data?.activities, crossings, today])
  const notes = useMemo((): Partial<Record<TabKey, [string, ('bad' | 'wait')?]>> => {
    const stuck = crossings.filter((x) => x.st.status === 'critical').length, late = lateActions(actions).length, clash = rows.filter((r) => r.stay || (!r.released && r.early.delayDays > 0)).length
    const last = rows.filter((r) => !r.released && !r.stay).map((r) => r.early.projectedRelease).sort().pop(), price = (data?.parcels ?? []).filter((p) => p.priceException?.status === 'requested').length, lost = (data?.payments ?? []).filter((p) => !p.parcelId && p.category === 'owner').length
    return {
      mytasks: tasks ? [`${faNum(tasks)} مورد`, 'wait'] : ['کاری نمانده'], map: ['ماهواره و پلان'], parcels: [`${faNum(rows.length)} قطعه`], stations: [`${faNum(stations.filter((r) => r.released).length)} از ${faNum(stations.length)} آزاد`],
      crossings: stuck ? [`${faNum(stuck)} بحرانی`, 'bad'] : [`${faNum(crossings.length)} عبور`], plan: [last ? `پایان ${fmtMonth(last)}` : 'همه آزاد'], schedule: clash ? [`${faNum(clash)} ناهمخوان`, 'bad'] : ['همخوان'], fronts: [`${faNum(frontsOf(rows, today).length)} جبهه`],
      actions: late ? [`${faNum(late)} عقب‌افتاده`, 'bad'] : ['عقب‌افتاده ندارد'], finance: lost ? [`${faNum(lost)} پرداخت بی‌قطعه`, 'wait'] : price ? [`${faNum(price)} قیمت استثنایی`, 'wait'] : ['بودجه و پرداخت'], reports: ['چاپ و خروجی'], settings: ['مسیر و نقش‌ها'],
    }
  }, [rows, stations, crossings, actions, data, tasks, today])

  // the open parcel comes to the middle of the band, twice as large
  const zoom = useMemo((): CSSProperties | undefined => {
    if (!file) return undefined
    const p = place(Math.max(0, Math.min(1, ((file.parcel.kmStart + file.parcel.kmEnd) / 2 - startKm) / totalKm)), 2)
    return { '--x': `${Math.max(2, Math.min(98, p[0]))}%`, '--y': `${(p[1] / 42) * 100}%`, '--z': 2.1, '--drop': 42 - p[1] } as CSSProperties
  }, [file, startKm, totalKm])
  // the whole route is held like a map: dragged, and brought closer with the wheel; the first look stands on the picture's foot
  const cam = usePictureCamera({ bar: 0, home: (f) => ({ x: 0, y: Math.min(0, f.vh - f.h), z: 1 }), near: null, off: open, scrolled: () => (box.current?.scrollTop ?? 0) > 1 })
  const siblings = file?.parcel.kind === 'station' ? stations : rows
  let phase: number | undefined
  return (
    <div className="cdr" dir="rtl" data-dark={dark || undefined} data-open={open || undefined}>
      <div className="cdr-scroll" ref={box} onScroll={() => { if (!file && box.current) kept.current = box.current.scrollTop }}>
        <div className="cdr-view">
          <div ref={cam.box} className="cdr-cam pic-cam" {...(open ? {} : cam.hold)}><RoutePicture close={!open && cam.zoom !== 'home'} rows={rows} startKm={startKm} totalKm={totalKm} until={until} dark={dark} selected={file?.parcel.id ?? null} pins={marks} crossings={crossings} quiet={open} style={zoom}
            onParcel={openParcel} onCrossing={(id) => { setTab('crossings'); selectCrossing(id) }} onFronts={() => go('fronts')} /></div>
          <div className="cdr-veil" />
          <header className="cdr-top">
            <span className="cdr-logo"><Sprout size={22} aria-hidden /></span>
            <div className="cdr-id"><b>تملک و آزادسازی مسیر</b>{route && <small title={route.name}>{route.name}</small>}</div>
            {projects.length > 0 && <select className="cdr-select" value={projectId ?? ''} onChange={(e) => void selectProject(e.target.value)} aria-label="پروژه">{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
            {open && <button type="button" className="cdr-btn" onClick={() => go('tower')}><MapIcon size={16} aria-hidden /> کل مسیر</button>}
            {file && !home && <button type="button" className="cdr-btn" onClick={() => select(null)}>برگشت به «{sections.find((s) => s.key === tab)?.label}»</button>}
            <span className="la-root cdr-help"><HelpButton topic={(file ? 'parcels' : tab) as HelpKey} label="راهنمای این بخش" /></span>
            <i className="cdr-gap" />
            <ModuleHeaderActions onExitToHub={onExitToHub} onBackToRadar={onBackToRadar} />
          </header>
          {!open && <>
            <div className="cdr-name"><ReliefTitle id="cdr-letters" text="THE CORRIDOR" label="The Corridor، راه خط لوله" width={500} /></div>
            {route && !loading && <section className="cdr-say"><h1>{said.before}<em>{said.strong}</em>{said.after}</h1><p>{said.detail}</p></section>}
            <PictureZoom cam={cam} />
          </>}
          <nav className="cdr-nav" aria-label="بخش‌های تملک و آزادسازی">
            {sections.filter((s) => s.key !== 'tower').map((s, i) => {
              const cut = i > 0 && s.phase !== phase; phase = s.phase
              const n = notes[s.key]
              return <button key={s.key} type="button" data-cut={cut || undefined} aria-pressed={mode === s.key} onClick={() => go(s.key)}><b>{s.label}</b><small data-tone={n?.[1]}>{data ? n?.[0] : ' '}</small></button>
            })}
          </nav>
        </div>
        <div className="la-root"><StorageErrorBanner /></div>
        {loading && !data ? <div className="cdr-wait"><Loader2 className="animate-spin" aria-label="در حال بارگذاری" /></div> : !projectId ? <p className="cdr-wait">پروژه‌ای برای شما تعریف نشده است. ابتدا در «اطلاعات پایه» یک پروژه بسازید یا از مدیر سامانه بخواهید شما را به پروژه اضافه کند.</p> : <>
          {file && <ParcelFile key={file.parcel.id} a={file} list={siblings} start={door?.id === file.parcel.id ? door.tab : 'summary'} onParcel={(id) => openParcel(id)} onClose={() => select(null)} />}
          {home ? !file && <CorridorHome onParcel={openParcel} /> : <div className="la-root cdr-page" hidden={!!file}>{children}</div>}
        </>}
      </div>
    </div>
  )
}
