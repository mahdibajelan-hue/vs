/**
 * The hand of the assistant on a page: it sets the filters and the search box that stand there, as the person's own hand would, and nothing else. Only
 * controls that choose among rows are touched: never a field of a form, a dialog, a table, or anything marked `data-entry`, and never a button that
 * saves, signs, sends or deletes.
 */
import { pick, type Control } from './lib/pick'
import { plain } from './lib/places'

const AWAY = '[role="dialog"], dialog, form, table, .fa-panel, .av, [data-entry], header.launchpad-header, [contenteditable]'
const seen = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden' }
const usable = (e: HTMLElement & { disabled?: boolean }) => !e.disabled && !e.closest(AWAY) && seen(e)
const name = (e: HTMLElement) => { const id = e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`)?.textContent, own = e.closest('label')?.textContent ?? ''; return e.getAttribute('aria-label') || id || (e instanceof HTMLSelectElement ? own.replace(e.textContent ?? '', '') : own) || e.getAttribute('title') || '' }
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms))
/** a list that chooses among rows has a choice for all of them */
const everything = (o: HTMLOptionElement) => /^(همه|همهٔ|همه‌ی|کل|هر)([\s\u200c]|$)/.test(o.text.trim()) && !/لازم/.test(o.text)
const isFilter = (s: HTMLSelectElement) => [...s.options].some((o) => everything(o) && (['', 'all', '*'].includes(o.value) || !!s.closest('[role="search"], [class*="filter"]')))
/** the controls that stood on the page before: a page that is being left is not touched */
export const standing = () => new Set<Element>(document.querySelectorAll('select, input, [role="tab"], button'))

type Real = { el: HTMLElement; c: Control }
function controls(before: Set<Element>): Real[] {
  const out: Real[] = []
  for (const s of document.querySelectorAll('select')) if (!before.has(s) && usable(s) && isFilter(s)) out.push({ el: s, c: { label: name(s), options: [...s.options].map((o) => o.text) } })
  const homes = new Set<Element>(); for (const x of out) { let p = x.el.parentElement; for (let i = 0; i < 2 && p; i++, p = p.parentElement) homes.add(p) }
  const near = (e: Element) => !!e.closest('[role="search"], [class*="filter"]') || [...homes].some((h) => h.contains(e) || h.nextElementSibling?.contains(e))
  for (const i of document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) if (!before.has(i) && !i.disabled && !i.closest(AWAY) && seen(i.closest('label') ?? i) && near(i)) out.push({ el: i, c: { label: '', options: [name(i)] } })
  for (const b of document.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')) if (!before.has(b) && usable(b) && near(b)) out.push({ el: b, c: { label: '', options: [(b.textContent ?? '').replace(/[\d۰-۹]+/g, ' ')] } })
  return out
}
function put(e: HTMLSelectElement | HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(e instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')?.set?.call(e, value)
  e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }))
}
/** on a phone the filters are behind a button of their own */
function unfold(before: Set<Element>) { const b = [...document.querySelectorAll<HTMLButtonElement>('button.ph-filter-btn[aria-expanded="false"]')].find((x) => !before.has(x) && usable(x)); b?.click() }

export interface Filtered { set: string[]; left: string[]; many: string[] }
/** null: no filter was found on the page */
export async function filterPage(words: string, before: Set<Element>): Promise<Filtered | null> {
  const end = Date.now() + 9000; let found = 0, last: { real: Real[]; p: ReturnType<typeof pick> } | null = null
  while (Date.now() < end) {
    unfold(before); const real = controls(before)
    if (real.length) { found ||= Date.now(); last = { real, p: pick(words, real.map((r) => r.c)) }; if (!last.p.left.length || Date.now() - found > 2600) break }
    await wait(250)
  }
  if (!last) return null
  const set: string[] = []
  for (const { control, option } of last.p.choices) {
    const { el, c } = last.real[control]; if (!el.isConnected) continue
    if (el instanceof HTMLSelectElement) put(el, el.options[option].value); else if (el instanceof HTMLInputElement) { if (!el.checked) el.click() } else if (el.getAttribute('aria-pressed') !== 'true') el.click()
    const l = c.label.replace(/^(فیلتر|انتخاب)\s*/, '').trim(), o = c.options[option].replace(/^—\s*/, '').trim(); set.push(l && !plain(o).includes(plain(l)) ? `${l}: ${o}` : o); await wait(60)
  }
  return { set, left: last.p.left, many: last.p.many }
}
const boxes = (before: Set<Element>) => [...document.querySelectorAll<HTMLInputElement>('input[type="search"], input[type="text"], input:not([type])')].filter((i) => !before.has(i) && usable(i) && !i.readOnly && (i.type === 'search' || /جست|جو کن|سرچ/.test(`${i.placeholder} ${name(i)}`)))
export async function searchPage(words: string, before: Set<Element>): Promise<boolean> {
  const end = Date.now() + 9000
  while (Date.now() < end) { const b = boxes(before)[0]; if (b) { put(b, words); b.scrollIntoView({ block: 'nearest' }); return true } await wait(250) }
  return false
}
export async function clearPage(before: Set<Element>): Promise<boolean> {
  unfold(before); await wait(120)
  const b = [...document.querySelectorAll<HTMLButtonElement>('button')].find((x) => !before.has(x) && usable(x) && /^(پاک(‌| )?کردن|حذف|برداشتن)( همهٔ?)? فیلتر/.test((x.textContent ?? '').trim()))
  if (b) { b.click(); return true }
  let done = false
  for (const { el } of controls(before)) if (el instanceof HTMLSelectElement) { const o = [...el.options].find(everything); if (o && el.value !== o.value) { put(el, o.value); done = true; await wait(40) } } else if (el instanceof HTMLInputElement && el.checked) { el.click(); done = true }
  for (const i of boxes(before)) if (i.value) { put(i, ''); done = true }
  return done
}
