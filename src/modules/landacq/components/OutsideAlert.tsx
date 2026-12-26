import { useMemo } from 'react'
import { MapPinOff } from 'lucide-react'
import { useLandStore } from '../store/useLandStore'
import { countOutside, OUTSIDE_LABEL, outsideRoute, type OutsideKind } from '../lib/extent'
import { faNum } from '../lib/fa'

/** Names what is recorded beyond the ends of the route, with a way to each; shown only when there is something. */
export function OutsideAlert({ kinds }: { kinds?: OutsideKind[] }) {
  const data = useLandStore((s) => s.data), select = useLandStore((s) => s.selectParcel), crossing = useLandStore((s) => s.selectCrossing), setTab = useLandStore((s) => s.setTab)
  const items = useMemo(() => (data ? outsideRoute(data).filter((x) => !kinds || kinds.includes(x.kind)) : []), [data, kinds])
  if (!data?.route || items.length === 0) return null
  const end = data.route.startKm + data.route.totalKm
  return (
    <section role="alert" className="la-card p-4" style={{ borderColor: 'color-mix(in srgb, #f59e0b 50%, var(--la-line))', background: 'color-mix(in srgb, #f59e0b 7%, var(--la-surface))' }}>
      <p className="m-0 flex gap-2 text-[13px] leading-7"><MapPinOff size={18} style={{ color: '#f59e0b', flexShrink: 0, marginTop: 4 }} aria-hidden /><span><b>{countOutside(items)} بیرون از مسیر ثبت شده است.</b> مسیر از کیلومتر {faNum(+data.route.startKm.toFixed(1))} تا {faNum(+end.toFixed(1))} است؛ کیلومتر این موارد را اصلاح یا آن‌ها را حذف کنید.</span></p>
      <ul className="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0">
        {items.map((x) => <li key={x.kind + x.id}><button type="button" className="la-chip" onClick={() => (x.kind === 'crossing' ? (setTab('crossings'), crossing(x.id)) : x.kind === 'activity' ? setTab('schedule') : select(x.id))}>{OUTSIDE_LABEL[x.kind]} {x.name} · {faNum(+x.km.toFixed(1))}</button></li>)}
      </ul>
    </section>
  )
}
