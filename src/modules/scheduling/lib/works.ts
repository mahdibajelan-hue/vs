import { HT_STAGES, type HtStage } from '../../testing/lib/htCore'
import { systemsOf } from '../../pssr/lib/systems'
import { stationProgress, type Item, type Log, type Station, type Weld } from '../../stationpiping/lib/spCore'
import type { WorkInfo } from './integration'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
export type RawWorks = Record<'stations' | 'items' | 'logs' | 'welds' | 'sections' | 'systems' | 'checks' | 'meetings' | 'punches' | 'signers' | 'signoffs' | 'permits', Row[]>
const s = (v: unknown) => (v == null ? '' : String(v)), n = (v: unknown) => (v == null || v === '' ? null : Number(v)), day = (v: unknown) => (v ? String(v).slice(0, 10) : null), sorted = (l: (string | null)[]) => l.filter((x): x is string => !!x).sort()

/**
 * The real progress of the route stations, the hydrotest sections and the start-up systems as plain facts for the schedule, from
 * the records the server gives (sch_works), each by its own module's rules:
 *  - a station: the same percentage as in the stations' module;
 *  - a hydrotest section: the share of its steps passed, 100 only once accepted; a failed test falls back to before the filling;
 *  - a start-up system: its readiness, 100 only once the RFSU is complete.
 */
export function worksOf(r: RawWorks, today: string): WorkInfo[] {
  const fact = (kind: WorkInfo['kind'], id: string, code: string, title: string, pct: number, first: string | null, last: string | null, size = 1, at: Partial<WorkInfo> = {}): WorkInfo => ({ kind, id, code, title, approvedPct: pct, reportedPct: pct, rejectedQty: 0, firstDate: pct > 0 ? first : null, lastDate: last, size, ...at })
  const stations = r.stations.map((x) => {
    const st: Station = { id: x.id, code: s(x.code), name: s(x.name), kind: x.kind, km: n(x.km), plannedStart: x.planned_start ?? null, plannedFinish: x.planned_finish ?? null, weights: x.weights ?? null }
    const mine = (l: Row[]) => l.filter((y) => y.station_id === x.id), logs = mine(r.logs), welds = mine(r.welds)
    const p = stationProgress(st,
      mine(r.items).map((i): Item => ({ id: i.id, stationId: x.id, discipline: i.discipline, code: '', title: s(i.title), unit: s(i.unit), qty: Number(i.qty), weight: Number(i.weight), plannedStart: i.planned_start ?? null, plannedFinish: i.planned_finish ?? null, sort: 0 })),
      logs.map((l): Log => ({ id: l.item_id, stationId: x.id, itemId: l.item_id, at: s(l.at), qty: Number(l.qty), note: '', by: '' })),
      welds.map((w) => ({ id: w.id, stationId: x.id, sizeIn: Number(w.size_in) || 0, weldDate: w.weld_date ?? null, ndtMethod: s(w.ndt_method), ndtDate: w.ndt_date ?? null, ndtResult: w.ndt_result, repairs: Number(w.repairs) || 0, buried: w.buried !== false, blastDate: w.blast_date ?? null, coatDate: w.coat_date ?? null }) as unknown as Weld), today)
    const days = sorted([...logs.flatMap((l) => [day(l.first), day(l.at)]), ...welds.map((w) => day(w.weld_date))])
    return fact('sp_station', x.id, st.code, st.name || st.code, Math.round(p.actual * 10) / 10, days[0] ?? null, days[days.length - 1] ?? null)
  })
  const sections = r.sections.map((x) => {
    const i = HT_STAGES.indexOf(x.stage as HtStage), pct = x.failed ? 100 / 7 : (Math.max(0, i) / (HT_STAGES.length - 1)) * 100, a = Number(x.km_from), b = Number(x.km_to)
    return fact('ht_section', x.id, s(x.code), `کیلومتر ${a.toLocaleString('fa-IR')} تا ${b.toLocaleString('fa-IR')}`, Math.round(pct * 10) / 10, day(x.first), day(x.last), Math.max(.001, b - a), { kmFrom: a, kmTo: b })
  })
  const hydro = new Map(r.systems.filter((x) => Number(x.hydro) > 0).map((x) => [String(x.id), Array.from({ length: Number(x.hydro) }, () => '')]))
  const systems = systemsOf({ sys: r.systems, ch: r.checks, me: r.meetings, pu: r.punches, sg: r.signers, so: r.signoffs, pm: r.permits, hydro }).map((x) => {
    const signed = sorted(r.signoffs.filter((y) => y.system_id === x.id).map((y) => day(y.signed_at))), met = sorted(r.meetings.filter((y) => y.system_id === x.id).map((y) => day(y.held_on)))
    return fact('pssr_system', x.id, x.code, x.name, x.status.rfsuAt ? 100 : Math.min(99, x.status.readiness), met[0] ?? signed[0] ?? null, signed[signed.length - 1] ?? met[met.length - 1] ?? null)
  })
  return [...stations, ...sections, ...systems]
}
