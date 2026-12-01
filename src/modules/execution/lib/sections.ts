import { registerKey } from './registers'

/**
 * Sections (سکشن) of a pipeline: the line is laid into the trench section by section — about 1000 m, under 100 joints.
 * Each section is fitted-up, welded, radiographed and coated on its own; once every operation is accepted it is
 * lowered. Its two ends stay open for the radiography crawler and are joined later (tie-in), so a fit-up never joins
 * two sections.
 *
 * Sections are a fixed grid on the chainage (from `startKm`, every `lengthM`): a pipe belongs to the section its start
 * lies in. The number never changes whatever order the pipes are strung or fitted in.
 */
export interface SectionPlan {
  startKm: number; lengthM: number; maxJoints: number
  /** section ends moved on site (a section made longer or shorter by a few pipes): section number → its end km */
  bounds?: Record<string, number>
}
export const DEFAULT_SECTION_PLAN: SectionPlan = { startKm: 0, lengthM: 1000, maxJoints: 100 }

/**
 * Where section `sec` ends: the end set on site, or — counted on from the last end set before it — the plan's length
 * after it (from the start of the line when none is set): a section ended after its last pipe moves the ones after it.
 */
export const sectionEnd = (sec: number, plan: SectionPlan): number => {
  if (sec <= 0) return plan.startKm
  const b = plan.bounds?.[String(sec)]
  if (b != null && Number.isFinite(b)) return b
  let at = 0
  for (const k of Object.keys(plan.bounds ?? {})) { const n = Number(k); if (n < sec && n > at && Number.isFinite(plan.bounds![k])) at = n }
  return at ? plan.bounds![String(at)] + ((sec - at) * plan.lengthM) / 1000 : plan.startKm + (sec * plan.lengthM) / 1000
}
/** the plan with the end of `sec` set, keeping the end of the section after it where it is when that one is under way */
export function withEnd(plan: SectionPlan, sec: number, km: number | null, nextUnderWay: boolean): SectionPlan {
  const b = { ...(plan.bounds ?? {}) }
  if (nextUnderWay && b[String(sec + 1)] == null) b[String(sec + 1)] = Math.round(sectionEnd(sec + 1, plan) * 1e6) / 1e6
  if (km == null) delete b[String(sec)]; else b[String(sec)] = Math.round(km * 1e6) / 1e6
  return { ...plan, bounds: b }
}
export const sectionOf = (km: number, plan: SectionPlan): number => {
  let s = Math.max(1, Math.floor(((km - plan.startKm) * 1000 + 1e-6) / plan.lengthM) + 1)
  // a moved end can take a pipe into the section before or after its grid section
  for (let i = 0; i < 50 && s > 1 && km < sectionEnd(s - 1, plan) - 1e-9; i++) s--
  for (let i = 0; i < 50 && km >= sectionEnd(s, plan) - 1e-9; i++) s++
  return s
}
export const sectionRange = (sec: number, plan: SectionPlan) => ({ fromKm: sectionEnd(sec - 1, plan), toKm: sectionEnd(sec, plan) })

/**
 * Move the end of section `sec` by `n` pipes: n > 0 takes the first n pipes of the next section into it (the section is
 * made longer — the tie-in moves on), n < 0 gives its last |n| pipes to the next section (made shorter). The new end
 * lies at the start of the first pipe that stays in (or goes to) the next section. Returns the plan with the moved end,
 * the pipes that change section and the joints already recorded among them (their minutes keep the section written).
 */
export function moveSectionEnd(plan: SectionPlan, views: SectionView[], sec: number, n: number): { plan: SectionPlan; moved: StrungPipe[]; recorded: JointRec[] } | { error: string } {
  const cur = views.find((v) => v.sec === sec), next = views.find((v) => v.sec === sec + 1)
  if (!n) return { error: 'تعدادی انتخاب نشده است' }
  if (n > 0) {
    if (!next || next.pipes.length === 0) return { error: 'سکشن بعد لولهٔ ریسه‌شده‌ای ندارد' }
    if (n >= next.pipes.length) return { error: `سکشن بعد فقط ${next.pipes.length} لوله دارد؛ دست‌کم یک لوله باید در آن بماند` }
    const moved = next.pipes.slice(0, n), end = next.pipes[n].km
    return { plan: withEnd(plan, sec, end, true), moved, recorded: next.slots.filter((s) => s.joint && moved.some((p) => p.key === s.before.key || p.key === s.after.key)).map((s) => s.joint!) }
  }
  const k = -n
  if (!cur || cur.pipes.length <= k) return { error: `این سکشن ${cur?.pipes.length ?? 0} لوله دارد؛ دست‌کم یک لوله باید در آن بماند` }
  const moved = cur.pipes.slice(cur.pipes.length - k), end = moved[0].km
  if (end <= sectionEnd(sec - 1, plan)) return { error: 'انتهای سکشن نمی‌تواند پیش از شروع آن باشد' }
  return { plan: withEnd(plan, sec, end, true), moved, recorded: cur.slots.filter((s) => s.joint && moved.some((p) => p.key === s.before.key || p.key === s.after.key)).map((s) => s.joint!) }
}

