import { useState } from 'react'
import { fa } from '../components/control/common'
import { fmtD } from '../../finance/components/fn'
import type { MaterialModel } from '../lib/control/useMaterialModel'
import type { MatTab } from '../MaterialApp'
import { AHEAD, ordersAt, PLACE_FA, PLACES, type Place, type PlaceRow, type Supply } from './supplyModel'
import { OrderRow, type Go } from './SupplyHome'
import { amount } from './SupplyPicture'

const WHAT: Record<Place, string> = {
  none: 'نیاز پروژه به این کالا ثبت شده و هنوز سفارشی برای آن صادر نشده است.', mill: 'سفارش داده شده و هنوز از کارخانه بیرون نیامده است.', road: 'از کارخانه حمل شده و رسید کارگاه ندارد.',
  wait: 'به کارگاه رسیده و تا قبولی در بازرسی ورودی قابل مصرف نیست.', store: 'پذیرفته شده و آمادهٔ مصرف است.', used: 'با حوالهٔ انبار به جبهه‌ها رفته است؛ برگشتی‌ها کم شده‌اند.',
}
const QTY: Record<Place, string> = { none: 'سفارش‌نشده', mill: 'مانده در کارخانه', road: 'در راه', wait: 'منتظر بازرسی', store: 'موجودی', used: 'مصرف‌شده' }
const DO: Record<Place, [string, MatTab, string][]> = {
  none: [['بسته‌های خرید', 'packages', 'packages'], ['سفارش‌های خرید', 'packages', 'orders']], mill: [['ثبت وضعیت ساخت', 'packages', 'files'], ['بازرسی شخص ثالث', 'make', 'inspections']], road: [['محموله‌ها و گواهی‌ها', 'receive', 'shipments'], ['ثبت رسید کارگاه', 'receive', 'receiving']],
  wait: [['ثبت بازرسی ورودی', 'receive', 'receiving']], store: [['موجودی انبار', 'stock', 'stock'], ['حواله انبار', 'stock', 'vouchers']], used: [['مصرف واقعی در برابر نیاز', 'use', 'usage']],
}
const STEP = 60

