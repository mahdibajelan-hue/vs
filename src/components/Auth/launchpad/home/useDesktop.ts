import { useSyncExternalStore } from 'react'

const QUERY = '(min-width: 1000px) and (hover: hover) and (pointer: fine)'
const list = () => window.matchMedia(QUERY)
/** a computer: a wide window and a mouse or touchpad (tablets and phones keep the tiles) */
export const useDesktop = () => useSyncExternalStore((on) => { const l = list(); l.addEventListener('change', on); return () => l.removeEventListener('change', on) }, () => list().matches, () => false)