export interface StrungPipe { key: string; raw: string; km: number; lengthM: number; thkIn: number | null; odIn: number | null }
/** a fit-up already recorded (another report, or a row of the one being written: `mine`) */
export interface JointRec {
  before: string; after: string; sec: string; no: string; mine?: boolean
  welded?: boolean; rtOk?: boolean; rtRep?: boolean; repaired?: boolean; coated?: boolean
  /** a radiography request stands for the joint as it is now (after its weld, or after its last repair) */ requested?: boolean; reqNo?: string
  /** the film's finding when a repair is needed (carried to the repair row) */ rtDefect?: string; rtRepKind?: string; rtReport?: string; rtReqNo?: string
  /** the welders' stamps of the welding row */ stamps?: Record<string, string>
  /** the last repair: its welder's stamp and the repaired segment (cm), for the repair radiography request */ repStamp?: string; repLoc?: string
  /** the minutes of this joint's steps not approved yet */ unsigned?: string[]
}

export type SlotKind = 'free' | 'done' | 'mine' | 'boundary' | 'gap' | 'blocked'
/** the place between two strung pipes, in chainage order: where a joint is (or can be) made */
export interface Slot { before: StrungPipe; after: StrungPipe; km: number; sec: number; kind: SlotKind; joint?: JointRec; suggested?: boolean; why?: string }
export interface SectionView {
  sec: number; fromKm: number; toKm: number; pipes: StrungPipe[]; slots: Slot[]
  stats: { slots: number; fitted: number; welded: number; rtOk: number; repairs: number; coated: number; ready: boolean; unsigned: string[]; cleared: boolean }
}

/** the strung line cut into sections: pipes in chainage order and, between neighbours, the joint slots */
export function lineSections(pipes: StrungPipe[], joints: JointRec[], plan: SectionPlan): SectionView[] {
  const sorted = [...pipes].sort((a, b) => a.km - b.km)
  const byPair = new Map<string, JointRec>(), usedAsBefore = new Set<string>(), usedAsAfter = new Set<string>()
  for (const j of joints) { byPair.set(`${j.before}|${j.after}`, j); usedAsBefore.add(j.before); usedAsAfter.add(j.after) }
  const out = new Map<number, SectionView>()
  const view = (sec: number) => { let v = out.get(sec); if (!v) { const r = sectionRange(sec, plan); v = { sec, ...r, pipes: [], slots: [], stats: { slots: 0, fitted: 0, welded: 0, rtOk: 0, repairs: 0, coated: 0, ready: false, unsigned: [], cleared: false } }; out.set(sec, v) } return v }
  sorted.forEach((p, i) => {
    const sec = sectionOf(p.km, plan)
    view(sec).pipes.push(p)
    const next = sorted[i + 1]
    if (!next) return
    const nsec = sectionOf(next.km, plan)
    const gapM = (next.km - p.km) * 1000 - p.lengthM
    const joint = byPair.get(`${p.key}|${next.key}`)
    let kind: SlotKind, why: string | undefined
    if (joint) kind = joint.mine ? 'mine' : 'done'
    else if (nsec !== sec) { kind = 'boundary'; why = 'انتهای سکشن — برای ورود کرالر باز می‌ماند (تای‌این بعدی)' }
    else if (Math.abs(gapM) > 3) { kind = 'gap'; why = gapM > 0 ? `فاصلهٔ ${Math.round(gapM)} متری — لولهٔ میانی ریسه نشده` : 'هم‌پوشانی کیلومتر ریسه — کیلومتر لوله‌ها را بررسی کنید' }
    else if (usedAsBefore.has(p.key) || usedAsAfter.has(next.key)) { kind = 'blocked'; why = 'یکی از سرهای این دو لوله در سرجوش دیگری به کار رفته' }
    else kind = 'free'
    view(sec).slots.push({ before: p, after: next, km: next.km, sec, kind, joint, why })
  })
  for (const v of out.values()) {
    const inner = v.slots.filter((s) => s.kind !== 'boundary' && s.kind !== 'gap')
    const js = v.slots.filter((s) => s.joint).map((s) => s.joint!)
    v.stats = { slots: inner.length, fitted: js.length, welded: js.filter((j) => j.welded).length, rtOk: js.filter((j) => j.rtOk).length, repairs: js.filter((j) => j.rtRep).length,
      coated: js.filter((j) => j.coated).length, ready: false, unsigned: [...new Set(js.flatMap((j) => j.unsigned ?? []))].sort(), cleared: false }
    // the work is done: every joint inside the section made, welded, passed by radiography (after any repair) and coated
    v.stats.ready = v.stats.slots > 0 && v.stats.fitted === v.stats.slots && js.every((j) => j.welded && j.rtOk && j.coated)
    // cleared for lowering: the work is done AND every minute behind it is approved
    v.stats.cleared = v.stats.ready && v.stats.unsigned.length === 0
    // the guide: free slots next to a joint already made (the fit-up front), else the first free slot of the section
    const free = v.slots.filter((s) => s.kind === 'free')
    for (let i = 0; i < v.slots.length; i++) {
      const s = v.slots[i]; if (s.kind !== 'free') continue
      const near = [v.slots[i - 1], v.slots[i + 1]].some((n) => n && (n.kind === 'done' || n.kind === 'mine'))
      if (near) s.suggested = true
    }
    if (free.length && !free.some((s) => s.suggested)) free[0].suggested = true
  }
  return [...out.values()].sort((a, b) => a.sec - b.sec)
}

