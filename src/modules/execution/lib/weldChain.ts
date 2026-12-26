/**
 * The radiography chain of a weld — film, repair, film again — read from both places it is recorded: the film interpretation
 * signed in quality control, and the site's daily minutes («گزارش رادیوگرافی» and «تعمیر جوش»). Every page counts from this
 * chain, so a repair rate means the same thing everywhere:
 *
 *   repair rate = welds whose FIRST radiography was not accepted ÷ welds with a first radiography
 *
 * A round interpreted on its film speaks for itself; the minute of the same round is then only its paper. Rounds the site
 * reported without a film in the system count from the minute.
 */
export type RtVerdict = 'accept' | 'repair' | 'cut_out'
export interface RtRow { date: string; reportId: string; reportNo: string; approved: boolean; detail: Record<string, unknown> }
export interface FilmRound { round: number; verdict: RtVerdict; at: string; signed: boolean }
export interface FilmRepair { round: number; at: string; by: string }
export interface ChainRt { kind: 'rt'; round: number; verdict: RtVerdict; at: string; source: 'film' | 'minute'; signed: boolean; reportNo: string; codes: string[]; text: string }
export interface ChainRepair { kind: 'repair'; round: number; at: string; source: 'film' | 'minute'; by: string; reportNo: string }
export interface Chain { rounds: ChainRt[]; repairs: ChainRepair[] }

const s = (v: unknown) => String(v ?? '').trim()
/** longer codes first, so «IPD» is not read as «IP» */
const TOKENS: [RegExp, string][] = [
  [/\bIPD\b/, 'IPD'], [/\bICP\b/, 'ICP'], [/\b(IP|LP|LOP)\b/, 'IP'], [/\b(IFD|LFD)\b/, 'IFD'], [/\b(IF|LF|LOF)\b/, 'IF'], [/\bIC\b/, 'IC'], [/\bBT\b/, 'BT'], [/\b(ESI|SL|SI|SLAG)\b/, 'ESI'], [/\bISI\b/, 'ISI'],
  [/\bCP\b/, 'CP'], [/\bHB\b/, 'HB'], [/\b(EU|UC)\b/, 'EU'], [/\bIU\b/, 'IU'], [/\b(HL|HI-?LO)\b/, 'HL'], [/\b(P|POR|POROSITY)\b/, 'P'], [/\b(C|CR|CRACK)\b/, 'C'],
]
export function codesOf(text: string): string[] { const t = text.toUpperCase(); return TOKENS.filter(([r]) => r.test(t)).map(([, c]) => c) }
const RANK: Record<RtVerdict, number> = { accept: 0, repair: 1, cut_out: 2 }
const verdictOf = (d: Record<string, unknown>): RtVerdict | null => { const r = s(d.result); return r === 'acc' ? 'accept' : r === 'rep' ? (s(d.repairKind) === 'CO' ? 'cut_out' : 'repair') : null }

/** the minutes put into rounds: rows of one report (several films of one girth) are one radiography, its worst film decides */
export function minuteRounds(rows: RtRow[]): ChainRt[] {
  const out: ChainRt[] = []; let last = '', lastReq = '', lastDay = ''
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.reportNo.localeCompare(b.reportNo))) {
    const v = verdictOf(r.detail); if (!v) continue
    const prev = out[out.length - 1], req = s(r.detail.rtReqNo), given = s(r.detail.round), day = r.date.slice(0, 10)
    const same = !!prev && (r.reportId === last || (day === lastDay && req === lastReq))
    const round = given !== '' && Number.isInteger(Number(given)) ? Number(given) : s(r.detail.source) === 'qc' ? 0 : !prev ? 0 : same || prev.verdict === 'accept' ? prev.round : prev.round + 1
    const text = s(r.detail.defect), codes = codesOf(text), at = out.find((x) => x.round === round)
    if (!at) out.push({ kind: 'rt', round, verdict: v, at: r.date, source: 'minute', signed: r.approved, reportNo: r.reportNo, codes, text })
    else {
      // another film of the same radiography adds to it; a later reading of the same round replaces it
      const worse = same ? RANK[v] > RANK[at.verdict] : true
      if (worse) { at.verdict = v; at.at = r.date; at.reportNo = r.reportNo; at.signed = r.approved }
      at.codes = same ? [...new Set([...at.codes, ...codes])] : codes; if (text) at.text = same && at.text ? `${at.text} · ${text}` : text
    }
    last = r.reportId; lastReq = req; lastDay = day
  }
  return out.sort((a, b) => a.round - b.round)
}

export function buildChain(a: { rt: RtRow[]; repairs: RtRow[]; filmRounds?: FilmRound[]; filmRepairs?: FilmRepair[] }): Chain {
  const minutes = minuteRounds(a.rt), films = new Map((a.filmRounds ?? []).map((f) => [f.round, f]))
  const rounds: ChainRt[] = [...films.values()].map((f) => { const m = minutes.find((x) => x.round === f.round); return { kind: 'rt' as const, round: f.round, verdict: f.verdict, at: f.at, source: 'film' as const, signed: f.signed, reportNo: m?.reportNo ?? '', codes: [], text: '' } })
  for (const m of minutes) if (!films.has(m.round)) rounds.push(m)
  rounds.sort((x, y) => x.round - y.round)
  const repairs = new Map<number, ChainRepair>()
  for (const r of a.filmRepairs ?? []) repairs.set(r.round, { kind: 'repair', round: r.round, at: r.at, source: 'film', by: r.by, reportNo: '' })
  for (const r of [...a.repairs].sort((x, y) => x.date.localeCompare(y.date))) {
    if (s(r.detail.repairDone) !== 'done') continue
    // the repair follows the last rejected radiography known by its day; with none recorded it is still the first repair
    const before = rounds.filter((x) => x.verdict !== 'accept' && x.at.slice(0, 10) <= r.date.slice(0, 10)), round = before.length ? before[before.length - 1].round : 0
    if (!repairs.has(round)) repairs.set(round, { kind: 'repair', round, at: r.date, source: 'minute', by: s(r.detail.stamp), reportNo: r.reportNo })
  }
  return { rounds, repairs: [...repairs.values()].sort((x, y) => x.round - y.round) }
}

/** did the first radiography ask for a repair? null: no radiography yet (a repair without its film still tells it failed) */
export const firstFailed = (c: Chain): boolean | null => { const f = c.rounds.find((r) => r.round === 0); return f ? f.verdict !== 'accept' : c.repairs.length ? true : c.rounds.length ? c.rounds[0].verdict !== 'accept' : null }
export type ChainState = 'none' | 'accepted' | 'repair_due' | 'reshoot' | 'cut_out'
export function chainState(c: Chain): ChainState {
  const l = c.rounds[c.rounds.length - 1]
  if (!l) return c.repairs.length ? 'reshoot' : 'none'
  if (l.verdict === 'accept') return 'accepted'
  if (l.verdict === 'cut_out') return 'cut_out'
  return c.repairs.some((r) => r.round === l.round) ? 'reshoot' : 'repair_due'
}
