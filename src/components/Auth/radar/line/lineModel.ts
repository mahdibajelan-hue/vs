/** The project line — pure: where its stops stand and what each group is called on it. */

export interface GroupLook { short: string; /** the colour of the group on a picture; on the line it is --pl-<id> */ light: string }
export const GROUP: Record<string, GroupLook> = {
  watch: { short: 'پایش', light: '#7fe0c3' },
  time: { short: 'زمان و اجرا', light: '#f5c979' },
  money: { short: 'قرارداد', light: '#a9c6ff' },
  risk: { short: 'ریسک', light: '#ffb3a4' },
  assets: { short: 'زمین', light: '#bfe392' },
}

export interface LineLook { /** the middle of each stop, by group */ stops: number[][]; /** a stop's height */ size: number; top: number; bottom: number }
/** Every stop between the mark at the top and «خانه» at the foot, never scrolled: the shorter the window, the closer they stand. */
export function layLine(counts: number[], height: number, head = 74, foot = 66): LineLook {
  const n = counts.reduce((a, b) => a + b, 0), pad = 15, top = head + pad, bottom = Math.max(top + 1, height - foot - pad)
  const breaks = Math.max(0, counts.length - 1), gap = Math.min(22, height * 0.018)
  // a menu of a few modules is not pulled apart over the whole height
  const step = Math.min(40, Math.max(0, (bottom - top - gap * breaks) / Math.max(1, n - 1)))
  let y = top
  const stops = counts.map((c, g) => Array.from({ length: c }, (_, i) => { if (g || i) y += step + (i ? 0 : gap); return y }))
  return { stops, size: Math.min(30, step), top, bottom: y }
}

/** the panel beside the line: level with its group and inside the window */
export const panelTop = (middle: number, panel: number, height: number, margin = 12) => Math.max(margin, Math.min(height - panel - margin, middle - panel / 2))
/** rows of the search box that match what is typed */
export const matches = (label: string, q: string) => label.replace(/\u200c/g, ' ').toLowerCase().includes(q.replace(/\u200c/g, ' ').trim().toLowerCase())
