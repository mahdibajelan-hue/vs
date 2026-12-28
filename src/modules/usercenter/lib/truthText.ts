/** the words of what a person can really do (um_access_truth); no database here, so it is tested on its own */
export type Real = 'none' | 'own' | 'view' | 'entry' | 'approve' | 'manage'
export const REALS: Real[] = ['none', 'own', 'view', 'entry', 'approve', 'manage']
export const REAL_FA: Record<Real, string> = { none: 'بسته', own: 'فقط خودش', view: 'مشاهده', entry: 'ثبت', approve: 'تأیید', manage: 'مدیریت' }
export interface TruthItem { project: string | null; name: string | null; real: Real; table: Real; ok: boolean }
export interface TruthModule { key: string; ok: boolean; real: Real; table: Real; items: TruthItem[] }
export interface Truth { admin: boolean; at: string; modules: TruthModule[] }

const fa = (n: number) => n.toLocaleString('fa-IR')
const place = (n: string[]) => (n.length <= 2 ? n.map((x) => `«${x}»`).join(' و ') : `${fa(n.length)} پروژه`)
const groups = (items: TruthItem[], of: (i: TruthItem) => string) => {
  const m = new Map<string, string[]>()
  for (const i of items) { const k = of(i); m.set(k, [...(m.get(k) ?? []), i.name ?? 'پروژهٔ بی‌نام']) }
  return [...m.entries()]
}
/** «ثبت در «الف»؛ مشاهده در ۳ پروژه»; the strongest first */
export function realText(t: TruthModule | undefined): string {
  if (!t || t.real === 'none') return 'بسته'
  if (t.items.every((i) => i.project === null)) return REAL_FA[t.real]
  const open = t.items.filter((i) => i.real !== 'none').sort((a, b) => REALS.indexOf(b.real) - REALS.indexOf(a.real))
  return groups(open, (i) => REAL_FA[i.real]).map(([l, n]) => `${l} در ${place(n)}`).join('؛ ')
}
/** where the table of positions says one thing and the module does another */
export function gapText(t: TruthModule | undefined): string[] {
  if (!t || t.ok) return []
  return groups(t.items.filter((i) => !i.ok), (i) => `${i.table}>${i.real}`).map(([k, n]) => {
    const [table, real] = k.split('>') as [Real, Real]
    const more = REALS.indexOf(real) > REALS.indexOf(table)
    const at = t.items.some((i) => i.project) ? ` در ${place(n)}` : ''
    return `${more ? 'بیش از جدول' : 'کمتر از جدول'}: جدول «${REAL_FA[table]}» می‌دهد، در عمل «${REAL_FA[real]}» است${at}.`
  })
}
export type Gap = 'more' | 'less' | null
export const gapOf = (t: { real: Real; table: Real; ok: boolean } | undefined): Gap => (!t || t.ok ? null : REALS.indexOf(t.real) > REALS.indexOf(t.table) ? 'more' : 'less')
/** the module in one project (or in all): what the cell of the map shows */
export function cellOf(t: TruthModule | undefined, project: string): { real: Real; table: Real; ok: boolean; gap: Gap } {
  if (!t) return { real: 'none', table: 'none', ok: true, gap: null }
  const items = project ? t.items.filter((i) => i.project === project || i.project === null) : t.items
  const top = (k: 'real' | 'table') => items.reduce<Real>((m, i) => (REALS.indexOf(i[k]) > REALS.indexOf(m) ? i[k] : m), 'none')
  const bad = items.filter((i) => !i.ok)
  return { real: top('real'), table: top('table'), ok: !bad.length, gap: bad.some((i) => gapOf(i) === 'more') ? 'more' : bad.length ? 'less' : null }
}
