/**
 * Pipeline stationing (chainage): a kilometre point is written «1+284» (km 1, 284 m). It is stored as decimal km
 * (1.284). On a phone the number pad has no «+», so the whole number of metres is typed (1284) and the «+» is placed by
 * the field itself; «1/284», «1+284» or a decimal «1.284» are understood too.
 */
const FA = '۰۱۲۳۴۵۶۷۸۹', AR = '٠١٢٣٤٥٦٧٨٩'
const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String(FA.indexOf(d))).replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)))

/** decimal km → «1+284» ('' for no value) */
export function chainText(v: unknown): string {
  if (v == null || String(v).trim() === '') return ''
  const x = Number(latin(String(v)).replace('٫', '.'))
  if (!Number.isFinite(x)) return String(v)
  const total = Math.round(Math.abs(x) * 1000), km = Math.floor(total / 1000), m = total % 1000
  return `${x < 0 ? '-' : ''}${km}+${String(m).padStart(3, '0')}`
}

/** what was typed → decimal km (null when empty) */
export function chainParse(typed: string): number | null {
  const t = latin(typed).trim()
  if (!t) return null
  const sep = t.match(/[+/]/)
  if (sep) {
    const [a, b] = t.split(/[+/]/, 2)
    const km = Number(a.replace(/\D/g, '') || '0'), m = Number(b.replace(/\D/g, '').slice(0, 3) || '0')
    return km + m / 1000
  }
  if (/[.٫]/.test(t)) { const x = Number(t.replace('٫', '.').replace(/[^\d.]/g, '')); return Number.isFinite(x) ? x : null }
  const digits = t.replace(/\D/g, '')
  return digits ? Number(digits) / 1000 : null
}

/** whole metres as digits → «12+500» (up to 3 digits stay as typed) */
const flow = (d: string) => (d.length > 3 ? `${d.slice(0, -3)}+${d.slice(-3)}` : d)
/**
 * The field while typing: the metres typed so far with the «+» in place (25100 → 25+100). The «+» the field placed
 * moves with the digits — a digit typed after «1+250» gives «12+500», a digit deleted from «12+500» gives «1+250» —
 * while a «+» typed by hand («25+1» on the way to «25+100») stays where it is. `prev` is the text before this change.
 */
export function chainLive(typed: string, prev?: string): string {
  const t = latin(typed)
  if (/[/.٫]/.test(t)) return t
  const plus = t.indexOf('+')
  if (plus < 0) return flow(t.replace(/\D/g, ''))
  const a = t.slice(0, plus).replace(/\D/g, ''), b = t.slice(plus + 1).replace(/\D/g, '')
  const deleting = prev != null && latin(prev).length > t.length
  if (b.length > 3 || (deleting && b.length < 3) || !a) return flow(a + b)
  return `${a}+${b}`
}
