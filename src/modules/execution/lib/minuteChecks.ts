import type { DetectedGap, Report, ReportLine } from '../types'
import { jalaliText } from './periods'

/**
 * The site minutes checked against each other, so that what adds up on the daily sheet and in the progress is right:
 * the same pipe delivered or strung twice; a pipe strung that never arrived; the same joint welded, radiographed
 * (first shot) or coated twice; a joint welded with no fit-up, or radiographed / coated with no weld; the same stretch
 * of trench padded, shielded, lowered or backfilled twice. Each finding names the minutes it is in. Only minutes sent or
 * approved count (a draft is still being written), and a rejected row is out.
 */
const counted = (r: Report) => r.status !== 'draft' && r.status !== 'incomplete' && r.status !== 'rejected' && !r.completionOf && !r.id.startsWith('form:')
const key = (v: unknown) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '')
const joint = (d: Record<string, unknown>, k = 'weldNo') => { const w = key(d[k]); return w ? `${key(d.sec)}|${w}` : '' }
const km = (v: unknown) => { const x = Number(v); return v === '' || v == null || !Number.isFinite(x) ? null : x }
const fp = (...p: string[]) => ['chain', ...p].join('|')
const FA: Record<string, string> = { pipe_entry: 'ورود لوله', string: 'ریسه', fitup: 'فیت‌آپ', welding: 'جوشکاری', tie_in: 'کانکشن و تای‌این', rt_report: 'رادیوگرافی', fj_coating: 'عایق سرجوش',
  sand: 'خاک سرندی', rock_shield: 'راکشیلد', geotextile: 'ژئوتکستایل', geogrid: 'ژئوگرید', 'backfill:backfill': 'بکفیل', 'backfill:bund': 'گرده‌ماهی', 'lowering:main': 'لوله‌گذاری' }

