// What leaves the server and what the model may give back. Shared with the tests.
type J = Record<string, unknown>
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
/** e-mails, mobile, card and national numbers never go out: a mark stands for each, and they are put back in the answer */
export function mask(text: string): { text: string; kept: string[] } {
  const kept: string[] = []
  return { text: text.replace(/[\w.+-]+@[\w-]+\.[\w.-]*\w|(?<![\d۰-۹])(?:(?:\+98|0098|0|۰)[9۹][\d۰-۹]{9}|[\d۰-۹]{16}|[\d۰-۹]{10})(?![\d۰-۹])/g, (x) => `[[${kept.push(x)}]]`), kept }
}
export const unmask = (text: string, kept: string[]): string => text.replace(/\[\[(\d+)\]\]/g, (m, n) => kept[Number(n) - 1] ?? m)
export function shape(task: string, r: J, kept: string[]): J {
  if (task === 'rewrite') return { text: unmask(str(r.text, 12000), kept) }
  const changes = (Array.isArray(r.changes) ? r.changes as J[] : []).map((c) => ({ from: unmask(str(c?.from, 1500), kept), to: unmask(str(c?.to, 2500), kept), why: str(c?.why, 240), kind: str(c?.kind, 20) })).filter((c) => c.from && c.to).slice(0, 40)
  return { changes, advice: (Array.isArray(r.advice) ? r.advice : []).map((x) => unmask(str(x, 300), kept)).filter(Boolean).slice(0, 5) }
}
