// Execution assistant — optional wording layer. The numbers are computed by the app's engines and arrive here already inside `answer`;
// the model may only re-phrase it for a manager. If the rewritten text drops or invents any number, the original answer is returned unchanged.
//
//   EX_AI_BASE_URL | MISSION_AI_BASE_URL   OpenAI-compatible endpoint (e.g. https://api.openai.com/v1 or an on-premise server)
//   EX_AI_API_KEY  | MISSION_AI_API_KEY    key kept server-side only
//   EX_AI_MODEL    | MISSION_AI_MODEL
//
// Tasks price_sort and price_surcharge (pricing.ts) sort the rows of a price list: only their words, unit and chapter are sent, and every
// answer is a proposal a person accepts in the app. They need the right to link the rows of the project.
//
// Security: the caller's JWT is required; no service-role key is used; nothing but the question and the already-computed answer is sent out
// (no tables, no contract documents). Without configuration the function answers { available:false } and the client keeps the rule-based text.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { aiFor, limitOf, loose } from './ai.ts'
import { ask as price } from './pricing.ts'
import { meter } from './usage.ts'

meter('ex-assistant')

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })
const env = (...k: string[]) => k.map((x) => Deno.env.get(x)).find((v) => !!v) ?? ''
const digits = (s: string) => (s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).match(/\d+(?:[.,٫]\d+)?/g) ?? []).map((x) => x.replace('٫', '.').replace(',', '.')).sort()

/** the settings from before the server had its own models: an OpenAI-compatible address, else Gemini */
async function earlier(system: string, user: string, o: { base: string; key: string; model: string }): Promise<Record<string, unknown>> {
  const open = !!(o.base && o.key && o.model), gemini = env('IM_AI_MODEL', 'MISSION_AI_MODEL', 'GEMINI_MODEL') || 'gemini-3.6-flash'
  const res = open
    ? await fetch(`${o.base.replace(/\/$/, '')}/chat/completions`, { method: 'POST', signal: AbortSignal.timeout(55000), headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${o.key}` }, body: JSON.stringify({ model: o.model, temperature: 0, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) })
    : await fetch(`${(env('GEMINI_BASE_URL') || 'https://generativelanguage.googleapis.com').replace(/\/$/, '')}/v1beta/models/${gemini}:generateContent`, { method: 'POST', signal: AbortSignal.timeout(55000), headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env('GEMINI_API_KEY') }, body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0, thinkingConfig: /gemini-2/.test(gemini) ? { thinkingBudget: 0 } : { thinkingLevel: 'low' } } }) })
  if (!res.ok) throw new Error(`provider ${res.status}`)
  const d = await res.json()
  return loose(open ? d?.choices?.[0]?.message?.content ?? '{}' : d?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '{}')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  const auth = req.headers.get('Authorization') ?? ''
  const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } } })
  const { data: u } = await sb.auth.getUser()
  if (!u?.user) return json({ error: 'unauthorized' }, 401)
  let body: { task?: string; question?: string; answer?: string; project?: string } & Record<string, unknown>
  try { body = await req.json() } catch { return json({ error: 'bad_request' }, 400) }
  const base = env('EX_AI_BASE_URL', 'MISSION_AI_BASE_URL'), key = env('EX_AI_API_KEY', 'MISSION_AI_API_KEY'), model = env('EX_AI_MODEL', 'MISSION_AI_MODEL')
  const ai = await aiFor('execution', u.user.id)
  const sorts = body.task === 'price_sort' || body.task === 'price_surcharge' || body.task === 'price_ping'
  if (ai.state === 'off' || (ai.state === 'none' && (!base || !key || !model) && !(sorts && env('GEMINI_API_KEY')))) return json({ available: false })
  if (body.task === 'ping' || body.task === 'price_ping') return json({ available: true })
  if (sorts) {
    if ((await sb.rpc('sec_session_ok')).data !== true) return json({ error: 'second_step_required' }, 403)
    const may = await Promise.all([sb.rpc('ex_can_configure', { p_project: body.project ?? null }), sb.rpc('ex_allows', { p_project: body.project ?? null, p_action: 'edit_activities' })])
    if (!may.some((x) => x.data === true)) return json({ error: 'not_allowed' }, 403)
    const q = price(body.task ?? '', body); if (!q) return json({ error: 'bad_request' }, 400)
    try {
      let got: Record<string, unknown>
      if (ai.state === 'own') got = await ai.json(body.task === 'price_sort' ? 'light' : 'strong', q.system, q.user, 0)
      else got = await earlier(q.system, q.user, { base, key, model })
      return json({ available: true, result: q.read(got) })
    } catch (e) { const why = e instanceof Error ? e.message : 'error'; console.error('ex-assistant', body.task, why); return json({ available: false, error: limitOf(e) ?? (/\b429\b/.test(why) ? 'quota' : 'provider_error') }) }
  }
  const question = String(body.question ?? '').slice(0, 500), answer = String(body.answer ?? '').slice(0, 3000)
  if (!answer) return json({ error: 'bad_request' }, 400)
  const RULES = 'You rewrite an already-computed answer for a senior project manager, in clear concise Persian. Rules: keep EVERY number, date and name exactly as given; add no number, fact, cause or recommendation that is not in the answer; keep warnings and assumptions; if the answer says a definite reply is not possible, keep saying so. Output only the rewritten text.', ask = `پرسش: ${question}\n\nپاسخ محاسبه‌شده:\n${answer}`
  try {
    const r = ai.state === 'own' ? null : await fetch(`${base.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, temperature: 0.2, messages: [
        { role: 'system', content: RULES },
        { role: 'user', content: ask },
      ] }),
    })
    if (r && !r.ok) return json({ available: true, text: answer, rewritten: false })
    const text = r ? String((await r.json())?.choices?.[0]?.message?.content ?? '').trim() : (await ai.text('light', RULES, ask, { json: false })).text
    const a = digits(answer), b = digits(text)
    const same = a.length === b.length && a.every((x, i) => x === b[i])
    return json({ available: true, text: same && text ? text : answer, rewritten: same && !!text })
  } catch { return json({ available: true, text: answer, rewritten: false }) }
})
