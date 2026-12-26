import { bn, fa, pct } from '../components/control/common'
import { STEP_FA, type OrderTrack } from '../lib/control/orderTrack'
import { isOpenTarget, type MaterialModel } from '../lib/control/useMaterialModel'
import { useMaterialControlStore } from '../store/useMaterialControlStore'
import type { MatTab } from '../MaterialApp'
import { lateFronts, todos, type Place, type Supply } from './supplyModel'
import { amount } from './SupplyPicture'

export type Go = (t: MatTab, sub?: string) => void

/** where an order stands on its way of seven steps */
export function OrderRow({ o, onOpen }: { o: OrderTrack; onOpen: () => void }) {
  const at = o.steps.find((s) => s.key === o.step)
  return (
    <li><button type="button" onClick={onOpen}>
      <bdi>{o.po.poNumber}</bdi>{o.late > 0 ? <em>{fa(o.late)} روز عقب</em> : <em data-ok>به‌موقع</em>}
      <span className="sup-steps" aria-hidden>{o.steps.filter((s) => s.state !== 'na').map((s) => <i key={s.key} data-state={s.state} title={STEP_FA[s.key]} />)}</span>
      <small>{o.po.status === 'draft' ? 'پیش‌نویس؛ هنوز صادر نشده' : at ? `الان: ${STEP_FA[at.key]}${at.share > 0 ? `، ${fa(Math.floor(at.share * 100))}٪` : ''}` : 'همهٔ مراحل انجام شده'}</small>
    </button></li>
  )
}

