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
// one and the same counter beside every function that calls a model
const f = (n) => readFileSync(new URL(`../../../supabase/functions/${n}`, import.meta.url), 'utf8'), one = f('cor-ai/usage.ts')
for (const n of ['im-ai', 'bd-ai', 'cor-ai', 'rp-narrate', 'ex-assistant', 'mission-ai', 'comp-gemini-analysis', 'comp-candidate-ai-analysis', 'personality-gemini-analysis']) { assert.equal(f(`${n}/usage.ts`), one); assert.ok(f(`${n}/index.ts`).includes(`meter('${n}')`), n) }
