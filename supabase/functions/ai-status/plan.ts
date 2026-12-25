// Which AI service each part of the app talks to, worked out from the secrets exactly as the functions themselves do. Shared with the tests.
export type Env = (name: string) => string | undefined
export interface Route { id: string; fns: string[]; provider: 'gemini' | 'openai'; host: string; model: string; key: boolean; /** the part has what it needs to call the service */ ready: boolean }
export interface Target { provider: 'gemini' | 'openai'; base: string; key: string; model: string }
const GOOGLE = 'https://generativelanguage.googleapis.com', OPENAI = 'https://api.openai.com/v1'
const first = (env: Env, names: string[]) => names.map((n) => env(n)).find((v) => !!v) ?? ''
const host = (u: string) => { try { return new URL(u).host } catch { return u.slice(0, 80) } }
/** `fixed`: written for one service only, whatever the switch says */
const PARTS: { id: string; fns: string[]; who: string[]; fixed?: 'gemini' | 'openai' }[] = [
  { id: 'letters', fns: ['cor-ai'], who: ['IM', 'MISSION'] }, { id: 'review', fns: ['bd-ai'], who: ['IM', 'MISSION'] }, { id: 'issues', fns: ['im-ai'], who: ['IM', 'MISSION'] },
  { id: 'missions', fns: ['mission-ai'], who: ['MISSION'] }, { id: 'reports', fns: ['rp-narrate'], who: ['RP', 'IM', 'MISSION'] }, { id: 'execution', fns: ['ex-assistant'], who: ['EX', 'MISSION'], fixed: 'openai' },
  { id: 'competency', fns: ['comp-gemini-analysis', 'comp-candidate-ai-analysis', 'personality-gemini-analysis'], who: [], fixed: 'gemini' },
]
export function plan(env: Env): { routes: (Route & { target: Target })[]; /** secrets that are set and that no part uses */ idle: string[] } {
  const used = new Set<string>()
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
    return { id: p.id, fns: p.fns, provider, host: host(base), model, key: !!key, ready, target: { provider, base, key, model } }
  })
  const all = ['GEMINI_API_KEY', 'GEMINI_BASE_URL', 'GEMINI_MODEL', ...['IM', 'MISSION', 'RP', 'EX'].flatMap((w) => ['PROVIDER', 'API_KEY', 'BASE_URL', 'MODEL'].map((k) => `${w}_AI_${k}`))]
  return { routes, idle: all.filter((n) => !!env(n) && !used.has(n)) }
}
/** the smallest question to a service: whether the key, the address, the model and the credit are in order */
export function probe(t: Target): { url: string; init: { method: string; headers: Record<string, string>; body: string } } {
  return t.provider === 'gemini'
    ? { url: `${t.base}/v1beta/models/${encodeURIComponent(t.model)}:generateContent`, init: { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': t.key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }] }) } }
    : { url: `${t.base}/chat/completions`, init: { method: 'POST', headers: { 'Content-Type': 'application/json', ...(t.key ? { Authorization: `Bearer ${t.key}` } : {}) }, body: JSON.stringify({ model: t.model, messages: [{ role: 'user', content: 'Reply with OK' }] }) } }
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
