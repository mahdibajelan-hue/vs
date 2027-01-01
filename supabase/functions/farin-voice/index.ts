// The spoken answer of the managers' assistant: text to Farin's own voice (the container farin-tts beside the database, deploy/server/voice-out.sh). Members of
// the assistant only. The text goes to no outside service and is not kept or logged. Without the container the function says { available: false } and
// the app uses a voice that works inside the device, when it has one. raw is the sentence as it is written, read by the container itself
// (deploy/server/voice-out/reading.py); text is the same in words, for a container that is older than that.
import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })
const TTS = Deno.env.get('FARIN_TTS_URL') || 'http://farin-tts:8080'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const auth = req.headers.get('Authorization') ?? ''
  if (!auth || req.headers.get('x-view-as')) return json({ error: 'not_allowed' }, 403)
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const { data: u } = await sb.auth.getUser()
  if (!u?.user) return json({ error: 'unauthorized' }, 401)
  const [step, me] = await Promise.all([sb.rpc('sec_session_ok'), sb.rpc('asst_me')])
  if (step.data !== true) return json({ error: 'second_step_required' }, 403)
  if (!me.data) return json({ error: 'not_member' }, 403)
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  try {
    if (b.look === true) { const r = await fetch(`${TTS}/health`, { signal: AbortSignal.timeout(4000) }), v = (await r.json()).voices; return json({ available: Array.isArray(v) && v.length > 0, voices: v ?? [] }) }
    const text = String(b.text ?? '').trim().slice(0, 1500); if (!text) return json({ error: 'bad_request' }, 400)
    const num = (k: string) => (Number.isFinite(Number(b[k])) && b[k] != null ? Number(b[k]) : undefined)
    const r = await fetch(`${TTS}/say`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30_000), body: JSON.stringify({ text, raw: String(b.raw ?? '').trim().slice(0, 1500) || undefined, voice: String(b.voice ?? '').slice(0, 20), speed: num('speed'), pitch: num('pitch'), tone: num('tone'), rhythm: num('rhythm'), pause: num('pause') }) })
    if (!r.ok) return json({ available: false, error: r.status === 503 ? 'busy' : 'voice' })
    // mp3; named as plain bytes because the app's client reads any other kind as text
    return new Response(r.body, { headers: { ...CORS, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' } })
  } catch { return json({ available: false }) }
})
