import { memo, useEffect, useRef, useState, type CSSProperties } from 'react'
import { bn, fa } from '../components/control/common'
import { pipesAt, PLACE_FA, PLACES, type Place, type Supply } from './supplyModel'
import day from './art/day.webp'
import daySmall from './art/day-small.webp'
import dayGoods from './art/day-goods.webp'
import dayAt from './art/day.json'
import night from './art/night.webp'
import nightSmall from './art/night-small.webp'
import nightGoods from './art/night-goods.webp'
import nightAt from './art/night.json'

type Patch = number[] // where it lies in the sheet, its size, and where it goes in the 2880 × 1200 picture
const ART = { day: { small: daySmall, large: day, goods: dayGoods, at: dayAt as Record<Place, Patch[]> }, night: { small: nightSmall, large: night, goods: nightGoods, at: nightAt as Record<Place, Patch[]> } }
/** the order the scene was built in: a later one may stand before an earlier one */
const LAID: Place[] = ['none', 'mill', 'store', 'used', 'wait', 'road']
/** in the picture (shares of it): where the stem of the name starts, the ground that opens the place, and its middle */
export const SPOT: Record<Place, { foot: [number, number]; ground: [number, number, number, number]; middle: [number, number] }> = {
  none: { foot: [.905, .7], ground: [.862, .46, .138, .23], middle: [.92, .58] }, mill: { foot: [.755, .7], ground: [.612, .3, .248, .38], middle: [.74, .54] }, road: { foot: [.605, .745], ground: [.38, .625, .28, .115], middle: [.52, .66] },
  wait: { foot: [.452, .66], ground: [.386, .44, .09, .185], middle: [.43, .54] }, store: { foot: [.27, .7], ground: [.16, .35, .226, .33], middle: [.275, .54] }, used: { foot: [.085, .62], ground: [0, .46, .155, .16], middle: [.09, .54] },
}
const NAMES = .768 // all names stand on one line
const pc = (n: number) => `${(n * 100).toFixed(2)}%`
export const amount = (s: Supply, v: number) => (s.money ? bn(v, v < 1e10 ? 1 : 0) : fa(v))

/**
 * The way of the goods from the air. The land is one picture; every pipe on it is a piece of its own, laid down as many times as
 * the project's own figures say, so the piles are the data and nothing in them is drawn for show.
 */
export const SupplyPicture = memo(function SupplyPicture({ supply, dark, open, onPlace }: { supply: Supply | null; dark: boolean; open: boolean; onPlace: (p: Place) => void }) {
  const art = ART[dark ? 'night' : 'day'], canvas = useRef<HTMLCanvasElement>(null), [sheet, setSheet] = useState<{ of: string; img: HTMLImageElement } | null>(null), [shown, setShown] = useState('')
  useEffect(() => { let on = true; const img = new Image(); img.src = art.goods; img.decode().then(() => { if (on) setSheet({ of: art.goods, img }) }).catch(() => undefined); return () => { on = false } }, [art])
  const n = supply && pipesAt(supply), key = n ? LAID.map((k) => n[k]).join() : ''
  useEffect(() => {
    const q = canvas.current?.getContext('2d'); if (!q) return
    q.clearRect(0, 0, 2880, 1200)
    if (n && sheet?.of === art.goods) for (const k of LAID) for (const [sx, sy, w, h, x, y] of art.at[k].slice(0, n[k])) if (w) q.drawImage(sheet.img, sx, sy, w, h, x, y, w, h)
  }, [key, sheet, art]) // eslint-disable-line react-hooks/exhaustive-deps
  const ready = shown === art.large
  return (
    <div className="sup-pic" data-shown={ready || undefined}>
      <img key={art.large} alt="" draggable={false} decoding="async" fetchPriority="high" src={art.small} srcSet={`${art.small} 1440w, ${art.large} 2880w`} sizes="100vw" onLoad={() => setShown(art.large)} />
      <canvas ref={canvas} width={2880} height={1200} aria-hidden />
      {supply && !open && PLACES.map((k) => {
        const p = supply.places[k], s = SPOT[k], [x, y, w, h] = s.ground
        return (
          <div key={k} className="sup-place" data-k={k}>
            <button type="button" className="sup-ground" tabIndex={-1} aria-hidden style={{ left: pc(x), top: pc(y), width: pc(w), height: pc(h) }} onClick={() => onPlace(k)} />
            <button type="button" className="sup-tag" style={{ left: pc(s.foot[0]), top: pc(s.foot[1]), '--stem': (NAMES - s.foot[1]) * 41.667 } as CSSProperties} onClick={() => onPlace(k)}>
              <i aria-hidden /><span><em>{PLACE_FA[k]}</em><b>{amount(supply, supply.money ? p.total : p.rows.length)} <small>{supply.money ? `· ${fa(p.rows.length)} قلم` : 'قلم'}</small></b></span>
            </button>
          </div>
        )
      })}
    </div>
  )
})