/** One place of the picture opened: every item that is there now, how much of it and until when it is needed, and the orders behind it. */
export function PlacePanel({ place, model: m, supply, onPlace, onItem, onOrder, onGo }: { place: Place; model: MaterialModel; supply: Supply; onPlace: (p: Place) => void; onItem: (id: string) => void; onOrder: (id: string) => void; onGo: Go }) {
  const [flt, setFlt] = useState('all'), [top, setTop] = useState(STEP)
  const { rows, total } = supply.places[place], mat = new Map(m.materials.map((x) => [x.id, x])), pos = (r: PlaceRow) => m.positions.get(r.materialId)!, ahead = AHEAD.includes(place), orders = ordersAt(m.track.orders, place)
  const views = ([
    ['all', 'همه', () => true], ['late', 'دیرتر از نیاز', (r) => ahead && !!m.priorityById.get(r.materialId)?.stopRisk], ['a', 'کالای بحرانی', (r) => mat.get(r.materialId)?.criticality === 'A'],
    ['making', 'در ساخت', (r) => place === 'mill' && pos(r).inManufacturing > 0], ['ready', 'آمادهٔ حمل', (r) => place === 'mill' && pos(r).readyToShip > 0], ['nopack', 'بدون بستهٔ خرید', (r) => place === 'none' && pos(r).contractorRequired - pos(r).packaged > 1e-6],
    ['employer', 'منتظر کارفرما', (r) => place === 'none' && pos(r).employerWaiting > 0], ['kept', 'رزروشده برای جبهه', (r) => place === 'store' && pos(r).reserved > 0], ['extra', 'مازاد بر نیاز', (r) => place === 'store' && pos(r).excess > 0],
  ] as [string, string, (r: PlaceRow) => boolean][]).map(([k, label, f]) => ({ k, label, list: rows.filter(f) })).filter((v) => v.k === 'all' || v.list.length)
  const cur = views.find((v) => v.k === flt) ?? views[0], list = cur.list
  return (
    <div className="sup-file">
      <main>
        <div className="sup-head"><h2>{PLACE_FA[place]}: {supply.money && <>{amount(supply, total)} میلیارد ریال، </>}{fa(rows.length)} قلم</h2>
          <nav aria-label="جاهای دیگر کالا">{PLACES.filter((p) => p !== place).map((p) => <button key={p} type="button" onClick={() => onPlace(p)}>{PLACE_FA[p]}</button>)}</nav></div>
        <p>{WHAT[place]}{place === 'none' && rows.some((r) => pos(r).employerWaiting > 0) && ' کالای در تعهد کارفرما که هنوز نفرستاده نیز در همین فهرست است.'}</p>
        {rows.length > 0 && <div className="sup-views" role="group" aria-label="فیلتر اقلام">{views.map((v) => <button key={v.k} type="button" aria-pressed={cur.k === v.k} onClick={() => { setFlt(v.k); setTop(STEP) }}>{v.label} {fa(v.list.length)}</button>)}</div>}
        {!rows.length ? <p className="sup-none">الان کالایی در این جا نیست.</p> : (
          <table className="sup-table">
            <thead><tr><th>قلم</th><th>{QTY[place]}</th>{supply.money && <th>ارزش، میلیارد ریال</th>}<th>{ahead ? 'تاریخ نیاز' : 'از نیاز پروژه'}</th></tr></thead>
            <tbody>{list.slice(0, top).map((r) => {
              const x = mat.get(r.materialId), p = pos(r), pr = m.priorityById.get(r.materialId), days = pr?.daysToNeed
              return (
                <tr key={r.materialId} onClick={() => onItem(r.materialId)}>
                  <td><button type="button">{x?.description || x?.materialCode}</button><small><bdi>{x?.materialCode}</bdi>{x?.facility && ` · ${x.facility}`}</small></td>
                  <td>{fa(r.qty, 1)} <bdi>{p.unit}</bdi>{place === 'store' && p.reserved > 0 && <small>{fa(p.reserved, 1)} رزرو</small>}{place === 'none' && p.employerWaiting > 0 && <small>{fa(p.employerWaiting, 1)} از کارفرما</small>}</td>
                  {supply.money && <td>{amount(supply, r.value)}</td>}
                  <td>{ahead ? <>{x?.needDate ? fmtD(x.needDate) : 'ثبت نشده'}{days != null && <small data-bad={days < 0 || undefined}>{days < 0 ? `${fa(-days)} روز گذشته` : days ? `${fa(days)} روز مانده` : 'امروز'}</small>}</> : p.requiredQty > 0 ? `${fa(Math.floor((r.qty / p.requiredQty) * 100 + 1e-9))}٪` : 'بدون نیاز ثبت‌شده'}</td>
                </tr>
              )
            })}</tbody>
          </table>
        )}
        {list.length > top && <button type="button" className="sup-btn sup-next" onClick={() => setTop(top + STEP * 2)}>{fa(list.length - top)} قلم دیگر</button>}
      </main>
      <aside>
        <h3>کار بعدی</h3>
        <div className="sup-do">{DO[place].map(([label, tab, sub], i) => <button key={label} type="button" className="sup-btn" data-first={i === 0 || undefined} onClick={() => onGo(tab, sub)}>{label}</button>)}</div>
        {place !== 'used' && <><h3>{place === 'none' ? 'سفارش‌های پیش‌نویس' : 'سفارش‌های همین‌جا'}</h3>
          {orders.length ? <ul className="sup-orders">{orders.slice(0, 8).map((o) => <OrderRow key={o.po.id} o={o} onOpen={() => onOrder(o.po.id)} />)}</ul> : <p>{place === 'none' ? 'سفارش پیش‌نویسی نیست.' : place === 'store' ? 'امضای MRS هیچ سفارشی نمانده است.' : 'سفارش بازی در این جا نیست.'}</p>}</>}
      </aside>
    </div>
  )
}
