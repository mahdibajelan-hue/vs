import { useEffect, useRef, useState } from 'react'
import { bringToLife, lightSize, type Character, type Living } from './engine'
import type { Mood } from './moods'

const calmly = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** the treasury opens once in a visit; later he only steps out of the light */
const SEEN = 'farin.avid.seen'
const firstTime = () => { try { const first = !sessionStorage.getItem(SEEN); sessionStorage.setItem(SEEN, '1'); return first } catch { return false } }

/** The living picture, and nothing else: what he shows is told to him. Where it cannot be drawn, a still picture stands in its place. */
export function Figure({ who, mood, present, paused, reading, onGone }: { who: Character; mood: Mood; present: boolean; /** hidden behind something: no work is done */ paused?: boolean; reading: string | null; onGone: () => void }) {
  const figure = useRef<HTMLCanvasElement>(null), behind = useRef<HTMLCanvasElement>(null), light = useRef<HTMLCanvasElement>(null), living = useRef<Living | null>(null), [flat, setFlat] = useState(false), [ready, setReady] = useState(false)
  useEffect(() => {
    let live = true
    if (figure.current && behind.current && light.current) bringToLife(who, { figure: figure.current, behind: behind.current, light: light.current, calm: calmly(), onLost: () => { if (live) setFlat(true) } }).then((a) => { if (!live) return a.destroy(); living.current = a; setReady(true) }, () => { if (live) setFlat(true) })
    return () => { live = false; living.current?.destroy(); living.current = null; setReady(false) }
  }, [who])
  useEffect(() => {
    if (flat) { if (!present) onGone(); return }
    if (!ready) return
    if (present) { living.current?.appear(firstTime()); return }
    living.current?.leave(); const t = window.setTimeout(onGone, calmly() ? 0 : 320); return () => window.clearTimeout(t)
  }, [ready, flat, present, onGone])
  useEffect(() => { living.current?.mood(mood) }, [mood, ready])
  useEffect(() => { living.current?.words(reading) }, [reading, ready])
  useEffect(() => { if (ready) living.current?.run(!paused) }, [paused, ready])
  // his eyes notice the pointer
  useEffect(() => {
    if (!ready || calmly()) return
    const see = (e: PointerEvent) => { const r = figure.current?.getBoundingClientRect(); if (r) living.current?.look((e.clientX - r.left - r.width * .5) / window.innerWidth * 2, (e.clientY - r.top - r.height * .2) / window.innerHeight * 1.6) }
    window.addEventListener('pointermove', see, { passive: true }); return () => window.removeEventListener('pointermove', see)
  }, [ready])
  const fx = lightSize(who)
  return (
    <div className="av-figure" role="img" aria-label={`${who.name}، دستیار فرین`}>
      {flat ? <img src={who.still} alt="" width={who.w} height={who.h} /> : <><canvas ref={behind} width={who.w} height={who.h} /><canvas ref={figure} /><canvas ref={light} className="av-light" width={fx[0]} height={fx[1]} /></>}
    </div>
  )
}
