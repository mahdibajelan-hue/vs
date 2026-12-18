import { formatJalali } from '../../../lib/jalali'
import type { ImIssue, ImIssuePriority } from '../types'
import { IM_PRIORITY_LABEL_FA } from '../types'
import { isActiveIssue, stageOf } from './imModel'
import type { PersonRow, PersonState } from './imPeople'

/**
 * The weekly report's charts, drawn as self-contained SVG strings so the page and the printed report show the same
 * figures (the print window has no React). Choices follow the chart-designer guide: columns for new-vs-closed per
 * week with the backlog as a line (trend), a donut for open issues by severity (≤ 4 parts), stacked horizontal bars to
 * compare people (comparison among items, sorted), and a ranking by on-time share. Bars start at zero, every chart is
 * labelled with its numbers, and colour always carries a word beside it.
 */

const fa = (n: number) => Math.round(n).toLocaleString('fa-IR')
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)
const day = (iso: string) => Date.parse(`${iso.slice(0, 10)}T12:00:00Z`)
const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export const WC = { created: '#6366f1', closed: '#10b981', backlog: '#f59e0b', overdue: '#ef4444', grid: 'rgba(148,163,184,.28)', ink: 'currentColor' }
export const SEV_COLOR: Record<ImIssuePriority, string> = { critical: '#dc2626', high: '#f97316', medium: '#eab308', low: '#94a3b8' }
/** people: green family for what is done, blue for open in time, red for overdue — readable for colour-blind eyes too (the legend names each) */
export const PERSON_COLOR: Record<PersonState, string> = { doneOnTime: '#059669', doneLate: '#86efac', openOk: '#60a5fa', openLate: '#ef4444' }

export interface FlowWeek { label: string; from: string; to: string; created: number; closed: number; backlog: number }

/** the last `weeks` weeks ending today: issues raised, issues closed, and the open backlog at each week's end */
export function weeklyFlow(issues: ImIssue[], today: string, weeks = 8): FlowWeek[] {
  const end = day(today), out: FlowWeek[] = []
  for (let w = weeks - 1; w >= 0; w--) {
    const to = end - w * 7 * 86_400_000, from = to - 6 * 86_400_000
    const f = isoOf(from), t = isoOf(to)
    const created = issues.filter((i) => i.createdAt.slice(0, 10) >= f && i.createdAt.slice(0, 10) <= t).length
    const closed = issues.filter((i) => stageOf(i) === 'closed' && i.closedAt && i.closedAt.slice(0, 10) >= f && i.closedAt.slice(0, 10) <= t).length
    const backlog = issues.filter((i) => i.createdAt.slice(0, 10) <= t && !(stageOf(i) === 'closed' && i.closedAt && i.closedAt.slice(0, 10) <= t) && stageOf(i) !== 'cancelled').length
    out.push({ label: formatJalali(t).slice(5), from: f, to: t, created, closed, backlog })
  }
  return out
}

export function openBySeverity(issues: ImIssue[]): { k: ImIssuePriority; n: number }[] {
  const open = issues.filter(isActiveIssue)
  return (['critical', 'high', 'medium', 'low'] as ImIssuePriority[]).map((k) => ({ k, n: open.filter((i) => (i.severity ?? i.priority) === k).length }))
}

// a scale whose middle line is a whole number too (2, 4, 10, 20, 40, 100…)
const niceMax = (v: number) => { if (v <= 2) return 2; if (v <= 4) return 4; const p = 10 ** Math.floor(Math.log10(v)); const m = Math.ceil(v / p) * p; return m % 2 ? m + p : m }

