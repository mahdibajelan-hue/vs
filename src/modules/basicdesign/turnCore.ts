/**
 * Whose hands a basic-design document is in, since when and for how long — for the work lists and the time report. Pure.
 *
 * A document's life is a chain of turns: with the employer from a submission to its answer, with the design consultant from
 * an answer that asks for more (Commented, Rejected, Approved as Noted) to the next submission. Days are working days
 * (project setting; Saturday–Wednesday without the holidays) or calendar days; the day a turn starts is not counted.
 */
import type { EngCycleResult, EngCycleRow, EngDocRow } from '../execution/epcTypes'
import { addDays, jalaliParts, weekdayOf } from '../execution/lib/periods'
import { streamSettings } from './words'

export type Party = 'employer' | 'designer'
export interface DayRule { mode: 'work' | 'calendar'; /** 0 = Saturday … 6 = Friday */ week: number[]; /** holidays entered by the project (ISO), beside the fixed solar ones */ off: string[] }
export const DEFAULT_RULE: DayRule = { mode: 'work', week: [0, 1, 2, 3, 4], off: [] }
/** the deadlines and the way days are counted, from the project's settings */
export function ruleOf(raw: { bdReviewDays?: number; bdReplyDays?: number; bdDayMode?: 'work' | 'calendar'; bdWeek?: number[]; bdHolidays?: string[] }): { rule: DayRule; lim: Limits } {
  const s = streamSettings(raw)
  return { rule: { mode: s.bdDayMode ?? 'work', week: s.bdWeek?.length ? s.bdWeek : DEFAULT_RULE.week, off: s.bdHolidays ?? [] }, lim: { employer: s.bdReviewDays ?? 15, designer: s.bdReplyDays ?? 15 } }
}
/** the holidays that stand on the same solar date every year; the lunar ones move and are entered by the project */
const FIXED = new Set(['1/1', '1/2', '1/3', '1/4', '1/12', '1/13', '3/14', '3/15', '11/22', '12/29'])
const diff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5)

/** a counter of days between two dates by the rule; the working days are laid out once, so asking is cheap */
export function dayCounter(rule: DayRule): (from: string, to: string) => number {
  if (rule.mode === 'calendar') return diff
  const off = new Set(rule.off), start = '2020-03-20', sum: number[] = [0]
  const upTo = (d: string) => {
    const i = diff(start, d); if (i <= 0) return i
    while (sum.length <= i) { const x = addDays(start, sum.length), p = jalaliParts(x); sum.push(sum[sum.length - 1] + (rule.week.includes(weekdayOf(x)) && !off.has(x) && !FIXED.has(`${p.jm}/${p.jd}`) ? 1 : 0)) }
    return sum[i]
  }
  return (a, b) => upTo(b) - upTo(a)
}

export interface Turn { doc: EngDocRow; party: Party; /** the revision the turn is about: the one under review, or the one whose comments are being answered */ rev: string; /** 1 = the first review or correction of the document */ round: number; from: string; /** null: still going on */ to: string | null; result: EngCycleResult }
const BACK: EngCycleResult[] = ['commented', 'rejected', 'approved_as_noted']
/** the submissions that count on a date; an answer given later reads as not given yet */
export const cyclesOn = (d: Pick<EngDocRow, 'cycles'>, on: string): EngCycleRow[] => d.cycles.filter((c) => c.result !== 'withdrawn' && c.submittedOn <= on).sort((a, b) => a.seq - b.seq).map((c) => (c.resultOn && c.resultOn > on ? { ...c, result: 'pending', resultOn: null } : c))
export function turnsOf(d: EngDocRow, on: string): Turn[] {
  const cs = cyclesOn(d, on), out: Turn[] = []
  cs.forEach((c, i) => {
    const next = cs[i + 1]
    out.push({ doc: d, party: 'employer', rev: c.rev, round: i + 1, from: c.submittedOn, to: c.result === 'pending' ? next?.submittedOn ?? null : c.resultOn, result: c.result })
    if (c.resultOn && BACK.includes(c.result)) out.push({ doc: d, party: 'designer', rev: c.rev, round: i + 1, from: c.resultOn, to: next?.submittedOn ?? null, result: c.result })
  })
  return out
}

