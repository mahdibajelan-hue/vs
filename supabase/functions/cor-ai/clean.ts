// What leaves the server and what the model may give back. Shared with the tests.
type J = Record<string, unknown>
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
/** e-mails, mobile, card and national numbers never go out: a mark stands for each, and they are put back in the answer */
export function mask(text: string): { text: string; kept: string[] } {
  const kept: string[] = []
  return { text: text.replace(/[\w.+-]+@[\w-]+\.[\w.-]*\w|(?<![\d۰-۹])(?:(?:\+98|0098|0|۰)[9۹][\d۰-۹]{9}|[\d۰-۹]{16}|[\d۰-۹]{10})(?![\d۰-۹])/g, (x) => `[[${kept.push(x)}]]`), kept }
}
export const unmask = (text: string, kept: string[]): string => text.replace(/\[\[(\d+)\]\]/g, (m, n) => kept[Number(n) - 1] ?? m)
/** «: ۱. … ۲. …» run together in one line: each item gets a line of its own */
export function itemLines(t: string): string {
  return t.split('\n').map((l) => (/(^|[\s:.؛])[1۱][.)] /.test(l) && /[\s:.؛][2۲][.)] /.test(l) ? l.replace(/([:.؛،!؟)»]) +(?=(?:[1-9۱-۹]|[1۱][0-9۰-۹])[.)] )/g, '$1\n') : l)).join('\n')
}
/** some models give the paragraphs as a list */
const body = (v: unknown) => str(Array.isArray(v) ? v.map((x) => str(x, 4000)).filter(Boolean).join('\n') : v, 12000)
export const SIZES = ['short', 'normal', 'long']
export function shape(task: string, r: J, kept: string[]): J {
  const list = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => unmask(str(x, 300), kept)).filter(Boolean).slice(0, 5)
  if (task === 'write' || task === 'rewrite' || task === 'reply') return { ...(task === 'write' ? { subject: unmask(str(r.subject, 200), kept) } : {}), text: itemLines(unmask(body(r.text), kept)), open: list(r.open) }
  if (task === 'english') return { subject: unmask(str(r.subject, 400), kept), to: unmask(str(r.to, 600), kept), text: unmask(str(r.text, 16000), kept) }
  const changes = (Array.isArray(r.changes) ? r.changes as J[] : []).map((c) => ({ from: unmask(str(c?.from, 1500), kept), to: unmask(str(c?.to, 2500), kept), why: str(c?.why, 240), kind: str(c?.kind, 20) })).filter((c) => c.from && c.to).slice(0, 40)
  return { changes, advice: list(r.advice) }
}
export const TONES = ['polite', 'firm', 'notice']
/** only what the task needs, each text within its bounds */
export function ask(task: string, b: J): J {
  const terms = (Array.isArray(b.terms) ? b.terms as J[] : []).map((t) => ({ term: str(t?.term, 120), ...(task === 'english' ? { en: str(t?.en, 160) } : {}), not: (Array.isArray(t?.wrong) ? t.wrong : []).map((x) => str(x, 120)).filter(Boolean).slice(0, 12) })).filter((t) => t.term && (task !== 'english' || t.en)).slice(0, 80)
  const inc = (b.incoming ?? {}) as J
  return { subject: str(b.subject, 400), ...(task === 'write' ? { points: str(b.points, 6000), size: SIZES.includes(String(b.size)) ? b.size : 'normal' } : { body: str(b.body, 12000) }), ...(terms.length ? { terms } : {}),
    ...(task === 'write' || task === 'rewrite' || task === 'reply' ? { tone: TONES.includes(String(b.tone)) ? b.tone : 'polite' } : {}),
    ...(task === 'reply' ? { incoming: { subject: str(inc.subject, 400), body: str(inc.body, 12000) }, points: str(b.points, 4000) } : {}),
    ...(task !== 'proof' && str(b.to, 600) ? { to: str(b.to, task === 'english' ? 600 : 200) } : {}) }
}