/** columns: raised vs closed per week, with the open backlog as a line on its own scale */
export function flowSvg(rows: FlowWeek[]): string {
  const W = 640, H = 250, L = 34, R = 34, T = 16, B = 34
  const cw = (W - L - R) / rows.length, bw = Math.min(18, cw / 3)
  const m = niceMax(Math.max(1, ...rows.flatMap((r) => [r.created, r.closed])))
  const mb = niceMax(Math.max(1, ...rows.map((r) => r.backlog)))
  const y = (v: number) => T + (H - T - B) * (1 - v / m), yb = (v: number) => T + (H - T - B) * (1 - v / mb)
  // the newest week on the right reads naturally in a right-to-left report
  const x = (i: number) => W - R - cw * (i + 0.5)
  const grid = [0, 0.5, 1].map((f) => `<line x1="${L}" x2="${W - R}" y1="${y(m * f)}" y2="${y(m * f)}" stroke="${WC.grid}"/><text x="${W - R + 6}" y="${y(m * f) + 4}" font-size="10" fill="${WC.ink}" opacity=".6" text-anchor="start">${fa(m * f)}</text><text x="${L - 6}" y="${yb(mb * f) + 4}" font-size="10" fill="${WC.backlog}" text-anchor="end">${fa(mb * f)}</text>`).join('')
  const rev = [...rows].reverse()
  const cols = rev.map((r, i) => {
    const cx = x(i)
    const bar = (v: number, dx: number, c: string, label: string) => `<rect x="${cx + dx - bw / 2}" y="${y(v)}" width="${bw}" height="${Math.max(0, y(0) - y(v))}" rx="3" fill="${c}"><title>${label}: ${fa(v)}</title></rect>${v ? `<text x="${cx + dx}" y="${y(v) - 4}" font-size="10" text-anchor="middle" fill="${WC.ink}">${fa(v)}</text>` : ''}`
    return `${bar(r.created, bw * 0.6, WC.created, 'ثبت‌شده')}${bar(r.closed, -bw * 0.6, WC.closed, 'بسته‌شده')}<text x="${cx}" y="${H - 12}" font-size="10" text-anchor="middle" fill="${WC.ink}" opacity=".7">${esc(r.label)}</text>`
  }).join('')
  const pts = rev.map((r, i) => `${x(i)},${yb(r.backlog)}`).join(' ')
  const dots = rev.map((r, i) => `<circle cx="${x(i)}" cy="${yb(r.backlog)}" r="3.5" fill="${WC.backlog}"><title>مسائل باز در پایان هفته: ${fa(r.backlog)}</title></circle>`).join('')
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="روند هفتگی مسائل ثبت‌شده و بسته‌شده" style="width:100%;height:auto;font-family:inherit;direction:ltr">${grid}${cols}<polyline points="${pts}" fill="none" stroke="${WC.backlog}" stroke-width="2.4" stroke-linejoin="round"/>${dots}</svg>`
}

/** donut of open issues by severity, the total in the middle */
export function severityDonutSvg(parts: { k: ImIssuePriority; n: number }[]): string {
  const total = parts.reduce((s, p) => s + p.n, 0), r = 62, sw = 26, C = 2 * Math.PI * r
  let off = 0
  const arcs = total ? parts.filter((p) => p.n).map((p) => {
    const len = (p.n / total) * C
    const a = `<circle cx="90" cy="90" r="${r}" fill="none" stroke="${SEV_COLOR[p.k]}" stroke-width="${sw}" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 90 90)"><title>${IM_PRIORITY_LABEL_FA[p.k]}: ${fa(p.n)}</title></circle>`
    off += len; return a
  }).join('') : `<circle cx="90" cy="90" r="${r}" fill="none" stroke="${WC.grid}" stroke-width="${sw}"/>`
  return `<svg viewBox="0 0 180 180" role="img" aria-label="مسائل باز به تفکیک شدت" style="width:100%;max-width:190px;height:auto;font-family:inherit;direction:ltr">${arcs}<text x="90" y="88" text-anchor="middle" font-size="30" font-weight="800" fill="${WC.ink}">${fa(total)}</text><text x="90" y="110" text-anchor="middle" font-size="11" fill="${WC.ink}" opacity=".65">مسئلهٔ باز</text></svg>`
}

/** each person: one stacked bar of their work (done on time, done late, open in time, overdue), most overdue first */
export function peopleBarsSvg(rows: PersonRow[], name: (id: string) => string, max = 12): string {
  const list = [...rows].sort((a, b) => b.count.openLate - a.count.openLate || (b.count.openOk + b.count.openLate) - (a.count.openOk + a.count.openLate)).slice(0, max)
  const states: PersonState[] = ['doneOnTime', 'doneLate', 'openOk', 'openLate']
  const W = 640, row = 30, H = Math.max(1, list.length) * row + 8, NAME = 140, NUM = 70
  const total = (p: PersonRow) => states.reduce((s, k) => s + p.count[k], 0)
  const m = Math.max(1, ...list.map(total))
  const span = W - NAME - NUM
  const bars = list.map((p, i) => {
    const y = 4 + i * row
    let xr = W - NAME // bars grow leftwards from the names (right-to-left)
    const segs = states.map((k) => {
      const w = (p.count[k] / m) * span
      if (!w) return ''
      xr -= w
      return `<rect x="${xr}" y="${y + 5}" width="${Math.max(1, w - 1.5)}" height="${row - 12}" rx="3" fill="${PERSON_COLOR[k]}"><title>${esc(name(p.userId))} — ${k === 'doneOnTime' ? 'انجام به‌موقع' : k === 'doneLate' ? 'انجام با تأخیر' : k === 'openOk' ? 'باز در مهلت' : 'معوق'}: ${fa(p.count[k])}</title></rect>${w > 18 ? `<text x="${xr + w / 2}" y="${y + row / 2 + 4}" font-size="10.5" text-anchor="middle" fill="${k === 'doneLate' ? '#14532d' : '#fff'}" font-weight="700">${fa(p.count[k])}</text>` : ''}`
    }).join('')
    const late = p.count.openLate
    return `<text x="${W - 4}" y="${y + row / 2 + 4}" font-size="12" text-anchor="end" fill="${WC.ink}" font-weight="600">${esc(name(p.userId))}</text>${segs}<text x="${xr - 8}" y="${y + row / 2 + 4}" font-size="11" text-anchor="end" fill="${late ? WC.overdue : WC.ink}" font-weight="${late ? 800 : 500}" opacity="${late ? 1 : 0.7}">${late ? `${fa(late)} معوق` : `${fa(p.onTimePct)}٪ به‌موقع`}</text>`
  }).join('')
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="مقایسهٔ کار افراد" style="width:100%;height:auto;font-family:inherit;direction:ltr">${bars}</svg>`
}

/** ranking by on-time share (people with enough items to judge), best first — the board people look for themselves on */
export function ranking(rows: PersonRow[]): PersonRow[] {
  return rows.filter((r) => r.verdict !== 'few').sort((a, b) => b.onTimePct - a.onTimePct || a.count.openLate - b.count.openLate || (b.count.doneOnTime) - (a.count.doneOnTime))
}

export function legendHtml(items: [string, string][]): string {
  return items.map(([c, l]) => `<span class="wk-key"><i style="background:${c}"></i>${esc(l)}</span>`).join('')
}
