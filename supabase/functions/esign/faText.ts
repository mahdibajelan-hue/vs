// A copy of src/modules/basicdesign/review/faText.ts (only the import differs); esign.test.mjs keeps the two alike.
/**
 * Persian and English text for the PDF files the app writes itself (pdf-lib draws glyphs left to right and knows nothing
 * of direction): each line is cut into runs by the Unicode bidirectional algorithm, put in visual order, and every run is
 * shaped by the font (fontkit joins the letters), so «شیر PSV-101 طبق API 520» keeps its letters joined and its order right.
 */
import bidiFactory from 'npm:bidi-js@1.0.3'

const bidi = bidiFactory()
export type Dir = 'rtl' | 'ltr'
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/, LTR = /[A-Za-z\u00c0-\u024f]/
/** the direction of a text: that of its first strong letter — unless most of its letters are Persian (a comment that begins with a tag) */
export function dirOf(text: string): Dir {
  let r = 0, l = 0
  for (const ch of text) { if (RTL.test(ch)) r++; else if (LTR.test(ch)) l++ }
  if (!r) return l ? 'ltr' : 'rtl'
  return r >= l * 0.8 || RTL.test(text.match(/[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefcA-Za-z]/)?.[0] ?? '') ? 'rtl' : 'ltr'
}
export type Lang = 'fa' | 'en' | 'mixed'
export function langOf(text: string): Lang {
  const r = RTL.test(text), l = (text.match(/[A-Za-z]{2,}/g) ?? []).length
  return !r ? 'en' : l > 3 ? 'mixed' : 'fa'
}
/** letters Arabic keyboards leave in Persian texts, and characters a font has no glyph for */
export const cleanFa = (t: string) => t.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\t/g, ' ').replace(/[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')

/** tags and sizes that begin with a digit («30"-GAS-1004», «4"», «§5.6») keep their order inside a Persian line: a left-to-right mark goes before and after them */
export const keepTags = (t: string) => t.replace(/(^|[^\w\u200e./"'-])(\d[\d"'./#×-]*[A-Za-z][\w"'./#&+-]*|\d+(?:[./-]\d+)*["']|§ ?\d[\d.]*)/g, '$1\u200e$2\u200e')

export interface Run { text: string; rtl: boolean }
/** one line, as runs from left to right on the paper; each run's text stays in reading order */
export function visualRuns(text: string, dir: Dir): Run[] {
  if (!text) return []
  const line = keepTags(text)
  const { levels } = bidi.getEmbeddingLevels(line, dir)
  const runs: { text: string; level: number }[] = []
  for (let i = 0; i < line.length; i++) {
    const last = runs[runs.length - 1]
    if (last && last.level === levels[i]) last.text += line[i]
    else runs.push({ text: line[i], level: levels[i] })
  }
  const max = Math.max(...runs.map((r) => r.level)), min = Math.min(...runs.map((r) => r.level | 1))
  for (let lv = max; lv >= min; lv--) for (let i = 0; i < runs.length; i++) {
    if (runs[i].level < lv) continue
    let j = i
    while (j + 1 < runs.length && runs[j + 1].level >= lv) j++
    runs.splice(i, j - i + 1, ...runs.slice(i, j + 1).reverse())
    i = j
  }
  // brackets inside a right-to-left run are mirrored on paper. fontkit turns every Persian piece around, digits too, so
  // Persian digits go one by one; and it draws the zero-width non-joiner as a space, so the run is cut there instead.
  return runs.map((r) => ({ ...r, text: r.text.replace(/\u200e/g, '') })).flatMap((r): Run[] => {
    if (r.level % 2) return [...r.text].map((c) => bidi.getMirroredCharacter(c) ?? c).join('').split('\u200c').reverse().filter(Boolean).map((text) => ({ text, rtl: true }))
    return (r.text.replace(/\u200c/g, '').match(/[\u0600-\u06ff]|[^\u0600-\u06ff]+/g) ?? []).map((text) => ({ text, rtl: false }))
  })
}
/** words onto lines no wider than `width`; a single word longer than a line is cut */
export function wrapText(text: string, width: number, measure: (s: string) => number): string[] {
  const out: string[] = []
  for (const para of text.split(/\r?\n/)) {
    let line = ''
    for (let word of para.split(/ +/)) {
      if (measure(line ? `${line} ${word}` : word) <= width) { line = line ? `${line} ${word}` : word; continue }
      if (line) out.push(line)
      while (measure(word) > width && word.length > 1) {
        let k = word.length - 1
        while (k > 1 && measure(word.slice(0, k)) > width) k--
        out.push(word.slice(0, k)); word = word.slice(k)
      }
      line = word
    }
    out.push(line)
  }
  return out
}
