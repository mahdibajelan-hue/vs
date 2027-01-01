// The nightly record of every project: the figures of the day, counted by the server with the code of the report pages (engine.js beside this
// file, built from src/server/night by GitHub and put here by auto-update.sh). A person need not open any page for the day to be kept.
//
//   { action: 'tick' }              the server's timer (header x-cron-secret): the projects with no record today, one after another, for ~40 s
//   { action: 'now', project }      a system admin: this project now
// A tick with no project left fills the assistant's library and reads the words of some files.
// Needs assistant/001 and 003. Reads and writes with the service key; answers with numbers of projects only, never with figures.
import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })
type Night = { state: string; note: string | null; index: number | null; ms: number }
type Engine = { record: (project: string) => Promise<Night>; readFiles?: (until: number) => Promise<Record<string, number>> }
const tehran = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(new Date())
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const url = Deno.env.get('SUPABASE_URL')!, key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, secret = Deno.env.get('IM_CRON_SECRET')
  const body = await req.json().catch(() => ({})) as { action?: string; project?: string }
  const db = createClient(url, key, { auth: { persistSession: false } })
  const cron = !!secret && req.headers.get('x-cron-secret') === secret
  let only: string[] | null = null
  if (!cron) {
    const auth = req.headers.get('Authorization') ?? ''
    if (!auth || req.headers.get('x-view-as')) return json({ error: 'not_allowed' }, 403)
    const mine = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
    const { data } = await mine.rpc('is_admin_user')
    if (data !== true) return json({ error: 'not_allowed' }, 403)
    if (body.action !== 'now' || !UUID.test(body.project ?? '')) return json({ error: 'bad_request' }, 400)
    only = [body.project!]
  }
  const t = Date.now(), done: Record<string, number> = {}
  let engine: Engine | null = null, last: Night | null = null
  // the engine reads its address and key when it is loaded: they are set first
  const load = async () => {
    ;(globalThis as Record<string, unknown>).__FARIN_CONFIG__ = { supabaseUrl: url, supabaseAnonKey: key }
    return await import('./engine.js').catch((x) => { console.error('farin-night engine:', x); return null }) as Engine | null
  }
  while (Date.now() - t < 40_000) {
    const { data, error } = await db.rpc('asst_night_next', { p_limit: 1, p_only: only })
    if (error) return json({ error: 'night_list_failed' }, 500)
    const project = (data as string[] | null)?.[0]
    if (!project) break
    if (!engine) {
      const e = await load()
      if (!e?.record) { // not built or not copied yet: the day is left untouched, and the next tick finds it
        await db.from('asst_nights').delete().eq('project_id', project).eq('day', tehran()).eq('state', 'running')
        return json({ error: 'engine_missing' }, 503)
      }
      engine = e
    }
    const n = await engine.record(project)
    await db.from('asst_nights').update({ state: n.state, note: n.note, ended_at: new Date().toISOString() }).eq('project_id', project).eq('day', tehran())
    done[n.state] = (done[n.state] ?? 0) + 1; last = n
  }
  // the assistant's library, in the time that is left once every project has its record: the records' words, then files one by one (assistant/003)
  let files: Record<string, number> | null = null
  if (!only && !Object.keys(done).length) {
    const { error } = await db.rpc('asst_library_fill')
    if (!error) { engine ??= await load(); files = await engine?.readFiles?.(t + 40_000).catch(() => null) ?? null }
  }
  return json({ done, ...(files && Object.keys(files).length ? { files } : {}), ...(only ? { state: last?.state ?? 'already', note: last?.note ?? null } : {}) })
})
