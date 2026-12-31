// «هوش مصنوعی» of the administration: which service each part uses, and a live try of each one. For the system admin only.
// The keys never leave the server: the answer says only whether one is set. Tasks: look · test · voices (which models can hear) · voice (one of them writes down a recording)
import { createClient } from 'npm:@supabase/supabase-js@2'
import { ears, hear, type Use } from './ai.ts'
import { plan, probe, safeText, verdict, type Target } from './plan.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })
const same = (t: Target) => [t.provider, t.base, t.key, t.model].join('\n')
/** the admin's choices, as the functions read them */
async function choices(): Promise<Record<string, Use>> { const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } }), { data } = await db.rpc('ai_choices'); return (data ?? {}) as Record<string, Use> }

async function run(t: Target) {
  const p = probe(t), began = Date.now()
  let status = 0, text = ''
  try { const r = await fetch(p.url, { ...p.init, signal: AbortSignal.timeout(25000) }); status = r.status; text = await r.text() } catch (e) { text = e instanceof Error ? e.name : 'error' }
  return { verdict: verdict(status, text), status, ms: Date.now() - began, detail: status >= 200 && status < 300 ? '' : safeText(text, t.key) }
}
/** can the model that writes down speech take a sound at all? One second of silence is sent to it */
async function listen() {
  const s = ears((n) => Deno.env.get(n)); if (!s) return null
  const wav = new Uint8Array(44 + 32000), v = new DataView(wav.buffer), put = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))), began = Date.now()
  put(0, 'RIFF'); v.setUint32(4, 36 + 32000, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); put(36, 'data'); v.setUint32(40, 32000, true)
  let b = ''; for (let i = 0; i < wav.length; i += 8192) b += String.fromCharCode(...wav.subarray(i, i + 8192))
  try { await hear(s, 'Transcribe the speech in this recording. If there is none, answer with a single dash.', btoa(b), 'audio/wav', 'fa'); return { verdict: 'ok' as const, status: 200, ms: Date.now() - began, detail: s.model } }
  catch (e) { const status = Number(/provider (\d+)/.exec(e instanceof Error ? e.message : '')?.[1] ?? 0); return { verdict: verdict(status, ''), status, ms: Date.now() - began, detail: s.model } }
}
/** names of the models at the speech model's address that may write down speech; the service's own list, or the usual names when it gives none */
const USUAL = ['Whisper-Large-V3', 'GPT-4o-Transcribe', 'GPT-4o-Mini-Transcribe', 'Gemini-2.5-Flash', 'Gemini-3-Flash', 'Gemini-3.5-Flash-Lite']
async function voices(): Promise<{ now: string; names: string[] } | null> {
  const s = ears((n) => Deno.env.get(n)); if (!s) return null
  let names: string[] = []
  try { const r = await fetch(`${s.base}/models`, { headers: { Authorization: `${s.auth} ${s.key}` }, signal: AbortSignal.timeout(12_000) }); if (r.ok) names = ((await r.json())?.data ?? []).map((m: { id?: unknown }) => String(m?.id ?? '')) ; else await r.body?.cancel() } catch { /* the usual names */ }
  names = names.filter((n) => /^[\w.:/@+-]{2,80}$/.test(n) && /whisper|transcribe|gemini.*(flash|pro)|audio/i.test(n) && !/image|tts|embed|live|translate/i.test(n))
  return { now: s.model, names: [...new Set([s.model, ...(names.length > 1 ? names : USUAL)])].slice(0, 12) }
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    const auth = req.headers.get('Authorization'); if (!auth) return json({ error: 'unauthorized' }, 401)
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
    const { data: u, error } = await sb.auth.getUser(); if (error || !u.user) return json({ error: 'unauthorized' }, 401)
    if ((await sb.rpc('sec_session_ok')).data !== true || (await sb.rpc('is_admin_user')).data !== true) return json({ error: 'not_allowed' }, 403)
    const { task, model, audio, mime } = (await req.json()) as { task?: string; model?: string; audio?: string; mime?: string }
    if (task === 'voices') return json((await voices()) ?? { now: null, names: [] })
    if (task === 'voice') {
      const s = ears((n) => Deno.env.get(n)), known = await voices()
      if (!s || !model || !known?.names.includes(model)) return json({ error: 'unknown_model' }, 400)
      if (!audio || audio.length > 1_500_000 || !/^audio\/(mp3|wav)$/.test(mime ?? '')) return json({ error: 'bad_audio' }, 400)
      const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } }), began = Date.now()
      try {
        const text = await hear({ ...s, model }, 'Transcribe this audio recording exactly as spoken. The language is Persian (Farsi). Return ONLY the transcript text.', audio, mime!, 'fa', async (m, tin, tout) => { await db.rpc('ai_spend', { p_user: u.user.id, p_model: m, p_in: tin, p_out: tout, p_part: 'voice' }) })
        return json({ text, ms: Date.now() - began })
      } catch (e) { return json({ failed: Number(/provider (\d+)/.exec(e instanceof Error ? e.message : '')?.[1] ?? 0), ms: Date.now() - began }) }
    }
    const p = plan((n) => Deno.env.get(n), await choices()), routes = p.routes.map(({ target: _, ...r }) => r), models = p.models.map(({ target: _, ...m }) => m)
    if (task === 'look') return json({ routes, models, idle: p.idle })
    if (task !== 'test') return json({ error: 'unknown_task' }, 400)
    // parts on the same service, key and model are tried once
    // (a model that only turns speech into words is not asked a question)
    const all = [...p.models.filter((m) => !/whisper|transcribe/i.test(m.model)), ...p.routes.filter((r) => r.ready && !r.via.length)], one = new Map(all.map((r) => [same(r.target), r.target]))
    const [heard, tried] = await Promise.all([listen(), Promise.all([...one].map(async ([k, t]) => [k, await run(t)] as const))]), done = new Map(tried)
    return json({ routes, idle: p.idle, models, heard, tests: Object.fromEntries(all.map((r) => [r.id, done.get(same(r.target))])) })
  } catch (e) { console.error('ai-status', e instanceof Error ? e.name : 'error'); return json({ error: 'failed' }, 500) }
})
