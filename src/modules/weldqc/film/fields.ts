import type { Line, Turned } from './letters'

/** what the lead letters say, by name. Everything is read text, not a record: a person sees it beside the record and decides */
export interface Fields { joint: string; date: string; /** 1404/07/18 when the digits are a possible day */ day: string; od: string; thk: string; stamps: string[]; project: string }
export interface Letters { at: string; turned: Turned; sure: number; lines: { side: 'top' | 'bottom'; text: string }[]; fields: Fields; /** corrected by a person */ by?: string }

/** letters that look alike in lead count as one when a word is looked for */
const CANON: Record<string, string> = { O: '0', D: '0', Q: '0', I: '1', L: '1', B: '8', S: '5', Z: '2', G: '6' }
const canon = (t: string) => [...t.toUpperCase()].map((c) => CANON[c] ?? c).join('')
function far(a: string, b: string): number { const d = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const q = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q } } return d[b.length] }
const KEYS: { k: keyof Fields; words: string[] }[] = [{ k: 'date', words: ['DATE'] }, { k: 'thk', words: ['THK', 'WT'] }, { k: 'od', words: ['OD', 'DIA'] }, { k: 'stamps', words: ['WS', 'WELDER'] }, { k: 'joint', words: ['JOINT', 'JNT', 'JT', 'J'] }]
const digits = (t: string) => [...t].map((c) => ({ O: '0', Q: '0', I: '1', L: '1', B: '8', S: '5', Z: '2', G: '6', D: '0' } as Record<string, string>)[c] ?? c).join('').replace(/[^0-9.\-/]/g, '')
/** a word of the form KEY or KEY123; how sure is not said, only yes or no */
function keyOf(t: string): { k: keyof Fields; rest: string } | null {
  for (const { k, words } of KEYS) for (const w of words) {
    const head = t.slice(0, w.length), rest = t.slice(w.length), numeric = !rest || /^[0-9OISBGZ.\-/]+$/.test(rest)
    if (!numeric) continue
    if (w.length === 1 ? head === w && (rest.length === 0 || /\d/.test(rest)) : w.length === 2 ? canon(head) === canon(w) && !(w === 'OD' && /^[0-9]+$/.test(t) && t !== '00') : far(canon(head), canon(w)) <= 1) return { k, rest }
  }
  return null
}
export function fieldsOf(lines: { side: string; text: string }[]): Fields {
  const f: Fields = { joint: '', date: '', day: '', od: '', thk: '', stamps: [], project: '' }
  for (const l of lines) {
    let now: keyof Fields | null = null; const free: string[] = []
    // the dot of «1.125» is a speck of lead that is often lost: a lone figure and the three after it are one number
    const words = l.text.toUpperCase().split(/\s+/).filter(Boolean); for (let i = 1; i < words.length - 1; i++) if (/^[01I]$/.test(words[i]) && /^\d{3}$/.test(words[i + 1]) && keyOf(words[i - 1])?.k === 'thk') words.splice(i, 2, `${words[i] === 'I' ? 1 : words[i]}.${words[i + 1]}`)
    for (const t of words) {
      const key = keyOf(t); if (key && !(key.k !== 'stamps' && f[key.k])) { now = key.k; if (!key.rest) continue }
      const v = digits(key ? key.rest : t)
      if (!now) { free.push(t); continue }
      if (!v) { if (now === 'stamps') continue; now = null; free.push(t); continue }
      if (now === 'stamps') f.stamps.push(v); else if (now === 'date') { f.date = `${f.date} ${v}`.trim(); if (f.date.replace(/\D/g, '').length >= 6) now = null } else { (f as unknown as Record<string, string>)[now] = v; now = null }
    }
    if (free.length > 1 && !f.project && l.side === 'top') f.project = free.map((t) => (t.replace(/[^A-Z]/g, '').length >= 2 ? t.replace(/1/g, 'I').replace(/0/g, 'O') : t.replace(/^1(?=[XV])/, 'I'))).join(' ')
  }
  const d = f.date.replace(/\D/g, ''), full = d.length === 8 ? d : d.length === 6 ? `${+d.slice(0, 2) < 50 ? '14' : '13'}${d}` : ''
  if (full) { const y = +full.slice(0, 4), m = +full.slice(4, 6), k = +full.slice(6); if (y >= 1380 && y < 1450 && m >= 1 && m <= 12 && k >= 1 && k <= 31) f.day = `${y}/${full.slice(4, 6)}/${full.slice(6)}` }
  return f
}
export const lettersOf = (r: { lines: Line[]; turned: Turned; sure: number }, at = new Date().toISOString()): Letters => { const lines = r.lines.map((l) => ({ side: l.side, text: l.words.map((w) => w.text).join(' ') })); return { at, turned: r.turned, sure: Math.round(r.sure * 100) / 100, lines, fields: fieldsOf(lines) } }

export type Say = 'ok' | 'diff' | 'none'
const nums = (t: string) => t.replace(/\D/g, '').replace(/^0+/, '')
/** the film against the record of its weld. «diff» is said only when what was read is long enough to mean something */
export function against(f: Fields, w: { weld: string; odIn: number | null; thkMm: number | null; date: string; stamps: string[] }): { k: 'joint' | 'od' | 'thk' | 'date' | 'stamps'; read: string; say: Say; missing?: string[] }[] {
  const out: ReturnType<typeof against> = [], j = nums(f.joint), wj = nums(w.weld)
  if (j) out.push({ k: 'joint', read: f.joint, say: !wj ? 'none' : j === wj || (j.length > 2 && (wj.endsWith(j) || j.endsWith(wj))) ? 'ok' : 'diff' })
  if (f.od) { const o = nums(f.od); out.push({ k: 'od', read: f.od, say: w.odIn == null || !o ? 'none' : Math.abs(+o - w.odIn) < 1.1 || o === nums(String(w.odIn)) ? 'ok' : 'diff' }) }
  if (f.thk) { const t = nums(f.thk), forms = w.thkMm == null ? [] : [w.thkMm / 25.4, w.thkMm].flatMap((v) => [v.toFixed(3), v.toFixed(2), v.toFixed(1)]).map(nums).filter(Boolean), near = forms.some((x) => x === t || (t.length >= 2 && (x.startsWith(t) || t.startsWith(x) || x.endsWith(t)))); out.push({ k: 'thk', read: f.thk, say: !forms.length ? 'none' : near ? 'ok' : 'diff' }) }
  if (f.day) out.push({ k: 'date', read: f.day, say: 'none' })
  if (f.stamps.length) { const run = f.stamps.join(' '), missing = w.stamps.filter((s) => { const d = s.replace(/\s/g, ''); return d && !run.includes(d) && !run.includes(nums(d) || d) }); out.push({ k: 'stamps', read: f.stamps.join(' '), say: !w.stamps.length ? 'none' : missing.length ? 'diff' : 'ok', missing }) }
  return out
}
