// «هوش مصنوعی» of the administration: which service each part uses, and a live try of each one. For the system admin only.
// The keys never leave the server: the answer says only whether one is set. Tasks: look · test
import { createClient } from 'npm:@supabase/supabase-js@2'
import { plan, probe, safeText, verdict, type Target } from './plan.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })
const same = (t: Target) => [t.provider, t.base, t.key, t.model].join('\n')

async function run(t: Target) {
  const p = probe(t), began = Date.now()
  let status = 0, text = ''
  try { const r = await fetch(p.url, { ...p.init, signal: AbortSignal.timeout(25000) }); status = r.status; text = await r.text() } catch (e) { text = e instanceof Error ? e.name : 'error' }
  return { verdict: verdict(status, text), status, ms: Date.now() - began, detail: status >= 200 && status < 300 ? '' : safeText(text, t.key) }
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    const auth = req.headers.get('Authorization'); if (!auth) return json({ error: 'unauthorized' }, 401)
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
    const { data: u, error } = await sb.auth.getUser(); if (error || !u.user) return json({ error: 'unauthorized' }, 401)
    if ((await sb.rpc('sec_session_ok')).data !== true || (await sb.rpc('is_admin_user')).data !== true) return json({ error: 'not_allowed' }, 403)
    const { task } = (await req.json()) as { task?: string }
    const p = plan((n) => Deno.env.get(n)), routes = p.routes.map(({ target: _, ...r }) => r)
    if (task === 'look') return json({ routes, idle: p.idle })
    if (task !== 'test') return json({ error: 'unknown_task' }, 400)
    // parts on the same service, key and model are tried once
    const one = new Map(p.routes.filter((r) => r.ready).map((r) => [same(r.target), r.target]))
    const done = new Map(await Promise.all([...one].map(async ([k, t]) => [k, await run(t)] as const)))
    return json({ routes, idle: p.idle, tests: Object.fromEntries(p.routes.filter((r) => r.ready).map((r) => [r.id, done.get(same(r.target))])) })
  } catch (e) { console.error('ai-status', e instanceof Error ? e.name : 'error'); return json({ error: 'failed' }, 500) }
})
