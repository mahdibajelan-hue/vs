import { create } from 'zustand'

/** Whether Radin is on the page. He is called and sent back by the one button in the bar; `from` is where that button stands, so that he comes out of it and goes back into it. */
export const useRadin = create<{ open: boolean; from: DOMRect | null; toggle: (from: DOMRect) => void; close: () => void }>()((set) => ({
  open: false, from: null,
  toggle: (from) => set((s) => ({ open: !s.open, from })),
  close: () => set({ open: false }),
}))

export const RADIN_W = 76, RADIN_H = 90
const EDGE = 12
/** he never leaves the window */
export const within = (x: number, y: number, w: number, h: number) => ({ x: Math.max(4, Math.min(w - RADIN_W - 4, x)), y: Math.max(4, Math.min(h - RADIN_H - 4, y)) })
/** his own place: the lower left corner */
export const homeSpot = (w: number, h: number) => within(EDGE, h - RADIN_H - EDGE, w, h)
/** the question box and the answer open towards the larger part of the window */
export const opensTo = (x: number, y: number, w: number, h: number) => ({ side: x + RADIN_W / 2 > w / 2 ? 'left' as const : 'right' as const, way: y + RADIN_H / 2 > h / 2 ? 'up' as const : 'down' as const, room: Math.round((y + RADIN_H / 2 > h / 2 ? y + RADIN_H : h - y) - 62 - 10) })