/** Under the picture: which front stops first, what to take up today, and where the orders stand; then the eight figures of the module. */
export function SupplyHome({ model: m, supply, onItem, onOrder, onPlace, onGo }: { model: MaterialModel; supply: Supply; onItem: (id: string) => void; onOrder: (id: string) => void; onPlace: (p: Place) => void; onGo: Go }) {
  const targets = useMaterialControlStore((s) => s.linkTargets)
  const fronts = lateFronts(m.fronts), worst = Math.max(1, ...fronts.map((f) => -f.worstSlack!)), openDisc = m.discrepancies.filter((d) => d.status === 'open' || d.status === 'in_review').length
  const list = todos({ priorities: m.priorities, orders: m.track.orders, waiting: supply.places.wait.rows.length, discrepancies: openDisc })
  const orders = m.track.orders.filter((o) => !o.closed).sort((a, b) => b.late - a.late), stop = m.priorities.filter((p) => p.stopRisk).length
  const ids = new Set([...m.linksByMaterial.values()].flat().map((l) => l.targetId)), linked = [...ids].map((id) => targets.get(id)).filter((t) => isOpenTarget(t)), overdue = linked.filter((t) => t?.kind === 'issue' && t.dueDate && t.dueDate < m.today).length
  let base = 0, ordered = 0, received = 0; for (const p of m.positions.values()) { base += p.baseValue; ordered += p.orderedValue; received += p.receivedValue }
  const unit = supply.money ? 'میلیارد ریال' : 'قلم'
  const say = (t: (typeof list)[number]): { title: string; note: string; label: string; go: () => void } => {
    if (t.kind === 'item') {
      const x = m.materials.find((k) => k.id === t.id), p = m.priorityById.get(t.id!), q = m.positions.get(t.id!), late = Math.abs(p?.slackDays ?? 0)
      return { title: x?.description || x?.materialCode || '', note: `${q && q.uncoveredGap > 0 ? `${fa(q.uncoveredGap, 1)} ${q.unit} بدون پوشش؛ ` : ''}${late ? `${fa(late)} روز دیرتر از نیاز می‌رسد.` : 'هیچ فرصتی تا تاریخ نیاز نمانده است.'}`, label: 'باز کردن قلم', go: () => onItem(t.id!) }
    }
    if (t.kind === 'order') { const o = m.track.byPo.get(t.id!)!; return { title: `سفارش ${o.po.poNumber} از برنامه عقب است`, note: `${fa(o.late)} روز عقب در ${o.lateWhat || 'تحویل'}${o.next ? `؛ کار بعدی: ${o.next}` : ''}.`, label: 'پروندهٔ سفارش', go: () => onOrder(o.po.id) } }
    if (t.kind === 'inspect') { const w = supply.places.wait; return { title: `${fa(w.rows.length)} قلم منتظر بازرسی ورودی است`, note: `${amount(supply, w.total)} ${unit} کالای رسیده که هنوز قابل مصرف نیست.`, label: 'دیدن اقلام', go: () => onPlace('wait') } }
    return { title: `${fa(openDisc)} مغایرت باز در MTO`, note: 'تعیین تکلیف نشده‌اند.', label: 'مغایرت‌ها', go: () => onGo('mto', 'discrepancy') }
  }
  const facts: [string, string, (() => void)?][] = [
    ['پیشرفت وزنی تأمین', `${pct(m.progress.actual, 1)} از برنامهٔ ${pct(m.progress.planned, 0)}`], ['ارزش MTO پیمان', `${bn(base, 0)} میلیارد ریال`, () => onGo('mto', 'bank')], ['سفارش‌شده', `${bn(ordered, 0)} میلیارد ریال`, () => onGo('packages', 'orders')], ['تحویل‌شده', `${bn(received, 0)} میلیارد ریال`, () => onGo('stock', 'stock')],
    ['کسری مؤثر بر اجرا', `${fa(stop)} قلم`, () => onGo('mto', 'shortage')], ['مغایرت باز', fa(openDisc), () => onGo('mto', 'discrepancy')], ['ریسک و مسئلهٔ باز', `${fa(linked.length)} مورد${overdue ? `، ${fa(overdue)} سررسیدگذشته` : ''}`], ['مردود در بازرسی', `${amount(supply, supply.rejected)} ${unit}`, () => onGo('receive', 'receiving')],
  ]
  return (
    <>
      <div className="sup-low">
        <section><h2>کدام جبهه از کمبود کالا می‌ایستد؟</h2>
          {fronts.length ? <><p>دیرترین کالای هر جبهه، چند روز پس از تاریخ نیاز می‌رسد.</p>
            <ul className="sup-fronts">{fronts.map((f) => <li key={f.front}><b title={f.front}>{f.front}</b><u aria-hidden><i style={{ width: `${Math.max(3, (-f.worstSlack! / worst) * 100)}%` }} /></u><span><em>{f.worstSlack ? `${fa(-f.worstSlack)} روز دیرتر` : 'بدون فرصت'}</em> <small>{fa(f.items)} قلم</small></span></li>)}</ul></> : <p>با داده‌های امروز، کالای هیچ جبهه‌ای دیرتر از تاریخ نیاز نمی‌رسد.</p>}
        </section>
        <section><h2>امروز سراغ کدام کالا برویم؟</h2>
          {list.length ? <ul className="sup-todo">{list.map((t, i) => { const s = say(t); return <li key={t.key}><span><b>{s.title}</b><small>{s.note}</small></span><button type="button" className="sup-btn" data-first={i === 0 || undefined} onClick={s.go}>{s.label}</button></li> })}</ul> : <p>کالای دیرشده، سفارش عقب‌افتاده یا مغایرت بازی نیست.</p>}
        </section>
        <section><h2>سفارش‌ها کجا مانده‌اند؟</h2>
          {orders.length ? <><ul className="sup-orders">{orders.slice(0, 3).map((o) => <OrderRow key={o.po.id} o={o} onOpen={() => onOrder(o.po.id)} />)}</ul>{orders.length > 3 && <button type="button" className="sup-more" onClick={() => onGo('packages', 'files')}>هر {fa(orders.length)} سفارش باز</button>}</> : <p>سفارش بازی ثبت نشده است.</p>}
        </section>
      </div>
      <dl className="sup-facts">{facts.map(([k, v, go]) => <div key={k}><dt>{k}</dt><dd>{go ? <button type="button" onClick={go}>{v}</button> : v}</dd></div>)}</dl>
    </>
  )
}