export function minuteChecks(reports: Report[], lines: ReportLine[]): DetectedGap[] {
  const rep = new Map(reports.filter(counted).map((r) => [r.id, r]))
  type Row = { d: Record<string, unknown>; r: Report }
  const by = new Map<string, Row[]>()
  for (const l of lines) { const r = rep.get(l.reportId); if (!r || l.status === 'rejected') continue; const xs = by.get(r.formKey) ?? []; xs.push({ d: l.detail ?? {}, r }); by.set(r.formKey, xs) }
  const rows = (f: string) => by.get(f) ?? []
  const out: DetectedGap[] = []
  const gap = (id: string, form: string, r: Report, subject: string, missing: string[]) =>
    out.push({ fingerprint: fp(form, id), kind: 'inconsistent', formKey: form, periodKey: r.reportDate, front: r.front ?? '', subject, existing: { reportNo: r.reportNo }, missing, dueDate: null, reportId: r.id })
  const nos = (xs: Row[]) => [...new Set(xs.map((x) => `${x.r.reportNo} (${jalaliText(x.r.reportDate)})`))].join('، ')

  // the same item twice in one kind of minute
  const twice = (form: string, k: (d: Record<string, unknown>) => string, what: string, only?: (d: Record<string, unknown>) => boolean) => {
    const m = new Map<string, Row[]>()
    for (const x of rows(form)) { if (only && !only(x.d)) continue; const v = k(x.d); if (!v) continue; m.set(v, [...(m.get(v) ?? []), x]) }
    for (const [v, xs] of m) if (xs.length > 1) gap(`dup|${v}`, form, xs[xs.length - 1].r, `${FA[form]}: ${what} ${v.replace(/^\|/, '').replace('|', ' / ')} ${xs.length.toLocaleString('fa-IR')} بار ثبت شده`, [`در ${nos(xs)} — یکی اضافه است و کارکرد را دوبار می‌شمارد`])
  }
  twice('pipe_entry', (d) => key(d.pipeNo), 'لولهٔ')
  twice('string', (d) => key(d.pipeNo), 'لولهٔ')
  twice('fitup', (d) => joint(d, d.jointNo ? 'jointNo' : 'weldNo'), 'سرجوش')
  twice('welding', (d) => joint(d), 'سرجوش')
  twice('fj_coating', (d) => joint(d), 'سرجوش')
  // a repair's film (round 1, 2 …) is a new shot of the same joint, not a second first shot
  twice('rt_report', (d) => joint(d), 'سرجوش (شات اول)', (d) => !(Number(d.round) > 0))

  // a step done on something the step before never had
  const missingBefore = (form: string, k: (d: Record<string, unknown>) => string, before: string[], what: string, need: string) => {
    if (!before.some((f) => rows(f).length)) return // the earlier step is not kept in the minutes on this project
    const have = new Set(before.flatMap((f) => rows(f).map((x) => (f === 'fitup' ? joint(x.d, x.d.jointNo ? 'jointNo' : 'weldNo') : f === 'tie_in' ? key(x.d.weldNo) : k(x.d)))))
    const tie = new Set(rows('tie_in').map((x) => key(x.d.weldNo)))
    const miss = new Map<string, Row[]>()
    for (const x of rows(form)) { const v = k(x.d); if (!v || have.has(v) || tie.has(v.split('|')[1] ?? '')) continue; miss.set(v, [...(miss.get(v) ?? []), x]) }
    if (!miss.size) return
    const xs = [...miss.values()].flat(), list = [...miss.keys()].map((v) => v.replace(/^\|/, '').replace('|', '/'))
    gap(`miss|${form}|${list.join(',')}`, form, xs[xs.length - 1].r, `${FA[form]}: ${list.length.toLocaleString('fa-IR')} ${what} بدون ${need}`, [`${list.slice(0, 12).join('، ')}${list.length > 12 ? ' …' : ''} — در ${nos(xs)}`])
  }
  missingBefore('string', (d) => key(d.pipeNo), ['pipe_entry'], 'لولهٔ ریسه‌شده', 'صورتجلسهٔ ورود لوله')
  missingBefore('welding', (d) => joint(d), ['fitup'], 'سرجوش جوشکاری‌شده', 'فیت‌آپ')
  missingBefore('rt_report', (d) => joint(d), ['welding'], 'سرجوش رادیوگرافی‌شده', 'جوشکاری')
  missingBefore('fj_coating', (d) => joint(d), ['welding'], 'سرجوش عایق‌شده', 'جوشکاری')

  // the same stretch of the trench recorded twice for one layer
  const ranges = new Map<string, { a: number; b: number; r: Report }[]>()
  for (const f of ['sand', 'rock_shield', 'geotextile', 'geogrid', 'backfill', 'lowering']) for (const x of rows(f)) {
    if (f === 'lowering' && x.d.kind === 'crossing') continue
    const a = km(x.d.kmFrom), b = km(x.d.kmTo); if (a == null || b == null || a === b) continue
    const layer = f === 'backfill' ? `backfill:${x.d.kind === 'bund' ? 'bund' : 'backfill'}` : f === 'lowering' ? 'lowering:main' : f
    ranges.set(layer, [...(ranges.get(layer) ?? []), { a: Math.min(a, b), b: Math.max(a, b), r: x.r }])
  }
  for (const [layer, xs] of ranges) {
    xs.sort((p, q) => p.a - q.a)
    for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length && xs[j].a < xs[i].b; j++) {
      const lo = Math.max(xs[i].a, xs[j].a), hi = Math.min(xs[i].b, xs[j].b), m = (hi - lo) * 1000
      if (m < 0.5) continue
      gap(`over|${layer}|${xs[i].r.id}|${xs[j].r.id}|${lo.toFixed(3)}`, layer.split(':')[0], xs[j].r, `${FA[layer]}: ${Math.round(m).toLocaleString('fa-IR')} متر دوبار ثبت شده (کیلومتر ${lo.toFixed(3)} تا ${hi.toFixed(3)})`,
        [`در ${xs[i].r.reportNo} و ${xs[j].r.reportNo} — متراژ این بازه دوبار شمرده می‌شود`])
    }
  }
  return out
}