// ── the three lists of «کارهای من»
export type ListKey = 'todo' | 'employer' | 'designer'
export interface WorkRow { doc: EngDocRow; list: ListKey; /** the last submission, null when nothing was sent */ cycle: EngCycleRow | null; since: string | null; /** days waited */ days: number | null; /** the day the limit ends */ due: string | null; /** days left; negative = late; null = no deadline */ left: number | null }
export interface Limits { employer: number; designer: number }
/** `start`: the day the consultant could begin on a document (the approval of the list it came in), when nothing was sent yet */
export function workRows(docs: EngDocRow[], today: string, days: ReturnType<typeof dayCounter>, lim: Limits, start: (d: EngDocRow) => string | null, /** approved documents a changed source has reopened, and since when */ again?: Map<string, string>): WorkRow[] {
  const out: WorkRow[] = []
  for (const doc of docs) {
    if (doc.status === 'superseded') continue
    const cs = cyclesOn(doc, today), c = cs[cs.length - 1] ?? null
    if (!c) {
      if (doc.status === 'approved') continue // entered as approved, without its submissions
      const st = start(doc), s = st && st <= today ? st : null, due = doc.plannedPrepared
      out.push({ doc, list: 'todo', cycle: null, since: s, days: s ? days(s, today) : null, due, left: due ? (due >= today ? days(today, due) : -days(due, today)) : null })
    } else if (c.result === 'approved' && again?.has(doc.id)) {
      const since = again.get(doc.id)!, n = days(since, today)
      out.push({ doc, list: 'designer', cycle: c, since, days: n, due: null, left: lim.designer - n })
    } else if (c.result === 'pending' || (c.resultOn && BACK.includes(c.result))) {
      const list = c.result === 'pending' ? 'employer' as const : 'designer' as const, since = c.result === 'pending' ? c.submittedOn : c.resultOn!, n = days(since, today)
      out.push({ doc, list, cycle: c, since, days: n, due: null, left: lim[list] - n })
    }
  }
  return out.sort((a, b) => (a.left ?? 1e9) - (b.left ?? 1e9) || (b.days ?? 0) - (a.days ?? 0) || a.doc.docNo.localeCompare(b.doc.docNo))
}

/** the rows that wait for a role: the consultant's documents that are due within two weeks or came back, the employer's reviews, the manager's late ones */
export const forLens = (rows: WorkRow[], lens: 'contractor' | 'consultant' | 'employer' | 'manager') => rows.filter((r) => lens === 'consultant' ? r.list === 'employer' : lens === 'contractor' ? r.list === 'designer' || (r.list === 'todo' && r.left != null && r.left <= 10) : lens === 'manager' && r.left != null && r.left < 0)

