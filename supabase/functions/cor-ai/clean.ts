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
  const list = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => unmask(str(x, 300), kept)).filter(Boolean).slice(0, 5)
  if (task === 'rewrite' || task === 'reply') return { text: unmask(str(r.text, 12000), kept), open: list(r.open) }
  if (task === 'english') return { subject: unmask(str(r.subject, 400), kept), to: unmask(str(r.to, 600), kept), text: unmask(str(r.text, 16000), kept) }
  const changes = (Array.isArray(r.changes) ? r.changes as J[] : []).map((c) => ({ from: unmask(str(c?.from, 1500), kept), to: unmask(str(c?.to, 2500), kept), why: str(c?.why, 240), kind: str(c?.kind, 20) })).filter((c) => c.from && c.to).slice(0, 40)
  return { changes, advice: list(r.advice) }
}
export const TONES = ['polite', 'firm', 'notice']
/** only what the task needs, each text within its bounds */
export function ask(task: string, b: J): J {
  const terms = (Array.isArray(b.terms) ? b.terms as J[] : []).map((t) => ({ term: str(t?.term, 120), ...(task === 'english' ? { en: str(t?.en, 160) } : {}), not: (Array.isArray(t?.wrong) ? t.wrong : []).map((x) => str(x, 120)).filter(Boolean).slice(0, 12) })).filter((t) => t.term && (task !== 'english' || t.en)).slice(0, 80)
  const inc = (b.incoming ?? {}) as J
  return { subject: str(b.subject, 400), body: str(b.body, 12000), ...(terms.length ? { terms } : {}),
    ...(task === 'rewrite' || task === 'reply' ? { tone: TONES.includes(String(b.tone)) ? b.tone : 'polite' } : {}),
    ...(task === 'reply' ? { incoming: { subject: str(inc.subject, 400), body: str(inc.body, 12000) }, points: str(b.points, 4000) } : {}),
    ...(task === 'english' ? { to: str(b.to, 600) } : {}) }
}
