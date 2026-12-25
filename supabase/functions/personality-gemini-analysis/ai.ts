// The models the server is connected to, for every function that uses one. The same file stands beside each of them.
//   AI_LIGHT_BASE_URL · AI_LIGHT_API_KEY · AI_LIGHT_MODEL     the cheap model for the everyday work (spelling, summaries, sorting)
//   AI_STRONG_…                                               the better model, only for what needs it (drafting, translating, judging)
//   AI_VOICE_…                                                speech to text, if the light model cannot hear
//   …_AUTH = Bearer (default) | apikey                        how the service wants its key
// Any OpenAI-compatible address: Arvan gives each model an address and a key of its own, so each slot has all three. They are set with
// deploy/server/ai-setup.sh. Which part uses which model, or none, is chosen in the app (supabase/security/011_ai_choice.sql).
// Without these secrets the functions go on with their earlier ones (GEMINI_*, MISSION_AI_* …).
export type Env = (name: string) => string | undefined
export type Need = 'light' | 'strong'
export type Use = 'auto' | 'light' | 'strong' | 'off'
export interface Slot { id: Need | 'voice'; base: string; key: string; model: string; auth: string }

export function slot(env: Env, id: Slot['id']): Slot | null {
  const g = (k: string) => (env(`AI_${id.toUpperCase()}_${k}`) ?? '').trim(), base = g('BASE_URL').replace(/\/+$/, '').replace(/\/chat\/completions$/, ''), model = g('MODEL')
  return base && model ? { id, base, model, key: g('API_KEY'), auth: g('AUTH') || 'Bearer' } : null
}
/** the models to try, in order: a missing or failing strong one gives way to the light one; light work never climbs to the dear model unless it is the only one */
export function order(env: Env, need: Need, use: Use): Slot[] {
  if (use === 'off') return []
  const light = slot(env, 'light'), strong = slot(env, 'strong'), want = use === 'auto' ? need : use
  return (want === 'strong' ? [strong, light] : [light ?? strong]).filter((s): s is Slot => !!s)
}
export const headers = (s: Slot): Record<string, string> => ({ 'Content-Type': 'application/json', ...(s.key ? { Authorization: `${s.auth} ${s.key}` } : {}) })
/** the words of an answer, without the thinking some models print before it */
export const said = (d: unknown): string => String((d as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0]?.message?.content ?? '').replace(/^[\s\S]*<\/think>/i, '').trim()
export function loose(t: string): Record<string, unknown> {
  const s = t.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()
  try { return JSON.parse(s) } catch { const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b <= a) throw new Error('not_json'); return JSON.parse(s.slice(a, b + 1)) }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
export async function talk(s: Slot, messages: unknown[], o: { json: boolean; temperature: number; ms: number }): Promise<string> {
  let plain = false
  for (let i = 1; ; i++) {
    const res = await fetch(`${s.base}/chat/completions`, { method: 'POST', signal: AbortSignal.timeout(o.ms), headers: headers(s), body: JSON.stringify({ model: s.model, messages, ...(plain ? {} : { temperature: o.temperature, ...(o.json ? { response_format: { type: 'json_object' } } : {}) }) }) })
    if (res.ok) { const t = said(await res.json()); if (!t) throw new Error('empty_answer'); return t }
    await res.body?.cancel()
    // some models refuse a temperature or the JSON switch: once more without them
    if (!plain && (res.status === 400 || res.status === 422)) { plain = true; continue }
    if (i < 3 && (res.status === 429 || res.status === 503)) { await wait(700 * i); continue }
    throw new Error(`provider ${res.status}`)
  }
}

let kept: { at: number; all: Record<string, Use> } | null = null
/** what the admin chose for a part. An older server has no such table: «auto». If the choice cannot be read, nothing is sent out. */
async function choice(part: string): Promise<Use> {
  const base = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!base || !key) return 'auto'
  if (!kept || Date.now() - kept.at > 30_000) try {
    const r = await fetch(`${base}/rest/v1/rpc/ai_choices`, { method: 'POST', signal: AbortSignal.timeout(4000), headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }, body: '{}' })
    if (r.ok) kept = { at: Date.now(), all: await r.json() }
    else { await r.body?.cancel(); if (r.status !== 404) return 'off'; kept = { at: Date.now(), all: {} } }
  } catch { return 'off' }
  return kept!.all[part] ?? 'auto'
}
export interface Ai {
  /** off: chosen so by the admin · own: the slots above are used · none: the function's earlier settings are used */ state: 'off' | 'own' | 'none'
  text: (need: Need, system: string, user: string, o?: { json?: boolean; temperature?: number; ms?: number }) => Promise<{ text: string; model: string }>
  json: (need: Need, system: string, user: string, temperature?: number) => Promise<Record<string, unknown>>
}
export async function aiFor(part: string): Promise<Ai> {
  const env: Env = (n) => Deno.env.get(n), use = await choice(part), state = use === 'off' ? 'off' as const : slot(env, 'light') || slot(env, 'strong') ? 'own' as const : 'none' as const
  const each = async <T>(need: Need, f: (s: Slot) => Promise<T>): Promise<T> => {
    let last: unknown = new Error('not_configured')
    for (const s of order(env, need, use)) try { return await f(s) } catch (e) { last = e; console.error('ai', part, s.id, e instanceof Error ? e.message.slice(0, 80) : 'error') }
    throw last
  }
  const ask = (s: Slot, system: string, user: string, o: { json?: boolean; temperature?: number; ms?: number }) => talk(s, [{ role: 'system', content: o.json === false ? system : `${system}\nReturn ONLY a JSON object.` }, { role: 'user', content: user }], { json: o.json !== false, temperature: o.temperature ?? 0.2, ms: o.ms ?? 50_000 })
  return {
    state,
    text: (need, system, user, o = {}) => each(need, async (s) => ({ text: await ask(s, system, user, o), model: s.model })),
    json: (need, system, user, temperature) => each(need, async (s) => loose(await ask(s, system, user, { temperature }))),
  }
}

/** the model that hears: its own slot, or a light one that takes sound */
export const ears = (env: Env): Slot | null => slot(env, 'voice') ?? (() => { const l = slot(env, 'light'); return l && /gemini|audio|omni/i.test(l.model) ? l : null })()
export async function hear(s: Slot, prompt: string, audio: string, mime: string, lang: string): Promise<string> {
  if (/whisper|transcribe/i.test(s.model)) {
    const form = new FormData(); form.append('file', new Blob([Uint8Array.from(atob(audio), (c) => c.charCodeAt(0))], { type: mime }), 'voice.wav'); form.append('model', s.model); form.append('language', lang); form.append('response_format', 'json')
    const { 'Content-Type': _, ...h } = headers(s), res = await fetch(`${s.base}/audio/transcriptions`, { method: 'POST', signal: AbortSignal.timeout(60_000), headers: h, body: form })
    if (!res.ok) { await res.body?.cancel(); throw new Error(`provider ${res.status}`) }
    return String((await res.json())?.text ?? '').trim()
  }
  return await talk(s, [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'input_audio', input_audio: { data: audio, format: /mp3|mpeg/.test(mime) ? 'mp3' : 'wav' } }] }], { json: false, temperature: 0, ms: 60_000 }).catch((e) => { if (e instanceof Error && e.message === 'empty_answer') return ''; throw e })
}