/**
 * Every section from section 1 to the last one with work on it (or `upTo`), the empty ones included, so the whole line
 * from the start km can be reached — not only the stretch strung so far.
 */
export function allSections(views: SectionView[], plan: SectionPlan, upTo = 0): SectionView[] {
  const by = new Map(views.map((v) => [v.sec, v]))
  const max = Math.min(5000, Math.max(upTo, ...views.map((v) => v.sec), 0))
  const out: SectionView[] = []
  for (let sec = 1; sec <= max; sec++) out.push(by.get(sec) ?? { sec, ...sectionRange(sec, plan), pipes: [], slots: [], stats: { slots: 0, fitted: 0, welded: 0, rtOk: 0, repairs: 0, coated: 0, ready: false, unsigned: [], cleared: false } })
  return out
}

/**
 * The next joint numbers of a section, in the project's own style: «W45» after «W44», «12» after «11». A section without
 * joints yet starts at 1, written like the project's other joints; a project without joints numbers them W1, W2 … (W = weld).
 */
export function nextJointNos(sec: string, count: number, joints: { sec: string; no: string }[]): string[] {
  const pat = /^(.*?)(\d+)$/
  const inSec = joints.filter((j) => registerKey(j.sec) === registerKey(sec)).map((j) => pat.exec(j.no.trim())).filter((m): m is RegExpExecArray => !!m)
  const sample = inSec[inSec.length - 1] ?? joints.map((j) => pat.exec(j.no.trim())).find((m): m is RegExpExecArray => !!m)
  const prefix = sample ? sample[1] : 'W', width = sample ? sample[2].length : 0
  let n = inSec.reduce((mx, m) => Math.max(mx, Number(m[2])), 0)
  const taken = new Set(joints.filter((j) => registerKey(j.sec) === registerKey(sec)).map((j) => registerKey(j.no)))
  const out: string[] = []
  while (out.length < count) { n++; const no = `${prefix}${String(n).padStart(width, '0')}`; if (!taken.has(registerKey(no))) out.push(no) }
  return out
}

/**
 * ASME B31.8, Mandatory Appendix I (End Preparations for Buttwelding), I-1.2 «Unequal Internal Diameters»: the wall
 * thicknesses of the two ends welded together may differ by at most 3/32 in (2.38 mm). A bigger step is flagged at fit-up;
 * the work may go on when the user accepts the responsibility, with the bevel made to Fig. I-5 «Acceptable Design for
 * Unequal Wall Thickness».
 */
export const WALL_STEP_MAX_IN = 3 / 32
export function wallStep(a: { thkIn: number | null }, b: { thkIn: number | null }): { diffIn: number; diffMm: number; over: boolean } | null {
  if (a.thkIn == null || b.thkIn == null) return null
  const diffIn = Math.round(Math.abs(a.thkIn - b.thkIn) * 10000) / 10000
  // wall thicknesses are written to three decimals, where 3/32 in is 0.094 in: over only when the step shows above that
  return { diffIn, diffMm: Math.round(diffIn * 25.4 * 100) / 100, over: Math.round(diffIn * 1000) > Math.round(WALL_STEP_MAX_IN * 1000) }
}
export const wallStepNote = (a: { thkIn: number | null }, b: { thkIn: number | null }) => {
  const w = wallStep(a, b)
  return w?.over ? `اختلاف ضخامت ${a.thkIn}″/${b.thkIn}″ = ${w.diffIn}″ (${w.diffMm} mm) بیش از 3/32″ (ASME B31.8 App. I-1.2) — ادامه با قبول مسئولیت؛ لبه‌سازی طبق Fig. I-5` : ''
}

