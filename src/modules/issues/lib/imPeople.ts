import type { ImIssue, ImTask } from '../types'
import { dayDiff, effectiveDue, isActiveIssue, isTaskOpen, stageOf } from './imModel'

/**
 * Who follows their work on time — for the weekly meeting. Each person is measured on the issues they pursue (مسئول انجام)
 * and the actions they execute: what they finished in the period (on time or late) and what is still open now (on schedule
 * or overdue). Only work recorded in the system under the person's name counts.
 */
export type PersonState = 'doneOnTime' | 'doneLate' | 'openOk' | 'openLate'
export const PERSON_STATE_FA: Record<PersonState, string> = { doneOnTime: 'انجام‌شده به‌موقع', doneLate: 'انجام‌شده با تأخیر', openOk: 'باز، در مهلت', openLate: 'باز و معوق' }

export interface PersonUnit { state: PersonState; kind: 'issue' | 'task'; code: string; title: string; lateDays: number }
export interface PersonRow {
  userId: string
  units: PersonUnit[]
  count: Record<PersonState, number>
  issues: { closed: number; open: number }
  tasks: { done: number; open: number }
  /** share of the person's work that is on time: finished on time + still open within its deadline, over everything counted */
  onTimePct: number
  /** worst open delay in days (0 when nothing is overdue) */
  maxLate: number
  verdict: 'good' | 'weak' | 'mid' | 'few'
}

/** Below this many counted items a person is shown but not judged. */
export const MIN_ITEMS = 3

const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null)

/** `days` back from `today` (inclusive). Pure: tested in issuesV2.test.mjs. */
export function peopleScorecard(issues: ImIssue[], tasks: ImTask[], today: string, days: number): { from: string; rows: PersonRow[] } {
  const from = new Date(Date.parse(`${today}T12:00:00Z`) - (days - 1) * 86_400_000).toISOString().slice(0, 10)
  const by = new Map<string, PersonUnit[]>()
  const add = (uid: string | null | undefined, u: PersonUnit) => { if (uid) by.set(uid, [...(by.get(uid) ?? []), u]) }
  const issueById = new Map(issues.map((i) => [i.id, i]))

  for (const i of issues) {
    const due = effectiveDue(i)
    const code = i.code ?? ''
    if (stageOf(i) === 'closed') {
      const closed = day(i.closedAt)
      if (closed && closed >= from && closed <= today) {
        const late = Math.max(0, dayDiff(due, closed))
        add(i.pursuerId, { state: late > 0 ? 'doneLate' : 'doneOnTime', kind: 'issue', code, title: i.title, lateDays: late })
      }
    } else if (isActiveIssue(i)) {
      const late = Math.max(0, dayDiff(due, today))
      add(i.pursuerId, { state: late > 0 ? 'openLate' : 'openOk', kind: 'issue', code, title: i.title, lateDays: late })
    }
  }
  for (const t of tasks) {
    const parent = issueById.get(t.issueId)
    if (!parent) continue // only actions of the issues in view (project scope)
    const code = parent.code ?? ''
    if (t.status === 'done') {
      const done = day(t.verifiedAt) ?? day(t.completionClaimedAt) ?? day(t.lastProgressAt)
      if (done && done >= from && done <= today) {
        const late = t.dueDate ? Math.max(0, dayDiff(t.dueDate, done)) : 0
        add(t.executorId, { state: late > 0 ? 'doneLate' : 'doneOnTime', kind: 'task', code, title: t.title, lateDays: late })
      }
    } else if (isTaskOpen(t)) {
      const late = t.dueDate ? Math.max(0, dayDiff(t.dueDate, today)) : 0
      add(t.executorId, { state: late > 0 ? 'openLate' : 'openOk', kind: 'task', code, title: t.title, lateDays: late })
    }
  }

  const order: PersonState[] = ['doneOnTime', 'doneLate', 'openOk', 'openLate']
  const rows: PersonRow[] = [...by.entries()].map(([userId, list]) => {
    const units = [...list].sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state))
    const count = { doneOnTime: 0, doneLate: 0, openOk: 0, openLate: 0 }
    for (const u of units) count[u.state]++
    const total = units.length
    const onTimePct = total ? Math.round(((count.doneOnTime + count.openOk) / total) * 100) : 0
    const verdict: PersonRow['verdict'] = total < MIN_ITEMS ? 'few'
      : onTimePct >= 80 && count.openLate === 0 ? 'good'
      : onTimePct < 50 || count.openLate >= 3 ? 'weak'
      : 'mid'
    return {
      userId, units, count, onTimePct, verdict,
      maxLate: Math.max(0, ...units.filter((u) => u.state === 'openLate').map((u) => u.lateDays)),
      issues: { closed: units.filter((u) => u.kind === 'issue' && u.state.startsWith('done')).length, open: units.filter((u) => u.kind === 'issue' && u.state.startsWith('open')).length },
      tasks: { done: units.filter((u) => u.kind === 'task' && u.state.startsWith('done')).length, open: units.filter((u) => u.kind === 'task' && u.state.startsWith('open')).length },
    }
  })
  // judged people first, best on-time share first; ties: fewer overdue, then more finished
  const judged = (r: PersonRow) => (r.verdict === 'few' ? 1 : 0)
  rows.sort((a, b) => judged(a) - judged(b) || b.onTimePct - a.onTimePct || a.count.openLate - b.count.openLate || (b.count.doneOnTime + b.count.doneLate) - (a.count.doneOnTime + a.count.doneLate))
  return { from, rows }
}

