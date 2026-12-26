import { useSyncExternalStore } from 'react'

const QUERY = '(min-width: 1000px) and (hover: hover) and (pointer: fine)'
const list = () => window.matchMedia(QUERY)
// a sheet of paper is narrower than the window: the page must not turn into the phone's one while it is being printed
let kept: boolean | null = null
if (typeof window !== 'undefined') { window.addEventListener('beforeprint', () => { kept = list().matches }); window.addEventListener('afterprint', () => { kept = null }) }
/** a computer: a wide window and a mouse or touchpad (tablets and phones keep the tiles) */
export const useDesktop = () => useSyncExternalStore((on) => { const l = list(); l.addEventListener('change', on); window.addEventListener('afterprint', on); return () => { l.removeEventListener('change', on); window.removeEventListener('afterprint', on) } }, () => kept ?? list().matches, () => false)
