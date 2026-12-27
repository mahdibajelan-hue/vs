import { useCallback, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { Factory } from 'lucide-react'
import { Bars, Low, Todos, WorksFrame, type Mark, type Point, type Row, type Todo, type Tone } from '../../../components/common/works/WorksFrame'
import { DISC_FA, doneByItem, hydroGap, KIND_FA, testsOfStation, type Discipline, type StationKind, type StationProgress, type WeldStats } from '../lib/spCore'
import { useSpStore } from '../store/useSpStore'
import { faCount } from '../../../lib/faNum'
import { fa, pct } from '../format'

export type StationsTab = 'dash' | 'stations' | 'daily' | 'welders'
type Info = { labels: Partial<Record<string, Point>> }
const LOOK: Record<StationKind, string> = { valve: 'valve', launcher: 'trap', receiver: 'trap', launcher_receiver: 'trap', pcs: 'pressure', cgs: 'pressure', other: 'valve' }
const SHOWN: [Discipline, string][] = [['civil', 'سیویل'], ['mechanical', 'مکانیکال'], ['welding', 'جوشکاری'], ['piping', 'پایپینگ'], ['instrument', 'ابزار دقیق'], ['electrical', 'برق'], ['testing', 'تست']]
const tone = (v: number, plan: number | null): Tone => (v >= 99.5 ? 'ok' : v < .5 && (plan ?? 0) < 10 ? 'still' : plan != null && v < plan - 10 ? (v < 35 ? 'bad' : 'wait') : 'run')

/** The stations of the route on a computer (THE STATION): one station from the air, each discipline solid as far as it is built; the line over it leads to the others. */
export function StationsDesk({ tab, record, go, open, wait, message, project, per, overall, welds, weekLogs, actions, charts, children }: {
  tab: StationsTab; record: boolean; go: (t: StationsTab) => void; open: (id: string) => void; wait: boolean; message: ReactNode; project: string
  per: StationProgress[]; overall: { actual: number; planned: number | null; stations: number }; welds: WeldStats; weekLogs: number; actions: ReactNode; charts: ReactNode; children: ReactNode
}) {
  const st = useSpStore(), [seen, setSeen] = useState<string | null>(null)
  const line = useMemo(() => [...per].sort((a, b) => (a.station.km ?? 1e9) - (b.station.km ?? 1e9)), [per])
  // the station first shown is the one the plan misses most among those already begun
  const begun = line.filter((p) => p.actual > 0 && p.actual < 99.5), worst = [...(begun.length ? begun : line)].sort((a, b) => ((b.planned ?? 0) - b.actual) - ((a.planned ?? 0) - a.actual))[0]
  const p = line.find((x) => x.station.id === seen) ?? worst ?? null, of = (d: Discipline) => p?.disciplines.find((x) => x.discipline === d), gap = overall.planned == null ? null : overall.planned - overall.actual
  const data = useMemo(() => {
    if (!p) return { kind: 'valve', paint: 1, share: {} }
    const share = Object.fromEntries(p.disciplines.map((d) => [d.discipline, d.hasScope ? Math.round(d.actual) / 100 : null]))
    return { kind: LOOK[p.station.kind], paint: share.painting ?? 1, share }
  }, [p])
  const marks = useCallback((info: Info): Mark[] => (p ? SHOWN.flatMap(([d, name]): Mark[] => { const x = p.disciplines.find((q) => q.discipline === d), at = info.labels[d]; return x?.hasScope && at ? [{ key: d, name, value: pct(x.actual, 0), tone: tone(x.actual, x.planned), x: at[0], y: at[1] + .03, go: () => open(p.station.id) }] : [] }) : []), [p]) // eslint-disable-line react-hooks/exhaustive-deps

  const late: Row[] = p ? p.disciplines.filter((d) => d.hasScope).map((d) => ({ d, miss: d.weight * Math.max(0, (d.planned ?? 100) - d.actual) })).filter((x) => x.miss > 0).sort((a, b) => b.miss - a.miss).slice(0, 5).map(({ d }) => ({ key: d.discipline, name: DISC_FA[d.discipline], value: d.actual, plan: d.planned, text: pct(d.actual, 0), tone: tone(d.actual, d.planned), go: () => open(p.station.id) })) : []
  const todo = useMemo((): Todo[] => {
    const out: Todo[] = [], done = doneByItem(st.logs)
    if (st.tests) for (const s of st.stations) { const g = hydroGap(st.items.filter((i) => i.stationId === s.id), done, testsOfStation(st.tests, s)); if (g) out.push({ key: `h${s.id}`, title: `${s.code}: کارکرد هیدروتست با آزمون‌ها نمی‌خواند`, note: `ثبت‌شده ${fa(g.recorded)}؛ پذیرفته در ماژول آزمایش‌ها ${fa(g.accepted)} از ${fa(g.total)}`, door: 'دیدن ایستگاه', go: () => open(s.id) }) }
    for (const x of line) {
      const w = x.disciplines.find((d) => d.discipline === 'welding'), i = x.disciplines.find((d) => d.discipline === 'piping'), wait = x.welds.welded - x.welds.tested
      if (w?.hasScope && i?.hasScope && w.actual > i.actual + 25) out.push({ key: `p${x.station.id}`, title: `${x.station.code}: نصب لوله از جوش عقب‌تر ثبت شده`, note: `جوش ${pct(w.actual, 0)}، نصب لوله ${pct(i.actual, 0)}؛ یکی از دو ثبت کامل نیست`, door: 'دیدن ایستگاه', go: () => open(x.station.id) })
      if (x.welds.rejected > 0) out.push({ key: `r${x.station.id}`, title: `${fa(x.welds.rejected)} جوش مردود یا تعمیری در ${x.station.code}`, note: 'تعمیر و رادیوگرافی دوباره در فهرست جوش همان ایستگاه', door: 'جوش‌ها', go: () => open(x.station.id) })
      if (wait > 4) out.push({ key: `n${x.station.id}`, title: `${fa(wait)} جوش منتظر رادیوگرافی در ${x.station.code}`, note: 'جوش زده شده، نتیجهٔ NDT ندارد', door: 'جوش‌ها', go: () => open(x.station.id) })
    }
    if (st.stations.length && !weekLogs) out.splice(1, 0, { key: 'log', title: 'یک هفته بدون کارکرد', note: 'هیچ ایستگاهی در هفت روز گذشته کارکرد روزانه ندارد', door: 'کارکرد روزانه', go: () => go('daily') })
    const bare = st.stations.filter((s) => !st.items.some((i) => i.stationId === s.id)); if (bare.length) out.push({ key: 'scope', title: `${fa(bare.length)} ایستگاه بدون محدودهٔ کار`, note: bare.slice(0, 4).map((s) => s.code).join('، '), door: 'ایستگاه‌ها', go: () => go('stations') })
    return out
  }, [line, st.logs, st.items, st.stations, st.tests, weekLogs]) // eslint-disable-line react-hooks/exhaustive-deps
  const said = !line.length ? { first: 'هنوز ایستگاهی تعریف نشده است', strong: 'اولین ایستگاه را بسازید', note: 'ایستگاه‌ها را تعریف کنید یا از دوقلوی دیجیتال بیاورید.' }
    : { first: `${faCount(line.length)} ایستگاه، ${pct(overall.actual)} ساخته`, strong: gap == null ? 'برنامهٔ زمانی ندارند' : gap > .5 ? `${fa(gap, 0)} واحد عقب‌تر از برنامه` : gap < -.5 ? `${fa(-gap, 0)} واحد جلوتر از برنامه` : 'هم‌قدم با برنامه', note: p ? `${KIND_FA[p.station.kind]} ${p.station.code}${p.station.km != null ? `، کیلومتر ${fa(p.station.km, 1)}` : ''}: قطعه‌های توپر ساخته شده‌اند و قطعه‌های شیشه‌ای مانده‌اند؛ هر رشته به اندازهٔ پیشرفت واقعی‌اش.` : '' }
  const weldPct = of('welding')
  return (
    <WorksFrame<Info, StationsTab> kind="station" data={data} marks={marks} word="THE STATION" wide={420} label="The Station، ایستگاه‌های مسیر" icon={Factory} title="ایستگاه‌های مسیر" project={project} tab={tab} home={tab === 'dash' && !record} onTab={go} onHome={() => go('dash')} back="همهٔ ایستگاه‌ها"
      sections={[
        { id: 'stations', label: 'ایستگاه‌ها', note: `${fa(line.length)} ایستگاه، ${fa(welds.welded)} از ${fa(welds.count)} جوش` },
        { id: 'daily', label: 'کارکرد روزانه', note: `${fa(weekLogs)} کارکرد در هفتهٔ اخیر`, tone: line.length && !weekLogs ? 'bad' : undefined },
        { id: 'welders', label: 'جوشکاران و NDT', note: welds.repairRate == null ? 'آزمایشی ثبت نشده' : `${pct(welds.repairRate * 100)} تعمیر`, tone: (welds.repairRate ?? 0) > .05 ? 'bad' : undefined },
      ]}
      said={said} live={!wait && !message} wait={wait} message={message} actions={actions} charts={charts}
      extra={line.length > 1 && <nav className="wk-line" aria-label="انتخاب ایستگاه">{line.map((x) => <button key={x.station.id} type="button" aria-pressed={x === p} title={x.station.name || x.station.code} onClick={() => setSeen(x.station.id)}><i aria-hidden style={{ '--p': x.actual } as CSSProperties} /><bdi>{x.station.code}</bdi><small>{pct(x.actual, 0)}</small></button>)}</nav>}
      low={line.length > 0 && p ? <Low columns={[
        [`کدام رشته ${p.station.code} را عقب انداخته؟`, late.length ? 'ساخته‌شده؛ خط روی نوار برنامهٔ امروز است' : '', late.length ? <Bars rows={late} /> : <p>هیچ رشته‌ای از برنامه عقب نیست.</p>],
        ['امروز سراغ چه برویم؟', '', <Todos list={todo} none="کار بازی در ایستگاه‌ها نیست." />],
        ['ایستگاه‌ها کنار هم', 'ساخته‌شده؛ خط روی نوار برنامهٔ امروز است', <Bars rows={line.slice(0, 6).map((x) => ({ key: x.station.id, name: x.station.code, value: x.actual, plan: x.planned, text: pct(x.actual, 0), tone: x.planned != null && x.actual < x.planned - 1 ? 'wait' : 'run', go: () => open(x.station.id) }))} />],
      ]} facts={[['پیشرفت کل', pct(overall.actual)], ['برنامهٔ امروز', pct(overall.planned)], ['جوش انجام‌شده', `${fa(welds.welded)} از ${fa(welds.count)}`], [`جوش ${p.station.code}`, weldPct?.hasScope ? pct(weldPct.actual, 0) : '—', () => open(p.station.id)], ['NDT قبول', `${fa(welds.accepted)} از ${fa(welds.ndtRequired)}`, () => go('welders')], ['سرجوش عایق‌شده', `${fa(welds.coated)} از ${fa(welds.buried)}`], ['نرخ تعمیر', welds.repairRate == null ? '—' : pct(welds.repairRate * 100), () => go('welders')]]} /> : undefined}>
      {children}
    </WorksFrame>
  )
}
