// Price-list rows for the model: which named work a row is, and which rows a surcharge is added to. Only the words, unit and chapter of the
// rows are taken from the request (never a price, a quantity or a contract's name), and only answers that point at given rows and works leave.
export interface SortRow { i: number; t: string; u: string; c: string }
export interface Asked { system: string; user: string; read: (d: Record<string, unknown>) => unknown }
const s = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [])
const share = (v: unknown) => Math.max(0, Math.min(1, Number(v) || 0))

/** null: the request is not one this task can take */
export function ask(task: string, body: Record<string, unknown>): Asked | null {
  if (task === 'price_sort') {
    const works = (Array.isArray(body.works) ? body.works : []).map((w) => s(w, 80)).filter(Boolean).slice(0, 150), rows = list(body.rows).slice(0, 60).map((r) => ({ i: Number(r.i), t: s(r.t, 260), u: s(r.u, 30), c: s(r.c, 80) })).filter((r) => Number.isInteger(r.i) && r.t)
    if (!works.length || !rows.length) return null
    const ids = new Set(rows.map((r) => r.i)), known = new Map(works.map((w) => [w.replace(/[\s\u200c]/g, ''), w]))
    return {
      system: `You are a senior quantity surveyor for Iranian oil, gas and pipeline contracts. Each row of a Persian price list is given with its unit (u) and chapter (c). Put every row under the ONE named work of the list under which a site foreman would look for it.
Rules: decide by what is DONE in the row (its first verb and object), not by materials or places mentioned later; the chapter only helps when the row is unclear. Use a work name exactly as written in the list. Only if none fits, write a new short Persian work name (2 to 5 words) and set "new": true. "sure" is your confidence from 0 to 1; use less than 0.6 when two works fit equally.
Answer {"rows":[{"i":number,"work":string,"sure":number,"new":boolean}]} with every i exactly once.`,
      user: JSON.stringify({ works, rows }),
      read: (d) => { const seen = new Set<number>(), out: { i: number; work: string; sure: number; fresh: boolean }[] = []; for (const r of list(d.rows)) { const i = Number(r.i), w = s(r.work, 60), k = known.get(w.replace(/[\s\u200c]/g, '')); if (!ids.has(i) || seen.has(i) || w.length < 2) continue; seen.add(i); out.push({ i, work: k ?? w, sure: k ? share(r.sure) : Math.min(0.7, share(r.sure)), fresh: !k }) } return out },
    }
  }
  if (task === 'price_surcharge') {
    const extra = { t: s((body.extra as Record<string, unknown>)?.t, 400), u: s((body.extra as Record<string, unknown>)?.u, 30) }, rows = list(body.rows).slice(0, 80).map((r) => ({ i: Number(r.i), t: s(r.t, 220), u: s(r.u, 30) })).filter((r) => Number.isInteger(r.i) && r.t)
    if (!extra.t || !rows.length) return null
    const ids = new Set(rows.map((r) => r.i))
    return {
      system: `You read Persian construction price lists. One surcharge row («اضافه‌بها») and the main rows of its chapter are given. Say to which main rows the surcharge is added, judging only from its words, and write its condition as a short Persian yes/no question for the site (at most 15 words). If the words do not tell, return an empty list.
Answer {"rows":[number],"question":string,"sure":number}.`,
      user: JSON.stringify({ surcharge: extra, rows }),
      read: (d) => ({ rows: [...new Set((Array.isArray(d.rows) ? d.rows : []).map(Number))].filter((i) => ids.has(i)), question: s(d.question, 160), sure: share(d.sure) }),
    }
  }
  return null
}
