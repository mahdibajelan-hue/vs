// Editor of the letters (correspondence) — same provider settings and rules as bd-ai and im-ai (gemini | any OpenAI-compatible endpoint).
//  * the caller's session is required, with the right to write letters of that project; the service key only counts the calls (usage.ts);
//  * the model sees only the words of the letter (for a reply also the letter that is answered), without e-mails, phone and card numbers; a confidential letter is refused;
//  * nothing is written: every answer is a proposal that the writer accepts or drops in the app;
//  * no provider or any failure → { available: false }, and the app goes on with its built-in rules.
// Tasks: ping · write (a whole letter from its subject and a few points) · proof (sentence by sentence) · rewrite (the whole text) · reply (from the received letter and the writer's points) · english
import { createClient } from 'npm:@supabase/supabase-js@2'
import { ask as build, mask, shape } from './clean.ts'
import { heat, system } from './prompts.ts'
import { aiFor, limitOf } from './ai.ts'
import { meter } from './usage.ts'

meter('cor-ai')

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })
type J = Record<string, unknown>
const env = (...k: string[]) => k.map((x) => Deno.env.get(x)).find((v) => !!v) ?? ''
const loose = (t: string) => JSON.parse(t.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()) as J

async function ask(system: string, user: string): Promise<J> {
  const openai = (env('IM_AI_PROVIDER', 'MISSION_AI_PROVIDER') || 'gemini').toLowerCase() === 'openai'
  for (let i = 1; ; i++) {
    const res = openai
      ? await fetch(`${(env('IM_AI_BASE_URL', 'MISSION_AI_BASE_URL') || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`, { method: 'POST', signal: AbortSignal.timeout(50000), headers: { 'Content-Type': 'application/json', ...(env('IM_AI_API_KEY', 'MISSION_AI_API_KEY') ? { Authorization: `Bearer ${env('IM_AI_API_KEY', 'MISSION_AI_API_KEY')}` } : {}) },
          body: JSON.stringify({ model: env('IM_AI_MODEL', 'MISSION_AI_MODEL') || 'gpt-4o-mini', temperature: 0.2, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: `${system}\nReturn ONLY a JSON object.` }, { role: 'user', content: user }] }) })
      : await fetch(`${(env('GEMINI_BASE_URL') || 'https://generativelanguage.googleapis.com').replace(/\/$/, '')}/v1beta/models/${env('IM_AI_MODEL', 'MISSION_AI_MODEL', 'GEMINI_MODEL') || 'gemini-3.6-flash'}:generateContent`, { method: 'POST', signal: AbortSignal.timeout(50000), headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env('GEMINI_API_KEY') },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }) })
    if (!res.ok) { if (i < 3 && (res.status === 429 || res.status === 503)) { await new Promise((r) => setTimeout(r, 700 * i)); continue } throw new Error(`provider ${res.status}`) }
    const d = await res.json()
    return loose(openai ? d?.choices?.[0]?.message?.content ?? '{}' : d?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '{}')
  }
}
const configured = () => ((env('IM_AI_PROVIDER', 'MISSION_AI_PROVIDER') || 'gemini').toLowerCase() === 'openai' ? !!env('IM_AI_BASE_URL', 'MISSION_AI_BASE_URL', 'IM_AI_API_KEY', 'MISSION_AI_API_KEY') : !!env('GEMINI_API_KEY'))

const TASKS = new Set(['write', 'rewrite', 'reply', 'proof', 'english'])
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    const auth = req.headers.get('Authorization'); if (!auth) return json({ error: 'unauthorized' }, 401)
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
    const { data: u, error } = await sb.auth.getUser(); if (error || !u.user) return json({ error: 'unauthorized' }, 401)
    if ((await sb.rpc('sec_session_ok')).data !== true) return json({ error: 'second_step_required' }, 403)
    const { task, project, secret, ...rest } = (await req.json()) as J & { task?: string; project?: string | null; secret?: boolean }
    const ai = await aiFor('letters', u.user.id), ready = ai.state === 'own' || (ai.state === 'none' && configured())
    if (task === 'ping') return json({ available: ready })
    if (!task || !TASKS.has(task)) return json({ error: 'unknown_task' }, 400)
    if ((await sb.rpc('cor_can', { p_project: project ?? null, p_what: 'write' })).data !== true) return json({ error: 'not_allowed' }, 403)
    if (secret) return json({ error: 'secret_letter' }, 403)
    const given = task === 'reply' ? rest.points : task === 'write' ? `${rest.subject ?? ''}\n${rest.points ?? ''}` : rest.body
    if (typeof given !== 'string' || !given.trim() || given.length > 12000) return json({ error: 'bad_text' }, 400)
    if (!ready) return json({ available: false })
    const asked = build(task, rest), m = mask(JSON.stringify(asked)), rules = system(task, asked, m.kept.length > 0)
    /** a foreign word slipped into a Persian letter: asked once more, only then */
    const strays = (t: unknown) => task !== 'english' && task !== 'proof' && (JSON.stringify(t ?? '').match(/[A-Za-z]{4,}/g) ?? []).some((w) => !m.text.toLowerCase().includes(w.toLowerCase()))
    const write = () => (ai.state === 'own' ? ai.json(task === 'proof' ? 'light' : 'strong', rules, m.text, heat(task, asked.tone)) : ask(rules, m.text))
    let answer = await write(); if (strays(answer.text)) answer = await write().catch(() => answer)
    return json({ available: true, result: shape(task, answer, m.kept) })
  } catch (e) { console.error('cor-ai', e instanceof Error ? e.message : 'error'); return json({ available: false, error: limitOf(e) ?? 'provider_error' }) }
})
