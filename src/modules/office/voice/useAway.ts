import { useEffect, useRef, useState } from 'react'

/** whether the scene has been scrolled away: then the clock moves into the bar that stays */
export function useAway<T extends HTMLElement>(on: boolean) {
  const at = useRef<T>(null), [away, setAway] = useState(false)
  useEffect(() => { const el = at.current; if (!on || !el) { setAway(false); return } const o = new IntersectionObserver((e) => setAway(!e[e.length - 1].isIntersecting), { rootMargin: '-90px 0px 0px 0px', threshold: 0.35 }); o.observe(el); return () => o.disconnect() }, [on])
  return [at, away] as const
}
