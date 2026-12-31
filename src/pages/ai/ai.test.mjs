import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { plan, probe, safeText, verdict } from '../../../supabase/functions/ai-status/plan.ts'
import { readUsage } from '../../../supabase/functions/cor-ai/usage.ts'

const of = (o) => plan((n) => o[n]), by = (p) => Object.fromEntries(p.routes.map((r) => [r.id, r]))
// only Gemini: everything but the assistant of execution
let p = of({ GEMINI_API_KEY: 'k' }), r = by(p)
assert.ok(r.letters.ready && r.missions.ready && r.competency.ready && !r.execution.ready); assert.equal(r.letters.host, 'generativelanguage.googleapis.com')
// a second service whose address and key are set but not the switch is not used by the letters
p = of({ GEMINI_API_KEY: 'k', IM_AI_BASE_URL: 'https://ai.example.ir/v1', IM_AI_API_KEY: 'x' }); r = by(p)
assert.equal(r.letters.provider, 'gemini'); assert.deepEqual(p.idle, ['IM_AI_API_KEY', 'IM_AI_BASE_URL'])
// with the switch of missions everything goes there but the competency
p = of({ GEMINI_API_KEY: 'k', MISSION_AI_PROVIDER: 'openai', MISSION_AI_BASE_URL: 'https://ai.example.ir/v1/', MISSION_AI_API_KEY: 'x', MISSION_AI_MODEL: 'm' }); r = by(p)
for (const k of ['letters', 'review', 'issues', 'missions', 'reports', 'execution']) assert.equal(`${r[k].host} ${r[k].model} ${r[k].ready}`, 'ai.example.ir m true')
assert.equal(r.competency.provider, 'gemini'); assert.deepEqual(p.idle, [])
assert.equal(probe(r.letters.target).url, 'https://ai.example.ir/v1/chat/completions')
// the answer of a service in one word
assert.deepEqual([[200, ''], [0, ''], [400, 'User location is not supported for the API use'], [429, 'You exceeded your current quota'], [402, ''], [429, 'slow down'], [401, ''], [400, 'API key not valid'], [404, 'model x not found']].map(([a, b]) => verdict(a, b)), ['ok', 'network', 'region', 'credit', 'credit', 'busy', 'key', 'key', 'model'])
assert.ok(!safeText('bad key secret-abc and AIzaSyA1234567890123456789012345678', 'secret-abc').match(/secret|AIza/))
// counting
assert.deepEqual(readUsage('https://g/v1beta/models/gemini-x:generateContent', '{}', { usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2, thoughtsTokenCount: 3 } }), { model: 'gemini-x', tin: 5, tout: 5 })
assert.deepEqual(readUsage('https://a/v1/chat/completions', '{"model":"m"}', { usage: { prompt_tokens: 7, completion_tokens: 1 } }), { model: 'm', tin: 7, tout: 1 })
// models of their own: light work to the cheap one, hard work to the strong one with the cheap one behind it; the admin's choice wins
import { brief, doubtful, first, foreign, hear, loose, noise, order, slot, talk } from '../../../supabase/functions/cor-ai/ai.ts'
const L = { AI_LIGHT_BASE_URL: 'https://a.ir/g/L/x/v1/', AI_LIGHT_API_KEY: 'l', AI_LIGHT_MODEL: 'flash-lite', AI_LIGHT_AUTH: 'apikey' }, S = { AI_STRONG_BASE_URL: 'https://a.ir/g/S/y/v1/chat/completions', AI_STRONG_API_KEY: 's', AI_STRONG_MODEL: 'flash' }
const ids = (o, need, use = 'auto') => order((n) => o[n], need, use).map((x) => x.id).join()
assert.deepEqual([ids({ ...L, ...S }, 'light'), ids({ ...L, ...S }, 'strong'), ids(L, 'strong'), ids(S, 'light'), ids({ ...L, ...S }, 'strong', 'light'), ids({ ...L, ...S }, 'light', 'strong'), ids(L, 'light', 'off'), ids({}, 'light')], ['light', 'strong,light', 'light', 'strong', 'light', 'strong,light', '', ''])
assert.equal(slot((n) => S[n], 'strong').base, 'https://a.ir/g/S/y/v1'); assert.equal(slot((n) => ({ ...L, AI_LIGHT_MODEL: '' })[n], 'light'), null)
p = plan((n) => ({ GEMINI_API_KEY: 'k', ...L, ...S })[n], { missions: 'light', issues: 'off' }); r = by(p)
assert.deepEqual([r.letters.via, r.missions.via, r.issues.ready, r.competency.via, r.reports.model], [['light', 'strong'], ['light'], false, ['strong'], 'flash-lite']); assert.deepEqual([p.models.length, p.idle], [2, []])
assert.equal(by(plan((n) => ({ GEMINI_API_KEY: 'k' })[n], { letters: 'off' })).letters.ready, false)
assert.equal(probe(p.models[0].target).init.headers.Authorization, 'apikey l')
// a model that refuses the JSON switch is asked once more without it; what it thinks aloud is left out; a busy one is asked again
const real = globalThis.fetch, seen = []; let answers = []
globalThis.fetch = async (u, i) => { seen.push([u, i]); const [c, t] = answers.shift(); return new Response(JSON.stringify({ choices: [{ message: { content: t } }] }), { status: c }) }
const l = slot((n) => L[n], 'light'), o = { json: true, temperature: 0.2, ms: 1000 }
answers = [[400, ''], [200, '<think>a {b}</think>```json\n{"x":1}\n```']]; assert.deepEqual(loose(await talk(l, [], o)), { x: 1 }); assert.ok(seen[0][1].body.includes('response_format') && !seen[1][1].body.includes('response_format') && seen[1][0] === 'https://a.ir/g/L/x/v1/chat/completions')
answers = [[429, ''], [200, 'x']]; assert.equal(await talk(l, [], o), 'x'); answers = [[402, '']]; await assert.rejects(talk(l, [], o), /402/)
const s2 = { ...l, model: 'Gemini-3.8-Flash' }; answers = [[400, ''], [200, '{}']]; await talk(s2, [], o); assert.ok(seen.at(-2)[1].body.includes('reasoning_effort') && !seen.at(-1)[1].body.includes('reasoning_effort') && seen.at(-1)[1].body.includes('response_format'))
answers = [[200, 'سلام']]; assert.equal(await hear(l, 'p', 'AAAA', 'audio/wav', 'fa'), 'سلام'); assert.ok(seen.at(-1)[1].body.includes('"format":"wav"')); globalThis.fetch = real
{ // a model made for speech: told to write Persian, its words in Latin letters are not taken when another model hears, and what it used is counted
  const sent = [], spent = [], g = { base: 'https://a/v1', key: 'k', auth: 'Bearer', model: 'GPT-4o-Transcribe', id: 'voice' }; let say = [{ text: 'امروز بازدید شد', usage: { input_tokens: 60, output_tokens: 9, total_tokens: 69 } }], codes = []
  globalThis.fetch = async (u, o) => { sent.push([u, o.body]); const c = codes.shift() ?? 200; return new Response(JSON.stringify(u.includes('/audio/') ? (say.length > 1 ? say.shift() : say[0]) : { choices: [{ message: { content: 'از جمنای' } }] }), { status: c }) }
  const used = async (...x) => { spent.push(x) }
  assert.equal(await hear(g, 'x<context>نام‌ها: اکبرآباد</context>', 'AAAA', 'audio/mp3', 'fa', used), 'امروز بازدید شد'); assert.deepEqual(spent, [['GPT-4o-Transcribe', 60, 9]]); assert.match(sent[0][1].get('prompt'), /خط فارسی[\s\S]*اکبرآباد/); assert.equal(sent[0][1].get('language'), 'fa')
  codes = [400]; assert.equal(await hear(g, 'x', 'AAAA', 'audio/mp3', 'fa'), 'امروز بازدید شد'); assert.equal(sent.at(-1)[1].get('prompt'), null)
  say = [{ text: 'Emrhu na zistorta gwia fes ar gosbid' }]; assert.equal(await hear(g, 'x', 'AAAA', 'audio/mp3', 'fa', undefined, l), 'از جمنای'); assert.match(await hear(g, 'x', 'AAAA', 'audio/mp3', 'fa'), /^Emrhu/)
  say = [{ text: '"Aloh" ndarolohzudrambo' }]; assert.equal(await hear(g, 'x', 'AAAA', 'audio/mp3', 'fa', undefined, l), 'از جمنای'); assert.equal(doubtful('WPS PQR'), false); assert.equal(doubtful('خط HDPE plus'), false)
  { // nothing written because of what it was told: asked again without it; nothing from one model does not win over the words of the other
    say = [{ text: '' }, { text: 'امروز بازدید شد' }]; sent.length = 0; assert.equal(await hear(g, 'x<context>نام</context>', 'AAAA', 'audio/mp3', 'fa'), 'امروز بازدید شد'); assert.deepEqual(sent.map((s) => !!s[1].get('prompt')), [true, false])
    say = [{ text: '' }]; assert.equal(await hear(g, 'x', 'AAAA', 'audio/mp3', 'fa', undefined, l), 'از جمنای')
    say = [{ text: '' }, { text: 'موسیقی' }]; assert.equal(await hear(g, 'x', 'AAAA', 'audio/mp3', 'fa'), '')
    const w = { ...g, model: 'Whisper-Large-V3-Turbo' }; sent.length = 0; say = [{ text: 'الف' }]; await hear(w, `x<context>موضوع: لوله ${'کلمه '.repeat(300)}پایان</context>`, 'AAAA', 'audio/mp3', 'fa'); const told = sent[0][1].get('prompt'); assert.ok(told.length < 220 && /موضوع: لوله/.test(told) && told.endsWith('پایان'))
    assert.equal(brief('کوتاه', 50), 'کوتاه'); assert.equal(noise('موسیقی محیط کارگاه'), false) }
  assert.equal(foreign('HDPE PIPE'), false); assert.equal(foreign('جوش WPS PQR ASME API'), false); globalThis.fetch = real
}
assert.deepEqual(loose('Here: {"a":2} ok'), { a: 2 })
// the tokens a model thought with are paid as output; 2.5 Flash is told not to; the reason of a refusal reaches the person
// a request that hangs is overtaken by a second one and broken off; a quick one is alone; a failed one is followed at once
{ const cut = [], w = (ms, x, bad) => (stop) => new Promise((ok, no) => { let fin = false; const t = setTimeout(() => { fin = true; if (bad) no(new Error(x)); else ok(x) }, ms); stop.addEventListener('abort', () => { if (fin) return; clearTimeout(t); cut.push(x); no(new Error('cut')) }) })
  assert.equal(await first([w(5, 'a'), w(1, 'b')], 200), 'a'); assert.equal(await first([w(2000, 'c'), w(10, 'd')], 30), 'd'); assert.deepEqual(cut, ['c'])
  const t = Date.now(); assert.equal(await first([w(5, 'x', true), w(5, 'e')], 3000), 'e'); assert.ok(Date.now() - t < 1000); await assert.rejects(first([w(1, 'x', true), w(1, 'y', true)], 20), /x \| y/) }
