import { create } from 'zustand'

/** Whether Radin is on the page. He is called and sent back by the one button in the bar; `from` is where that button stands, so that he comes out of it and goes back into it. */
export const useRadin = create<{ open: boolean; from: DOMRect | null; /** the answer he comes with, after a command that changed the page */ told: number; tell: (turn: number) => void; toggle: (from: DOMRect) => void; close: () => void }>()((set) => ({
  open: false, from: null, told: 0,
  tell: (told) => set((s) => ({ told, open: true, from: s.open ? s.from : null })),
  toggle: (from) => set((s) => ({ open: !s.open, from, told: 0 })),
  close: () => set({ open: false, told: 0 }),
}))

const AT = 'farin.avid.at', AWAY = 'farin.avid.away'
const keep = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* a private window */ } }
const kept = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
export interface Shift { x: number; y: number }
/** a place remembered from before; anything unreadable is his own place */
export const readShift = (v: string | null): Shift => { try { const p = JSON.parse(v ?? '') as Shift; return Number.isFinite(p?.x) && Number.isFinite(p?.y) ? { x: p.x, y: p.y } : { x: 0, y: 0 } } catch { return { x: 0, y: 0 } } }
/** Avid on the home page. He, or the round button that stands for him while he is away, can be put anywhere, and this browser remembers where (`at`: how far from his own place).
 * The button in the bar sends him back to his own place, and calls him again. `here`: the home page that holds him is on the screen. */
export const useAvid = create<{ here: boolean; open: boolean; at: Shift; called: number; setOpen: (v: boolean) => void; put: (at: Shift) => void; toggle: () => void }>()((set, get) => ({
  here: false, open: kept(AWAY) !== '1', at: readShift(kept(AT)), called: 0,
  setOpen: (v) => { keep(AWAY, v ? null : '1'); set({ open: v }) },
  put: (at) => { keep(AT, at.x || at.y ? JSON.stringify(at) : null); set({ at }) },
  toggle: () => { const open = !get().open; if (!open) get().put({ x: 0, y: 0 }); get().setOpen(open); if (open) set((s) => ({ called: s.called + 1 })) },
}))
/** how far a box may be shifted and still be wholly inside the window; `b` is the box where it stands now, shifted by `now`; `roof` is the lower edge of the bar at the top, which nothing may go under */
export const shiftWithin = (to: Shift, now: Shift, b: { left: number; top: number; right: number; bottom: number }, w: number, h: number, roof = 0): Shift => ({
  x: Math.round(Math.max(now.x + 4 - b.left, Math.min(now.x + w - 4 - b.right, to.x))), y: Math.round(Math.max(now.y + roof + 4 - b.top, Math.min(now.y + h - 4 - b.bottom, to.y))),
})

export const RADIN_W = 76, RADIN_H = 90
const EDGE = 12
/** he never leaves the window */
export const within = (x: number, y: number, w: number, h: number) => ({ x: Math.max(4, Math.min(w - RADIN_W - 4, x)), y: Math.max(4, Math.min(h - RADIN_H - 4, y)) })
/** his own place: the lower left corner */
export const homeSpot = (w: number, h: number) => within(EDGE, h - RADIN_H - EDGE, w, h)
/** the question box and the answer open towards the larger part of the window */
export const opensTo = (x: number, y: number, w: number, h: number) => ({ side: x + RADIN_W / 2 > w / 2 ? 'left' as const : 'right' as const, way: y + RADIN_H / 2 > h / 2 ? 'up' as const : 'down' as const, room: Math.round((y + RADIN_H / 2 > h / 2 ? y + RADIN_H : h - y) - 62 - 10) })