/** the fit-up rows a pick adds: section, joint number, the two pipes and the facts of the pipe after the joint (and the
 *  wall-thickness warning, kept with the row, when the two ends differ by more than 3/32 in) */
export function fitupRows(slots: Slot[], joints: { sec: string; no: string }[]): Record<string, unknown>[] {
  const bySec = new Map<number, Slot[]>()
  for (const s of slots) bySec.set(s.sec, [...(bySec.get(s.sec) ?? []), s])
  const out: { km: number; row: Record<string, unknown> }[] = []
  for (const [sec, ss] of bySec) {
    const nos = nextJointNos(String(sec), ss.length, joints)
    ss.sort((a, b) => a.km - b.km).forEach((s, i) => out.push({ km: s.km, row: { sec: String(sec), jointNo: nos[i], pipeNo2: s.before.raw, pipeNo: s.after.raw,
      ...(s.after.lengthM ? { lengthM: s.after.lengthM } : {}), ...(s.after.thkIn != null ? { thkIn: s.after.thkIn } : {}), ...(s.after.odIn != null ? { sizeIn: s.after.odIn } : {}),
      // kept with the row as a warning (its history), not printed: the REMARK column stays the site's own
      ...(wallStepNote(s.before, s.after) ? { wallNote: wallStepNote(s.before, s.after) } : {}) } }))
  }
  return out.sort((a, b) => a.km - b.km).map((x) => x.row)
}

/** a joint number typed on a later form (welding, radiography, coating, lowering): its section, when the fit-up records name one */
export function sectionOfJoint(no: unknown, joints: { sec: string; no: string }[]): string | null {
  const k = registerKey(no); if (!k) return null
  const secs = [...new Set(joints.filter((j) => registerKey(j.no) === k && j.sec).map((j) => j.sec))]
  return secs.length === 1 ? secs[0] : null
}

/* ── changing the sections without touching what is recorded ───────────────────────────── */
/**
 * Something recorded with a section number written on it: a joint (its two pipes), a ground range (from–to km) or a
 * tie-in (the start of the section after it). It must stay in the section written on it whatever the section plan.
 */
export interface Labelled { kind: 'joint' | 'range' | 'tie'; no: string; label: string; fromKm: number; toKm: number; where?: string }
const inside = (x: Labelled, plan: SectionPlan) => {
  const a = sectionOf(x.fromKm + (x.kind === 'range' ? 1e-6 : 0), plan), b = sectionOf(x.toKm - (x.kind === 'range' ? 1e-6 : 0), plan)
  return a === b && String(a) === x.label
}
/**
 * What a new section plan would break: the records that are in the section written on them under the plan in use, and
 * would not be under the new one (moved to another section, or cut by a section end). Records whose number already
 * does not match the plan (an older grid) are left alone.
 */
export function planImpact(items: Labelled[], from: SectionPlan, to: SectionPlan): Labelled[] {
  return items.filter((x) => Number.isFinite(x.fromKm) && Number.isFinite(x.toKm) && inside(x, from) && !inside(x, to))
}
/**
 * Where the end of section `sec` may stand without moving anything recorded: after the last record of the section
 * and up to the first record of the next one (and inside the two sections).
 */
export function endRoom(items: Labelled[], plan: SectionPlan, sec: number): { lo: number; hi: number } {
  let lo = sectionEnd(sec - 1, plan), hi = sectionEnd(sec + 1, plan)
  for (const x of items) {
    if (!inside(x, plan)) continue
    if (x.label === String(sec)) lo = Math.max(lo, x.toKm)
    else if (x.label === String(sec + 1)) hi = Math.min(hi, x.fromKm)
  }
  return { lo, hi }
}
/** the end of a section that holds its first `n` pipes: the start of the pipe after them (or the end of the last) */
export function endAfterPipes(pipes: StrungPipe[], startKm: number, n: number): number | null {
  const from = [...pipes].filter((p) => p.km >= startKm - 1e-9).sort((a, b) => a.km - b.km)
  if (n < 1 || !from.length) return null
  if (n < from.length) return from[n].km
  const last = from[from.length - 1]
  return last.km + last.lengthM / 1000
}
/** a typed end moved onto the nearest pipe edge (a pipe is never cut by a section end), within 15 m */
export function snapToPipe(pipes: StrungPipe[], km: number): number {
  let best = km, d = 0.015
  for (const p of pipes) for (const e of [p.km, p.km + p.lengthM / 1000]) if (Math.abs(e - km) < d) { d = Math.abs(e - km); best = e }
  return Math.round(best * 1e6) / 1e6
}