import { limitOf, quiet, tokens } from '../../../supabase/functions/cor-ai/ai.ts'
import { modelKey, readNumber, toman } from './aiCost.ts'
assert.deepEqual([tokens({ usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 40 } }), tokens({ usage: { prompt_tokens: 10, completion_tokens: 5 } }), tokens(null)], [[10, 30], [10, 5], [0, 0]])
assert.deepEqual([quiet('Gemini-2.5-Flash'), quiet('Gemini-2.5-Flash', true), quiet('Gemini-2.5-Flash-lite'), quiet('Gemini-3.8-Flash')], [{ reasoning_effort: 'none' }, {}, {}, { reasoning_effort: 'low' }]); assert.deepEqual([limitOf(new Error('limit_person')), limitOf(new Error('x')), limitOf('limit_person')], ['limit_person', null, null])
assert.deepEqual(['google/gemini-2.5-flash', 'Gemini-2.5-Flash', 'Google: Gemini 2.5 Flash'].map(modelKey), Array(3).fill('gemini25flash')); assert.deepEqual([readNumber('۵۰۰٬۰۰۰'), readNumber('1,365'), readNumber('الف'), readNumber('')], [500000, 1365, null, null]); assert.equal(toman(5000000), '۵۰۰٬۰۰۰')
// one and the same counter beside every function that calls a model
const f = (n) => readFileSync(new URL(`../../../supabase/functions/${n}`, import.meta.url), 'utf8'), one = f('cor-ai/usage.ts')
for (const n of ['im-ai', 'bd-ai', 'cor-ai', 'rp-narrate', 'ex-assistant', 'mission-ai', 'office-voice', 'wq-ai', 'comp-gemini-analysis', 'comp-candidate-ai-analysis', 'personality-gemini-analysis']) { assert.equal(f(`${n}/usage.ts`), one); assert.equal(f(`${n}/ai.ts`), f('cor-ai/ai.ts')); assert.ok(f(`${n}/index.ts`).includes('await aiFor('), n); assert.ok(f(`${n}/index.ts`).includes(`meter('${n}')`), n) }
assert.equal(f('ai-status/ai.ts'), f('cor-ai/ai.ts'))
