/**
 * The answer template as a form: each «label: » line becomes its own box (with its own microphone), header lines
 * («هدف ۱ — …», «▪ «…»») become group titles, and blank lines split groups. The engine still receives the same
 * «label: value» text it always parsed, so nothing about analysis changes. Pure — tested in answerForm.test.mjs.
 */

export interface FormField { kind: 'field'; line: number; label: string; hint: string; options: string[]; numeric: boolean; small: boolean }
export interface FormHeader { kind: 'header'; line: number; text: string }
export type FormRow = FormField | FormHeader
/** a run of rows between blank lines; `table` when it is one repeating «item · owner · due» block */
export interface FormGroup { rows: FormRow[]; table: boolean }

const LABEL_RE = /^([^:：]{1,120})[:：]\s*(.*)$/u

/** «نتیجه (محقق شد / تا حدی / محقق نشد)» → label «نتیجه», options [محقق شد, تا حدی, محقق نشد] */
function splitHint(label: string): { label: string; hint: string; options: string[] } {
  const m = label.match(/^(.*?)\s*[(（]([^)）]*)[)）]\s*$/u)
  if (!m) return { label, hint: '', options: [] }
  const inner = m[2].trim()
  const options = inner.includes('/') ? inner.split('/').map((s) => s.trim()).filter(Boolean) : []
  return { label: m[1].trim() || label, hint: options.length ? '' : inner, options }
}

export function formOf(template: string): FormGroup[] {
  const groups: FormGroup[] = []
  let cur: FormRow[] = []
  const flush = () => { if (cur.length) groups.push({ rows: cur, table: isTable(cur) }); cur = [] }
  template.split('\n').forEach((raw, line) => {
    const t = raw.trim()
    if (!t) { flush(); return }
    const m = t.match(LABEL_RE)
    if (m && m[2].trim() === '') {
      const full = m[1].trim()
      const { label, hint, options } = splitHint(full)
      const numeric = /درصد|٪|%/.test(full)
      const small = numeric || /مسئول|مهلت|موعد|تاریخ|احتمال/.test(label)
      cur.push({ kind: 'field', line, label, hint, options, numeric, small })
    } else cur.push({ kind: 'header', line, text: t.replace(/^▪\s*/u, '') })
  })
  flush()
  return groups
}

/** an entry block: a numbered item followed only by short fields (owner, due, note) */
function isTable(rows: FormRow[]): boolean {
  const f = rows.filter((r): r is FormField => r.kind === 'field')
  return f.length >= 2 && f.length === rows.length && /[\d۰-۹]+$/u.test(f[0].label) && f.slice(1).every((x) => x.small || /توضیح/.test(x.label))
}

/** the values of each field line, read from a (pre-filled) draft of the same template */
export function valuesFrom(template: string, draft: string): Record<number, string> {
  const t = template.split('\n'), d = draft.split('\n')
  const out: Record<number, string> = {}
  t.forEach((raw, i) => {
    const m = raw.trim().match(LABEL_RE)
    if (!m) return
    const key = m[1].trim()
    // same position first (the prefill keeps the lines), else the first draft line with that label
    const pos = d[i]?.trim().match(LABEL_RE)
    if (pos && pos[1].trim() === key) { out[i] = pos[2].trim(); return }
    const hit = d.map((x) => x.trim().match(LABEL_RE)).find((x) => x && x[1].trim() === key)
    out[i] = hit ? hit[2].trim() : ''
  })
  return out
}

/** lines of the draft that are not part of the template (e.g. suggestions taken from the nightly reports) */
export function extrasOf(template: string, draft: string): string[] {
  const n = template.split('\n').length
  return draft.split('\n').slice(n).map((s) => s.trim()).filter((s) => s.startsWith('- ')).map((s) => s.slice(2).trim())
}

/** the «label: value» text the engine parses */
export function textOf(template: string, values: Record<number, string>): string {
  return template.split('\n').map((raw, i) => {
    const m = raw.trim().match(LABEL_RE)
    if (!m || m[2].trim()) return raw
    const v = (values[i] ?? '').replace(/\s*\n+\s*/g, ' ').trim()
    return `${m[1].trim()}: ${v}`
  }).join('\n')
}

export const filledCount = (values: Record<number, string>) => Object.values(values).filter((v) => v.trim()).length
