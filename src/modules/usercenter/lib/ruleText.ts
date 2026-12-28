/** the abilities as letters (um_module_rule_impact): v see · e enter · w edit other people's · r review · a approve · g manage */
const FA: Record<string, string> = { v: 'دیدن', e: 'ثبت', w: 'ویرایش مسئلهٔ دیگران', r: 'بررسی', a: 'تأیید', g: 'مدیریت' }
const words = (s: string[]) => s.map((x) => FA[x]).join('، ')
export interface Change { lose: string; gain: string }
/** what changes in one project; losing sight of it says only that, and gaining the management says only that */
export function change(before: string, after: string): Change {
  const gone = [...before].filter((x) => !after.includes(x)), come = [...after].filter((x) => !before.includes(x))
  return {
    lose: gone.includes('v') ? 'همهٔ دسترسی' : words(gone),
    gain: come.includes('g') ? 'مدیریت کامل' : come.includes('v') && come.length === 1 ? 'دیدن' : words(come.filter((x) => x !== 'v')),
  }
}
/** the same change in many projects is one line */
export function lines<T extends { module?: string; project: string; before: string; after: string }>(items: T[]): { module?: string; lose: string; gain: string; projects: string[]; rows: T[] }[] {
  const m = new Map<string, { module?: string; lose: string; gain: string; projects: string[]; rows: T[] }>()
  for (const i of items) {
    const c = change(i.before, i.after), k = `${i.module ?? ''}|${c.lose}|${c.gain}`
    const e = m.get(k) ?? { module: i.module, ...c, projects: [], rows: [] }
    e.projects.push(i.project); e.rows.push(i); m.set(k, e)
  }
  return [...m.values()]
}
