import { useEffect, useRef, useState } from 'react'
import body from './art/body.webp'
import hand from './art/hand.webp'
import medallion from './art/medallion.webp'
import still from './art/still.webp'
import { createAvid, FX_H, FX_W, H, W, type Avid } from './engine'
import type { Mood } from './moods'

const calmly = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** the treasury opens once in a visit; later he only steps out of the light */
const SEEN = 'farin.avid.seen'
const firstTime = () => { try { const first = !sessionStorage.getItem(SEEN); sessionStorage.setItem(SEEN, '1'); return first } catch { return false } }

/** The living picture, and nothing else: what he shows is told to him. Where it cannot be drawn, a still picture stands in its place. */
export function AvidFigure({ mood, present, paused, reading, onGone }: { mood: Mood; present: boolean; /** hidden behind something: no work is done */ paused?: boolean; reading: string | null; onGone: () => void }) {
  const figure = useRef<HTMLCanvasElement>(null), behind = useRef<HTMLCanvasElement>(null), light = useRef<HTMLCanvasElement>(null), avid = useRef<Avid | null>(null), here = useRef({ mood, present, reading }), [flat, setFlat] = useState(false), [ready, setReady] = useState(false)
  here.current = { mood, present, reading }
  useEffect(() => {
    let live = true
    if (figure.current && behind.current && light.current) createAvid({ figure: figure.current, behind: behind.current, light: light.current, art: [body, hand, medallion], calm: calmly(), onLost: () => { if (live) setFlat(true) } }).then((a) => { if (!live) return a.destroy(); avid.current = a; setReady(true) }, () => { if (live) setFlat(true) })
    return () => { live = false; avid.current?.destroy(); avid.current = null; setReady(false) }
  }, [])
  useEffect(() => {
    if (flat) { if (!present) onGone(); return }
    if (!ready) return
    if (present) { avid.current?.appear(firstTime()); return }
    avid.current?.leave(); const t = window.setTimeout(onGone, calmly() ? 0 : 320); return () => window.clearTimeout(t)
  }, [ready, flat, present, onGone])
  useEffect(() => { avid.current?.mood(mood) }, [mood, ready])
  useEffect(() => { avid.current?.words(reading) }, [reading, ready])
  useEffect(() => { if (ready) avid.current?.run(!paused) }, [paused, ready])
  // his eyes notice the pointer
  useEffect(() => {
    if (!ready || calmly()) return
    const see = (e: PointerEvent) => { const r = figure.current?.getBoundingClientRect(); if (r) avid.current?.look((e.clientX - r.left - r.width * .5) / window.innerWidth * 2, (e.clientY - r.top - r.height * .2) / window.innerHeight * 1.6) }
    window.addEventListener('pointermove', see, { passive: true }); return () => window.removeEventListener('pointermove', see)
  }, [ready])
  return (
    <div className="av-figure" role="img" aria-label="آوید، دستیار فرین">
      {flat ? <img src={still} alt="" width={W} height={H} /> : <><canvas ref={behind} width={W} height={H} /><canvas ref={figure} /><canvas ref={light} className="av-light" width={FX_W} height={FX_H} /></>}
    </div>
  )
}
