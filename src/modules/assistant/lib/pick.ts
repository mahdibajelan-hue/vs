/** Which of the filters standing on a page the words mean. Pure: the page itself is read and touched in ../hand.ts. */
import { plain } from './places'

export interface Control { /** what it is about: «سطح»، «مالک» */ label: string; /** its choices as written; a tick or a button has one, its own name */ options: string[] }
export interface Choice { control: number; option: number }
/** the same thing said in different words */
const SAME: [RegExp, string][] = [
  [/(^| )(بدون|بی|فاقد) ?(مسئول|مسوول|مالک|متولی|صاحب)\S*/g, ' بدون‌کس '], [/(^| )(از مهلت گذشته|گذشته از مهلت|مهلت گذشته|دیرکرده?|عقب افتاده|تاخیردار|معوق\S*)(?= |$)/g, ' معوق '],
  [/(^| )(مهم|بالا|زیاد)(?= |$)/g, ' زیاد '], [/(^| )(پایین|کم)(?= |$)/g, ' کم '], [/(^| )(بسته شده|بسته)(?= |$)/g, ' بسته '],
]
const ENDS = /(?<=\S{2})( ?(های|ها|هایی|ترین))$/
const stem = (w: string) => w.replace(ENDS, '')
export const alike = (s: string) => { let n = ` ${plain(s)} `; for (const [r, w] of SAME) n = n.replace(r, w); return n.split(/\s+/).filter(Boolean).map(stem).join(' ') }
const FILLER = new Set('ها های هایی ترین و را رو که هایی ان هستند هست دارند دارد است باشد مورد موارد وضعیت سطح شدت با از در ای ردیف'.split(' '))
const ALL = /^(همه|کل|هر|انتخاب|—)/
const PERSON = /مالک|مسئول|پیگیر|اقدام ?کننده|شخص|کاربر|جوشکار|طراح|بازبین/

export function pick(words: string, controls: Control[]): { choices: Choice[]; left: string[]; /** a name that fits several people */ many: string[] } {
  let rest = ` ${alike(words)} `; const choices: Choice[] = [], many: string[] = [], used = new Set<number>()
  const all = controls.flatMap((c, control) => c.options.map((o, option) => ({ control, option, label: plain(c.label), text: alike(o.replace(/\([^)]*\)|[·|].*$/g, ' ')) }))).filter((x) => x.text && !ALL.test(x.text)).sort((a, b) => b.text.length - a.text.length)
  const take = (x: { control: number; option: number }, said: string) => { used.add(x.control); choices.push({ control: x.control, option: x.option }); rest = rest.replace(` ${said} `, ' ') }
  for (const x of all) if (!used.has(x.control) && rest.includes(` ${x.text} `)) take(x, x.text)
  // people are mostly called by the family name
  const who = /(?: (?:مسئول|مالک|پیگیر|اقدام ?کننده|برای|مال)\S*| اقا| خانم| مهندس| دکتر)+ (\S+(?: \S+)?) /.exec(rest)
  if (who) for (const said of [who[1], ...who[1].split(' ')]) {
    const fits = all.filter((x) => !used.has(x.control) && PERSON.test(x.label) && ` ${x.text} `.includes(` ${said} `)), first = fits.filter((x) => x.control === fits[0]?.control)
    if (first.length === 1) { take(first[0], said); break } else if (first.length > 1) { many.push(said); rest = rest.replace(` ${said} `, ' '); break }
  }
  // «وضعیت‌های در جریان»: the beginning of a longer name, when only one has it
  for (const w of rest.trim().split(' ')) { if (w.length < 3 || FILLER.has(w)) continue; const fits = all.filter((x) => !used.has(x.control) && !PERSON.test(x.label) && x.text.split(' ').includes(w)); if (fits.length === 1) take(fits[0], w) }
  const left = rest.trim().split(' ').filter((w) => w && !FILLER.has(w) && !((choices.length || many.length) && PERSON.test(w)) && !/^(مهندس|اقا|خانم|دکتر)\S?$/.test(w))
  return { choices, left: left.map((w) => w.replace('بدون‌کس', 'بدون مسئول')), many }
}
/** the person of a list that was named: the whole name, or a family name only one of them has */
export function personIn<T>(said: string, people: T[], name: (p: T) => string): T | null {
  const s = plain(said); if (!s) return null
  const full = people.filter((p) => plain(name(p)) === s); if (full.length === 1) return full[0]
  const part = people.filter((p) => ` ${plain(name(p))} `.includes(` ${s} `)); if (part.length === 1) return part[0]
  const all = people.filter((p) => s.split(' ').every((w) => plain(name(p)).includes(w))); return all.length === 1 ? all[0] : null
}