// ── the time report
export interface Side {
  /** turns that ended inside the period */ closed: number; mean: number | null; median: number | null; max: number | null
  /** the part that kept the limit: ended within it, over those that ended and those still open past it */ inTime: number | null
  /** days past the limit, over the turns that ended in the period and those still open */ over: number
  /** all the days documents stood with this party inside the period (document-days), and the documents behind them */ total: number; docs: number
  /** the mean over the documents of all their days with this party */ perDoc: number | null
  open: number; openLate: number; openMean: number | null
}
export interface TimeDoc { doc: EngDocRow; rounds: number; employer: number; designer: number; now: Party | 'done' | null; nowDays: number | null; left: number | null; result: EngCycleResult }
export interface TimeReport {
  employer: Side; designer: Side
  byDiscipline: { name: string; employer: Side; designer: Side }[]
  byRound: { round: number; employer: Side; designer: Side }[]
  /** mean length of the turns that ended in each Jalali month */ byMonth: { key: string; label: string; employer: number | null; designer: number | null; nE: number; nD: number }[]
  docs: TimeDoc[]
  /** open past their limit, the longest first */ late: { turn: Turn; days: number; over: number }[]
  /** documents finally approved in the period: how many submissions, and days from the first submission to the approval */ approved: { n: number; submissions: number | null; days: number | null; first: number }
}
const avg = (x: number[]) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : null)
const mid = (x: number[]) => { if (!x.length) return null; const s = [...x].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند']

export function timeReport(docs: EngDocRow[], from: string | null, to: string, days: ReturnType<typeof dayCounter>, lim: Limits, disciplineOf: (d: EngDocRow) => string): TimeReport {
  const live = docs.filter((d) => d.status !== 'superseded'), a = from ?? '0000-00-00', turns = live.flatMap((d) => turnsOf(d, to))
  const inside = (t: Turn) => !!t.to && t.to >= a, len = (t: Turn) => days(t.from, t.to ?? to)
  /** the days of a turn that fall inside the period */
  const part = (t: Turn) => Math.max(0, days(t.from < a ? a : t.from, t.to ?? to)) * ((t.to ?? to) >= a ? 1 : 0)
  const side = (ts: Turn[], p: Party): Side => {
    const mine = ts.filter((t) => t.party === p), done = mine.filter(inside).map(len), open = mine.filter((t) => !t.to), age = open.map(len), lateNow = age.filter((n) => n > lim[p]).length
    const each = new Map<string, number>(); for (const t of mine) if ((t.to ?? to) >= a) each.set(t.doc.id, (each.get(t.doc.id) ?? 0) + part(t))
    const all = [...each.values()]
    return { closed: done.length, mean: avg(done), median: mid(done), max: done.length ? Math.max(...done) : null, inTime: done.length + lateNow ? done.filter((n) => n <= lim[p]).length / (done.length + lateNow) : null, over: [...done, ...age].reduce((x, n) => x + Math.max(0, n - lim[p]), 0), total: all.reduce((x, y) => x + y, 0), docs: all.length, perDoc: avg(all), open: open.length, openLate: lateNow, openMean: avg(age) }
  }
  const both = (ts: Turn[]) => ({ employer: side(ts, 'employer'), designer: side(ts, 'designer') })
  const group = <K,>(key: (t: Turn) => K) => { const m = new Map<K, Turn[]>(); for (const t of turns) { const k = key(t), g = m.get(k); if (g) g.push(t); else m.set(k, [t]) } return m }
  const months = new Map<string, { e: number[]; d: number[] }>()
  for (const t of turns.filter(inside)) { const p = jalaliParts(t.to!), k = `${p.jy}-${String(p.jm).padStart(2, '0')}`, m = months.get(k) ?? { e: [], d: [] }; m[t.party === 'employer' ? 'e' : 'd'].push(len(t)); months.set(k, m) }
  const rows: TimeDoc[] = live.flatMap((doc) => {
    const ts = turnsOf(doc, to), cs = cyclesOn(doc, to); if (!cs.length) return []
    const sum = (p: Party) => ts.filter((t) => t.party === p).reduce((x, t) => x + len(t), 0), open = ts.find((t) => !t.to), n = open ? len(open) : null
    return [{ doc, rounds: cs.length, employer: sum('employer'), designer: sum('designer'), now: open?.party ?? (cs[cs.length - 1].result === 'approved' ? 'done' as const : null), nowDays: n, left: open ? lim[open.party] - n! : null, result: cs[cs.length - 1].result }]
  }).sort((x, y) => y.employer + y.designer - x.employer - x.designer)
  const ok = live.flatMap((d) => { const cs = cyclesOn(d, to), i = cs.findIndex((c) => c.result === 'approved'); return i >= 0 && cs[i].resultOn! >= a ? [{ n: i + 1, days: days(cs[0].submittedOn, cs[i].resultOn!) }] : [] })
  return {
    ...both(turns),
    byDiscipline: [...group((t) => disciplineOf(t.doc))].map(([name, ts]) => ({ name, ...both(ts) })).filter((g) => g.employer.docs || g.designer.docs).sort((x, y) => x.name.localeCompare(y.name)),
    byRound: [...group((t) => Math.min(t.round, 4))].map(([round, ts]) => ({ round, ...both(ts) })).filter((g) => g.employer.docs || g.designer.docs).sort((x, y) => x.round - y.round),
    byMonth: [...months].sort((x, y) => (x[0] < y[0] ? -1 : 1)).map(([key, m]) => ({ key, label: `${MONTHS[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`, employer: avg(m.e), designer: avg(m.d), nE: m.e.length, nD: m.d.length })),
    docs: rows,
    late: turns.filter((t) => !t.to).map((turn) => ({ turn, days: len(turn), over: len(turn) - lim[turn.party] })).filter((x) => x.over > 0).sort((x, y) => y.over - x.over),
    approved: { n: ok.length, submissions: avg(ok.map((x) => x.n)), days: avg(ok.map((x) => x.days)), first: ok.filter((x) => x.n === 1).length },
  }
}