// ── the chart: lieflat-charts «F5 Tick Rows» (basics-gallery · C1 tick rows), palm preset ─────────────────────────────
// One row = one person's queue, one tick = one issue or action. Ticks are grouped by state; the amber accent (the preset's
// single HERO) marks only what is open and overdue — the thing to raise in the meeting. Dot under every fifth tick, big
// on-time share at the row end. Shared by the page (inline) and the printed report, so both show the same picture.
export const PALM = { BG: '#F0EFEB', TXT: '#58402E', MUT: 'rgba(88,64,46,.60)', LAB: 'rgba(88,64,46,.72)', GRID: 'rgba(88,64,46,.16)', FAINT: 'rgba(88,64,46,.32)' }
export const STATE_COLOR: Record<PersonState, string> = { doneOnTime: '#43593B', doneLate: '#ACAD79', openOk: '#77835A', openLate: '#D4A017' }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)
const fa = (n: number) => n.toLocaleString('fa-IR')

/** Deterministic jitter (the gallery's rnd(i,k)): same picture on every refresh. */
const rnd = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }

export function tickRowsSvg(rows: PersonRow[], name: (id: string) => string, opts: { animate?: boolean } = {}): string {
  const W = 640, LABEL = 150, END = 74, ROW = 40, TOP = 14
  const maxN = Math.max(6, ...rows.map((r) => r.units.length))
  const px = Math.min(14, (W - LABEL - END - 16) / maxN)
  const H = TOP + rows.length * ROW + 30
  const X1 = W - LABEL // RTL: names on the right, queue grows leftward
  const a = (delay: number) => (opts.animate ? ` class="lf-fade" style="animation-delay:${delay.toFixed(3)}s"` : '')
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="مقایسهٔ به‌موقع بودن کارهای افراد" style="font-family:Vazirmatn,Inter,Tahoma,sans-serif;direction:rtl">`
  rows.forEach((r, i) => {
    const y = TOP + i * ROW + 20
    const d = i * 0.08
    out += `<text x="${X1 + 8}" y="${y + 3}" font-size="12" font-weight="700" fill="${PALM.LAB}" text-anchor="end"${a(d)}>${esc(name(r.userId))}</text>`
    out += `<line x1="${X1}" y1="${y + 9}" x2="${X1 - maxN * px}" y2="${y + 9}" stroke="${PALM.GRID}" stroke-width="1"${a(d)}/>`
    r.units.forEach((u, k) => {
      const x = X1 - k * px - px / 2, h = 10 + rnd(k + 1, i + 2) * 7
      out += `<line x1="${x.toFixed(1)}" y1="${y + 9}" x2="${x.toFixed(1)}" y2="${(y + 9 - h).toFixed(1)}" stroke="${STATE_COLOR[u.state]}" stroke-width="${u.state === 'openLate' ? 2.6 : 2}" stroke-linecap="round" opacity="${(0.85 + rnd(k + 3, i + 5) * 0.15).toFixed(2)}"${a(d + k * 0.012)}><title>${esc(`${u.code ? u.code + ' — ' : ''}${u.title} · ${PERSON_STATE_FA[u.state]}${u.lateDays ? ` · ${fa(u.lateDays)} روز تأخیر` : ''}`)}</title></line>`
      if (k % 5 === 4) out += `<circle cx="${x.toFixed(1)}" cy="${y + 13}" r="1" fill="${PALM.FAINT}"${a(d + k * 0.012)}/>`
    })
    const tone = r.verdict === 'weak' ? '#B45309' : PALM.TXT
    out += `<text x="${(X1 - r.units.length * px - 10).toFixed(1)}" y="${y + 5}" font-size="15" font-weight="800" fill="${tone}" text-anchor="start"${a(0.4 + d)}>${fa(r.onTimePct)}٪</text>`
  })
  out += `<text x="${W / 2}" y="${H - 8}" font-size="9.5" font-weight="600" fill="${PALM.MUT}" text-anchor="middle" letter-spacing=".04em"${a(0.9)}>هر خط = یک مسئله یا اقدام · نقطه زیر هر پنجمین · عدد = سهم کارهای به‌موقع</text>`
  return out + '</svg>'
}
