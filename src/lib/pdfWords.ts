export interface Box { x: number; y: number; w: number; h: number }
const FA = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/
/**
 * The items of a line in reading order. Many programs write a Persian line letter by letter from left to right as it
 * looks on paper; it is read from the right, while numbers and English words inside it keep their own order.
 */
export function readingOrder<T extends { raw: string; box: Box }>(items: T[]): (T | null)[] {
  const lines: T[][] = []
  for (const b of items) { const mid = b.box.y + b.box.h / 2, l = lines[lines.length - 1], k = l?.[0].box; if (k && Math.abs(k.y + k.h / 2 - mid) < Math.max(k.h, b.box.h) * 0.45) l.push(b); else lines.push([b]) }
  return lines.flatMap((l) => {
    if (!l.some((x) => FA.test(x.raw))) return [...l, null]
    const v = [...l].sort((a, b) => a.box.x - b.box.x), out: T[] = []
    for (let i = v.length - 1; i >= 0;) {
      if (FA.test(v[i].raw) || !v[i].raw.trim()) { out.push(v[i--]); continue }
      let j = i; while (j > 0 && !FA.test(v[j - 1].raw)) j--
      while (j < i && !v[j].raw.trim()) j++ // spaces at the end of a left-to-right run belong between the runs
      out.push(...v.slice(j, i + 1)); i = j - 1
    }
    return [...out, null]
  })
}
