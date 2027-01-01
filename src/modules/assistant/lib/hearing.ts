/** What a recogniser writes is put in order before it is read as a question: spoken sizes become digits and a badly heard project name is offered, never guessed. Pure. */
import { normalise } from '../../reporting/lib/assistantCore'
import type { Named } from './plan'

const N: Record<string, number> = { یک: 1, دو: 2, سه: 3, چهار: 4, پنج: 5, شش: 6, شیش: 6, هفت: 7, هشت: 8, نه: 9, ده: 10, یازده: 11, دوازده: 12, سیزده: 13, چهارده: 14, پانزده: 15, پونزده: 15, شانزده: 16, شونزده: 16, هفده: 17, هجده: 18, هیجده: 18, نوزده: 19, بیست: 20, سی: 30, چهل: 40, پنجاه: 50, شصت: 60, هفتاد: 70, هشتاد: 80, نود: 90 }
const ANY = Object.keys(N).sort((a, b) => b.length - a.length).join('|')
/** «چهل و هشت اینچ» → «۴۸ اینچ»; only before a unit of size, so «یک و دو» stays as it is */
export const sizes = (t: string) => t.replace(new RegExp(`(^|[\\s\\u200c])(${ANY})(?:\\s+و\\s+(${ANY}))?[\\s\\u200c]*(اینچی?|کیلومتری?)(?=$|[\\s؟?.،])`, 'g'), (all, s, a, b, u) => { const n = N[a] + (b ? N[b] : 0); return b && N[a] < 20 ? all : `${s}${n.toLocaleString('fa-IR', { useGrouping: false })} ${u}` })

/** letters that sound alike are heard for one another */
const sound = (w: string) => w.replace(/[صث]/g, 'س').replace(/[ذضظ]/g, 'ز').replace(/ط/g, 'ت').replace(/ح/g, 'ه').replace(/غ/g, 'ق').replace(/ع/g, 'ا')
function apart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next }
  return row[b.length]
}
const COMMON = new Set('پروژه احداث انتقال ایستگاه تقویت فشار اینچ توسعه طرح تکمیل مهندسی گاز خطوط لوله اجرای کیلومتر آزمایشی نمونه'.split(' ').map(normalise))
/** projects whose name was nearly said, after «پروژه»، «خط» or «ایستگاه»; to be offered, not assumed */
export function nearProjects(question: string, list: Named[]): string[] {
  const n = normalise(question.replace(/\u0654/g, '')), said = [...n.matchAll(/(?:پروژه|خط|ایستگاه)(?: ی)? (\S{4,})(?: (\S{4,}))?/g)].flatMap((m) => [m[1], m[2]]).filter((w): w is string => !!w && !COMMON.has(w)).map(sound)
  if (!said.length) return []
  return list.filter((p) => normalise(`${p.name} ${p.short ?? ''}`).replace(/[-–—/\\+_()]/g, ' ').split(' ').some((w) => w.length > 3 && !COMMON.has(w) && !/^\d/.test(w) && said.some((s) => Math.abs(s.length - w.length) < 2 && apart(s, sound(w)) <= (w.length > 6 ? 2 : 1)))).map((p) => p.id).slice(0, 6)
}
