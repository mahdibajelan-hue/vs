/**
 * How the picture of a page is looked at — pure. The scene is `w`×`h` px and always covers the view (`vw`×`vh`) above
 * the panel, `bar` px high, that lies see-through over its foot, so the picture may be pushed up until its foot clears it.
 */
export interface Cam { x: number; y: number; z: number }
export interface Frame { vw: number; vh: number; w: number; h: number; bar: number }
export const Z_MAX = 3.2

const mid = (lo: number, v: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const clampCam = (c: Cam, f: Frame): Cam => { const z = mid(1, c.z, Z_MAX); return { z, x: mid(Math.min(0, f.vw - f.w * z), c.x, 0), y: mid(Math.min(0, f.vh - f.bar - f.h * z), c.y, 0) } }

/** the first look: the lowest thing to see (`low`, a share of the height) stand clear of the bar, and the far end (`far`) under the heading if there is room for both */
export function homeCam(f: Frame, low: number, far = .29, head = 96): Cam {
  const foot = f.vh - f.bar - f.h, clear = f.vh - f.bar - low * f.h
  return clampCam({ z: 1, x: (f.vw - f.w) / 2, y: Math.max(foot, Math.min(head - far * f.h, clear)) }, f)
}
/** closer or further, the point under (px, py) staying where it is */
export function zoomAt(c: Cam, f: Frame, by: number, px: number, py: number): Cam {
  const z = mid(1, c.z * by, Z_MAX), k = z / c.z
  return clampCam({ z, x: px - (px - c.x) * k, y: py - (py - c.y) * k }, f)
}
/** close to one point of the picture (shares of it), brought off the bar, the heading and the card opened there: `room` = the width left free (a card at the right when not given) */
export function closeCam(c: Cam, f: Frame, p: readonly [number, number], room: [number, number] = [f.vw * .1, Math.max(f.vw * .3, f.vw - 520)], z = 2): Cam {
  const to = Math.max(z, c.z), sx = mid(room[0], c.x + p[0] * f.w * c.z, room[1]), sy = mid(150, c.y + p[1] * f.h * c.z, Math.max(180, f.vh - f.bar - 150))
  return clampCam({ z: to, x: sx - p[0] * f.w * to, y: sy - p[1] * f.h * to }, f)
}
