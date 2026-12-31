// Which AI service each part of the app talks to, worked out from the secrets exactly as the functions themselves do. Shared with the tests.
import { type Env, headers, type Need, order, type Slot, slot, type Use } from './ai.ts'
export type { Env }
/** one of the models of ai-setup.sh */
export interface Model { id: Slot['id']; host: string; model: string }
export interface Route { id: string; fns: string[]; provider: 'gemini' | 'openai'; host: string; model: string; key: boolean; /** the part has what it needs to call the service */ ready: boolean; /** what the admin chose */ use: Use; /** the models of ai-setup.sh it goes to; empty: its earlier settings */ via: Slot['id'][] }
export interface Target { provider: 'gemini' | 'openai'; base: string; key: string; model: string; auth?: string }
const GOOGLE = 'https://generativelanguage.googleapis.com', OPENAI = 'https://api.openai.com/v1'
const first = (env: Env, names: string[]) => names.map((n) => env(n)).find((v) => !!v) ?? ''
const host = (u: string) => { try { return new URL(u).host } catch { return u.slice(0, 80) } }
/** `fixed`: written for one service only, whatever the switch says */
const PARTS: { id: string; fns: string[]; who: string[]; fixed?: 'gemini' | 'openai'; needs: Need[] }[] = [
  { id: 'letters', needs: ['light', 'strong'], fns: ['cor-ai'], who: ['IM', 'MISSION'] }, { id: 'review', needs: ['light', 'strong'], fns: ['bd-ai'], who: ['IM', 'MISSION'] }, { id: 'films', needs: ['strong'], fns: ['wq-ai'], who: ['IM', 'MISSION'] }, { id: 'issues', needs: ['light', 'strong'], fns: ['im-ai'], who: ['IM', 'MISSION'] },
  { id: 'missions', needs: ['light', 'strong'], fns: ['mission-ai'], who: ['MISSION'] }, { id: 'minutes', needs: ['strong'], fns: ['office-voice'], who: ['IM', 'MISSION'] }, { id: 'assistant', needs: ['light'], fns: ['farin-assistant'], who: [] }, { id: 'reports', needs: ['light'], fns: ['rp-narrate'], who: ['RP', 'IM', 'MISSION'] }, { id: 'execution', needs: ['light'], fns: ['ex-assistant'], who: ['EX', 'MISSION'], fixed: 'openai' },
  { id: 'competency', needs: ['strong'], fns: ['comp-gemini-analysis', 'comp-candidate-ai-analysis', 'personality-gemini-analysis'], who: [], fixed: 'gemini' },
]
export const slots = (env: Env): Slot[] => (['light', 'strong', 'voice'] as const).map((i) => slot(env, i)).filter((x): x is Slot => !!x)
const targetOf = (x: Slot): Target => ({ provider: 'openai', base: x.base, key: x.key, model: x.model, auth: x.auth })
export function plan(env: Env, choices: Record<string, Use> = {}): { models: (Model & { target: Target })[]; routes: (Route & { target: Target })[]; /** secrets that are set and that no part uses */ idle: string[] } {
  const used = new Set<string>(), own = slots(env), have = own.some((x) => x.id !== 'voice')
  const take = (names: string[]) => { const n = names.find((x) => !!env(x)); if (n) used.add(n); return first(env, names) }
  const routes = PARTS.map((p) => {
    const of = (k: string) => p.who.map((w) => `${w}_AI_${k}`)
    const provider = p.fixed ?? (first(env, of('PROVIDER')).toLowerCase() === 'openai' ? 'openai' as const : 'gemini' as const)
    if (!p.fixed) take(of('PROVIDER'))
    const key = provider === 'openai' ? take(of('API_KEY')) : take(['GEMINI_API_KEY'])
    const given = provider === 'openai' ? take(of('BASE_URL')) : take(['GEMINI_BASE_URL'])
    const named = take(provider === 'openai' ? of('MODEL') : [...of('MODEL'), 'GEMINI_MODEL'])
    const base = (given || (provider === 'openai' ? OPENAI : GOOGLE)).replace(/\/$/, ''), model = named || (provider === 'openai' ? 'gpt-4o-mini' : 'gemini-3.6-flash')
    // the assistant of execution runs only when all three are given
    const ready = p.id === 'execution' ? !!(key && given && named) : provider === 'openai' ? !!(key || given) : !!key
    const use = choices[p.id] ?? 'auto', mine = p.needs.map((n) => order(env, n, use)[0]).filter((x, i, all) => x && all.findIndex((y) => y?.id === x.id) === i)
    if (have || use === 'off') { const t = mine[0]; return { id: p.id, fns: p.fns, provider: 'openai' as const, host: t ? host(t.base) : '', model: mine.map((x) => x.model).join(' · '), key: !!t?.key, ready: !!t, use, via: mine.map((x) => x.id), target: t ? targetOf(t) : { provider: 'openai' as const, base: '', key: '', model: '' } } }
    return { id: p.id, fns: p.fns, use, via: [], provider, host: host(base), model, key: !!key, ready, target: { provider, base, key, model } }
  })
  const all = ['GEMINI_API_KEY', 'GEMINI_BASE_URL', 'GEMINI_MODEL', ...['IM', 'MISSION', 'RP', 'EX'].flatMap((w) => ['PROVIDER', 'API_KEY', 'BASE_URL', 'MODEL'].map((k) => `${w}_AI_${k}`))]
  // with models of their own the earlier secrets rest (but for speech), which is no fault
  return { routes, models: own.map((x) => ({ id: x.id, host: host(x.base), model: x.model, target: targetOf(x) })), idle: have ? [] : all.filter((n) => !!env(n) && !used.has(n)) }
}
/** the smallest question to a service: whether the key, the address, the model and the credit are in order */
export function probe(t: Target): { url: string; init: { method: string; headers: Record<string, string>; body: string } } {
  return t.provider === 'gemini'
    ? { url: `${t.base}/v1beta/models/${encodeURIComponent(t.model)}:generateContent`, init: { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': t.key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }] }) } }
    : { url: `${t.base}/chat/completions`, init: { method: 'POST', headers: headers({ id: 'light', auth: 'Bearer', ...t }), body: JSON.stringify({ model: t.model, messages: [{ role: 'user', content: 'Reply with OK' }] }) } }
}
export type Verdict = 'ok' | 'key' | 'credit' | 'busy' | 'model' | 'region' | 'network' | 'other'
export function verdict(status: number, text: string): Verdict {
  if (status >= 200 && status < 300) return 'ok'
  if (status === 0) return 'network'
  if (/location is not supported|unsupported_country|not available in your (country|region)/i.test(text)) return 'region'
  if (status === 402 || /insufficient|billing|credit|prepay|exceeded your current quota|balance/i.test(text)) return 'credit'
  if (status === 429 || status === 503) return 'busy'
  if (status === 401 || /api.?key/i.test(text)) return 'key'
  if (status === 404 || /model/i.test(text)) return 'model'
  return status === 403 ? 'key' : 'other'
}
/** the words of the service, without anything that could be a key */
export const safeText = (text: string, key: string): string => (key.length > 5 ? text.split(key).join('…') : text).replace(/[A-Za-z0-9_-]{28,}/g, '…').replace(/\s+/g, ' ').trim().slice(0, 240)
