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

/** why a request was not sent: the person's requests of today, or the money of everybody (supabase/security/012_ai_limits.sql) */
export const LIMITS: Record<string, string> = { limit_person: 'سهم امروز شما از دستیار تمام شده است؛ فردا دوباره در دسترس است.', limit_total: 'سقف مصرف دستیار در سامانه پر شده است؛ به مدیر سامانه خبر دهید.' }
export const limitOf = (e: unknown): string | null => (e instanceof Error && Object.hasOwn(LIMITS, e.message) ? e.message : null)
/** the Flash models think aloud unless told not to, and that is paid for as output; the Lite ones do not */
export const quiet = (model: string, think?: boolean): Record<string, unknown> => (think || !/gemini-(2\.5|3[\d.]*)-flash(?!-lite)/i.test(model) ? {} : { reasoning_effort: /gemini-2/i.test(model) ? 'none' : 'low' })

type Used = (model: string, tin: number, tout: number) => Promise<void>
/** the tokens of an answer; what a model thought is output as well */
export function tokens(d: unknown): [number, number] {
  const u = (d as { usage?: { prompt_tokens?: number; completion_tokens?: number; input_tokens?: number; output_tokens?: number; total_tokens?: number } })?.usage, i = Number(u?.prompt_tokens ?? u?.input_tokens) || 0
  return [i, Math.max(Number(u?.completion_tokens ?? u?.output_tokens) || 0, (Number(u?.total_tokens) || 0) - i)]
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** the first answer of several tries. The next one starts when the last has failed, or has said nothing for `gap` ms: a service that is quick as a rule now
 * and then leaves one request hanging. What is still running when an answer has come is broken off. */
export function first<T>(tries: ((signal: AbortSignal) => Promise<T>)[], gap: number): Promise<T> {
  return new Promise((done, fail) => {
    const stop = new AbortController(), why: string[] = []; let next = 0, live = 0, over = false, timer: ReturnType<typeof setTimeout> | undefined
    const go = () => {
      clearTimeout(timer); if (over || next >= tries.length) return
      const f = tries[next++]; live++
      if (next < tries.length) timer = setTimeout(go, gap)
      f(stop.signal).then((x) => { if (over) return; over = true; clearTimeout(timer); stop.abort(); done(x) }, (e) => {
        live--; if (over) return
        why.push(e instanceof Error ? e.message : String(e))
        if (next < tries.length) go(); else if (!live) { over = true; fail(new Error([...new Set(why)].join(' | '))) }
      })
    }
    go()
  })
}
export async function talk(s: Slot, messages: unknown[], o: { json: boolean; temperature: number; ms: number; think?: boolean; signal?: AbortSignal }, used?: Used): Promise<string> {
  let hush = quiet(s.model, o.think), plain = false
  for (let i = 1; ; i++) {
    const res = await fetch(`${s.base}/chat/completions`, { method: 'POST', signal: o.signal ? AbortSignal.any([o.signal, AbortSignal.timeout(o.ms)]) : AbortSignal.timeout(o.ms), headers: headers(s), body: JSON.stringify({ model: s.model, messages, ...(plain ? {} : { temperature: o.temperature, ...(o.json ? { response_format: { type: 'json_object' } } : {}), ...hush }) }) })
    if (res.ok) { const d = await res.json(), t = said(d); await used?.(s.model, ...tokens(d)); if (!t) throw new Error('empty_answer'); return t }
    await res.body?.cancel()
    // some models refuse the word about thinking, a temperature or the JSON switch: once more without it
    if (Object.keys(hush).length && (res.status === 400 || res.status === 422)) { hush = {}; continue }
    if (!plain && (res.status === 400 || res.status === 422)) { plain = true; continue }
    if (i < 3 && !o.signal?.aborted && (res.status === 429 || res.status === 503)) { await wait(700 * i); continue }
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
async function call(fn: string, body: Record<string, unknown>): Promise<unknown> {
  const base = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'); if (!base || !key) return null
  const r = await fetch(`${base}/rest/v1/rpc/${fn}`, { method: 'POST', signal: AbortSignal.timeout(4000), headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }, body: JSON.stringify(body) })
  // an older server keeps no limits; any other failure stops the request, for it could cost money that nobody counts
  if (!r.ok) { await r.body?.cancel(); if (r.status === 404) return null; throw new Error('limit_unread') }
  return r.status === 204 ? null : await r.json().catch(() => null)
}
/** is this part open to this person (supabase/security/014_ai_access.sql)? If it cannot be read, nothing is sent out. */
const may = async (part: string, person: string | null): Promise<boolean> => { if (!person) return true; try { return await call('ai_may', { p_part: part, p_user: person }) !== false } catch { return false } }
export interface Ai {
  /** off: chosen so by the admin, or this person has no access · own: the slots above are used · none: the function's earlier settings are used */ state: 'off' | 'own' | 'none'
  text: (need: Need, system: string, user: string, o?: { json?: boolean; temperature?: number; ms?: number; think?: boolean }) => Promise<{ text: string; model: string }>
  json: (need: Need, system: string, user: string, temperature?: number) => Promise<Record<string, unknown>>
  /** a question with pictures: the messages as the service takes them, the answer as it came */ look: (need: Need, messages: unknown[]) => Promise<string>
  hear: (s: Slot, prompt: string, audio: string, mime: string, lang: string) => Promise<string>
}
/** `person`: who asks (the limits are his); null for the system itself. `long`: a whole meeting is written down, which is not measured by the pieces a
 * person may dictate in a day, only by the money of everybody */
export async function aiFor(part: string, person: string | null, long = false): Promise<Ai> {
  const env: Env = (n) => Deno.env.get(n), [chosen, open] = await Promise.all([choice(part), may(part, person)]), use: Use = open ? chosen : 'off', state = use === 'off' ? 'off' as const : slot(env, 'light') || slot(env, 'strong') ? 'own' as const : 'none' as const
  const take = async (voice = false) => { const no = await call(voice ? 'ai_take_voice' : 'ai_take', { p_user: voice && long ? null : person }); if (typeof no === 'string') throw new Error(no) }
  const count = (p: string): Used => (model, tin, tout) => call('ai_spend', { p_user: person, p_model: model, p_in: tin, p_out: tout, p_part: p }).then(() => undefined, () => console.error('ai_spend', p)), used = count(part)
  const each = async <T>(need: Need, f: (s: Slot) => Promise<T>): Promise<T> => {
    await take()
    let last: unknown = new Error('not_configured')
    for (const s of order(env, need, use)) try { return await f(s) } catch (e) { last = e; console.error('ai', part, s.id, e instanceof Error ? e.message.slice(0, 80) : 'error') }
    throw last
  }
  const ask = (s: Slot, system: string, user: string, o: { json?: boolean; temperature?: number; ms?: number; think?: boolean }) => talk(s, [{ role: 'system', content: o.json === false ? system : `${system}\nReturn ONLY a JSON object.` }, { role: 'user', content: user }], { json: o.json !== false, temperature: o.temperature ?? 0.2, ms: o.ms ?? 50_000, think: o.think }, used)
  return {
    state,
    text: (need, system, user, o = {}) => each(need, async (s) => ({ text: await ask(s, system, user, o), model: s.model })),
    json: (need, system, user, temperature) => each(need, async (s) => loose(await ask(s, system, user, { temperature }))),
    look: (need, messages) => each(need, (s) => talk(s, messages, { json: true, temperature: 0, ms: 90_000 }, used)),
    hear: async (s, ...x) => { await take(true); const l = slot(env, 'light'); return await hear(s, ...x, count('voice'), l && hears(l) ? l : s) },
  }
}

const hears = (s: Slot) => /gemini|audio|omni/i.test(s.model)
/** the model that hears: its own slot, or a light one that takes sound */
export const ears = (env: Env): Slot | null => slot(env, 'voice') ?? (() => { const l = slot(env, 'light'); return l && hears(l) ? l : null })()
/** how long a piece usually takes here: a second request is sent only when the first is clearly late */
let usual = 1400
export async function hear(s: Slot, prompt: string, audio: string, mime: string, lang: string, used?: Used, /** who is asked beside it when it is late */ other: Slot = s): Promise<string> {
  const began = Date.now(); let mute = 0
  // «nothing was said» is believed only when both models say so: an empty answer must not win over the words the other one is still writing
  const text = await first([s, other, s].map((x) => async (signal: AbortSignal) => {
    if (mute > 1) throw new Error(MUTE)
    const t = await once(x, prompt, audio, mime, lang, signal, used, other !== s)
    if (!t && other !== s) { mute++; throw new Error(MUTE) }
    return t
  }), Math.min(12_000, Math.max(2500, usual * 2.5))).catch((e) => { if (mute > 1) return ''; throw e })
  usual = usual * 0.7 + (Date.now() - began) * 0.3
  return text
}
const MUTE = 'no words'
/** Whisper keeps 223 tokens of what it is told, and Persian takes nearly one for each letter: more is refused by some services and answered with nothing by others */
const ROOM = 150
/** the beginning (subject and names) and the end (the words just before) of what is told, cut at spaces */
export const brief = (all: string, room: number) => (all.length <= room ? all : `${all.slice(0, room * 0.6).replace(/\S*$/, '').trim()}\n${all.slice(-room * 0.4).replace(/^\S*/, '').trim()}`)
/** what Whisper writes when it hears only noise */
export const noise = (text: string) => /^[\[(♪\s]*(موسیقی|موزیک|زیرنویس.{0,40}|ترجمه و زیرنویس.{0,40}|(با )?تشکر از (تماشای|توجه) شما)[\])♪\s.!]*$/.test(text)
/** what a speech model is told: these take no orders, only words in the manner of the answer. Without them Persian came back in Latin letters. */
const MANNER = 'گفتار فارسی است و با خط فارسی نوشته می‌شود؛ عددها با رقم.'
/** Persian speech written down in Latin letters; a few English terms in a Persian sentence, or alone, are not */
export const foreign = (text: string) => !/[\u0600-\u06FF]/.test(text) && (text.match(/[A-Za-zÀ-ɏ]{2,}/g) ?? []).length >= 4
/** a short piece with no Persian letter but ordinary Latin words («Aloh ndarolohzudrambo»): worth asking the other model; codes like WPS are not */
export const doubtful = (text: string) => !/[\u0600-\u06FF]/.test(text) && /[a-zà-ɏ]{4,}/.test(text)
async function once(s: Slot, prompt: string, audio: string, mime: string, lang: string, stop: AbortSignal, used?: Used, /** another model can be asked instead */ picky = false): Promise<string> {
  const mp3 = /mp3|mpeg/.test(mime)
  if (/whisper|transcribe/i.test(s.model)) {
    const about = brief((/<context>([\s\S]*)<\/context>/.exec(prompt)?.[1] ?? '').trim(), /whisper/i.test(s.model) ? ROOM : 400)
    for (let told = lang === 'fa'; ; told = false) {
      const form = new FormData(); form.append('file', new Blob([Uint8Array.from(atob(audio), (c) => c.charCodeAt(0))], { type: mime }), mp3 ? 'voice.mp3' : 'voice.wav'); form.append('model', s.model); form.append('language', lang); form.append('response_format', 'json')
      if (told) form.append('prompt', `${MANNER}${about ? `\n${about}` : ''}`)
      const { 'Content-Type': _, ...h } = headers(s), res = await fetch(`${s.base}/audio/transcriptions`, { method: 'POST', signal: AbortSignal.any([stop, AbortSignal.timeout(40_000)]), headers: h, body: form })
      if (!res.ok) { await res.body?.cancel(); if (told && ![401, 402, 403, 429].includes(res.status)) continue; throw new Error(`provider ${res.status}`) }
      const d = await res.json(), text = String(d?.text ?? '').replace(MANNER, '').trim(); await used?.(s.model, ...tokens(d))
      // where nothing is said these models repeat what they were told
      const none = !text || (about && text === about) || noise(text)
      // or nothing at all, because of what they were told: once more without it
      if (none && told) continue
      if (none) return ''
      if (picky && lang === 'fa' && (foreign(text) || doubtful(text))) throw new Error('wrong script')
      return text
    }
  }
  return await talk(s, [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'input_audio', input_audio: { data: audio, format: mp3 ? 'mp3' : 'wav' } }] }], { json: false, temperature: 0, ms: 40_000, signal: stop }, used).catch((e) => { if (e instanceof Error && e.message === 'empty_answer') return ''; throw e })
}
