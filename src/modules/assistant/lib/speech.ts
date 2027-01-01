/** An answer for the ear: short parts, numbers and dates in words, no marks a voice would stumble on. Pure. */
import { JALALI_MONTHS } from '../../../lib/jalali'
import type { Reply } from './answer'

const A = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه', 'ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده']
const B = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'], C = ['', 'صد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'], S = ['', ' هزار', ' میلیون', ' میلیارد', ' هزار میلیارد']
const three = (n: number) => [C[Math.floor(n / 100)], n % 100 < 20 ? A[n % 100] : [B[Math.floor((n % 100) / 10)], A[n % 10]].filter(Boolean).join(' و ')].filter(Boolean).join(' و ')
export function inWords(n: number): string {
  if (!Number.isFinite(n) || n >= 1e15) return String(n)
  const w = Math.floor(n); if (!w) return 'صفر'
  const parts: string[] = []; for (let r = w, i = 0; r > 0; r = Math.floor(r / 1000), i++) if (r % 1000) parts.unshift(i === 1 && r % 1000 === 1 ? 'هزار' : three(r % 1000) + S[i])
  return parts.join(' و ')
}
/** ۴۸٫۵ → چهل و هشت و نیم؛ ۰٫۹۲ → نود و دو صدم */
export function decimal(t: string): string {
  const [w, f = ''] = t.split('.'), d = f.replace(/0+$/, '').slice(0, 3), whole = Number(w); if (!d) return inWords(whole)
  const tail = d === '5' ? 'نیم' : `${inWords(Number(d))} ${['', 'دهم', 'صدم', 'هزارم'][d.length]}`
  return whole ? `${inWords(whole)} و ${tail}` : tail
}
const LETTER: Record<string, string> = { A: 'ای', B: 'بی', C: 'سی', D: 'دی', E: 'ای', F: 'اف', G: 'جی', H: 'اچ', I: 'آی', J: 'جی', K: 'کی', L: 'اِل', M: 'اِم', N: 'اِن', O: 'اُ', P: 'پی', Q: 'کیو', R: 'آر', S: 'اِس', T: 'تی', U: 'یو', V: 'وی', W: 'دبلیو', X: 'ایکس', Y: 'وای', Z: 'زِد' }
export function spoken(text: string): string {
  const en = text.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/(\d)[٬,](?=\d{3})/g, '$1').replace(/(\d)٫(?=\d)/g, '$1.')
  return en
    .replace(/\b1[34]\d\d\/(\d{1,2})\/(\d{1,2})\b/g, (_, m, d) => `${inWords(Number(d))} ${JALALI_MONTHS[Number(m) - 1] ?? ''}`)
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) => `${inWords(Number(h))}${Number(m) ? ` و ${inWords(Number(m))} دقیقه` : ''}`)
    .replace(/[-−]\s?(?=\d)/g, ' منفی ').replace(/٪|%/g, ' درصد').replace(/\d+(?:\.\d+)?/g, (d) => ` ${decimal(d)} `)
    .replace(/\b[A-Z]{2,5}\b/g, (w) => [...w].map((c) => LETTER[c]).join(' ')).replace(/[«»()[\]"*_|]/g, ' ').replace(/[؛:]/g, '، ').replace(/\s*[–—-]\s*/g, ' ').replace(/\s+([،.؟])/g, '$1').replace(/\s+/g, ' ').trim()
}
/** an answer in sentences, each asked from the voice by itself; very short ones go with the next, very long ones are parted at a comma */
export function sentencesOf(text: string): string[] {
  const out: string[] = []
  for (const s of text.split(/(?<=[؟?!…])\s+|(?<=\.)\s+|\n+/).map((x) => x.trim()).filter((x) => /[\p{L}\p{N}]/u.test(x))) {
    const last = out[out.length - 1]
    if (last !== undefined && last.length < 25 && last.length + s.length < 260) { out[out.length - 1] = `${/[.؟?!…،:؛]$/.test(last) ? last : `${last}.`} ${s}`; continue }
    let rest = s
    while (rest.length > 400) { const part = rest.slice(0, 400), at = Math.max(part.lastIndexOf('،'), part.lastIndexOf('؛')), cutAt = at > 120 ? at + 1 : Math.max(part.lastIndexOf(' '), 200); out.push(rest.slice(0, cutAt).trim()); rest = rest.slice(cutAt).trim() }
    if (rest) out.push(rest)
  }
  return out
}
/** rials are spoken aloud only when the person says so: others may be in the car or the room */
export const hasMoney = (t: string) => /ریال|تومان/.test(t)
const cut = (t: string, n = 260) => (t.length <= n ? t : `${t.slice(0, n).replace(/\s\S*$/, '')}`)
/** the first part is the answer; each later one is at most three lines, for «ادامه بدهم؟» */
export function partsOf(r: Reply): string[] {
  const told = new Set(r.say.split('. ').map((x) => x.trim())), clean = (t: string) => cut(t.replace(/ \([^)]*سهم\)/g, '')).replace(/[«»]/g, '').replace(/[.،]+$/, '')
  const rest = r.lines.filter((l) => !l.quiet).flatMap((l) => { const t = clean(l.text.endsWith('؟') && l.sub ? `${l.sub}؛ ${l.text}` : l.text); return told.has(t) ? [] : [l.head ? `${l.head}: ${t}` : t] }), out = [r.say]
  for (let i = 0; i < Math.min(rest.length, 12); i += 3) out.push(rest.slice(i, i + 3).reduce((a, x) => (a ? `${a}${/[؟!]$/.test(a) ? '' : '.'} ${x}` : x), ''))
  return out.filter(Boolean).map((t) => (/[.؟!]$/.test(t) ? t : `${t}.`))
}
