// Google Calendar ⇄ the executive's office (two-way).
//
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET   the OAuth client of the Google Cloud project — set on the server only, with
//                                           deploy/server/function-secret.sh (never in the database or the code)
//
// This function is exempt from the gateway's sign-in check (FUNCTIONS_NO_VERIFY_JWT) because Google's redirect carries no
// Farin token; every action below checks its caller itself.
//   GET  /office-gcal/callback?code&state   Google sends the executive back here after «Allow»: the code is exchanged for a
//                                           refresh token (kept in ofc_google, service only) and the browser goes back to Farin.
//   POST {action: start, returnUrl}         executive / admin: the Google sign-in address
//   POST {action: sync}                     a member (the app right after a meeting changes, or «همگام‌سازی اکنون»), or the
//                                           server's timer (x-cron-secret) every minute; one run at a time (ofc_gcal_try_lock)
//   POST {action: disconnect}               executive / admin: revoke and forget
// Sync: Farin meetings changed since the last push go to Google (insert / patch / delete, marked with their Farin id);
// then the calendar's changes are read with its sync token and applied by ofc_gcal_apply() — a moved or cancelled
// meeting follows Google, an event made in Google becomes a confirmed commitment in Farin. Changes made in Farin and not
// yet pushed win over Google's.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { applyPayload, authUrl, eventBody, expired, redirectUri, safeReturn, withParam, type GEvent, type MeetingRow } from './logic.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })
const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to } })
const CAL = 'https://www.googleapis.com/calendar/v3'

interface GoogleRow { refresh_token: string | null; access_token: string | null; access_expires: string | null; sync_token: string | null; calendar_id: string; last_sync_at: string | null; google_email: string | null }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const env = Deno.env.toObject()
  const clientId = env.GOOGLE_CLIENT_ID ?? '', secret = env.GOOGLE_CLIENT_SECRET ?? ''
  const db = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const url = new URL(req.url)

  // ------------------------------------------------------------------ Google's redirect
  if (req.method === 'GET' && url.pathname.endsWith('/callback')) {
    const state = url.searchParams.get('state') ?? '', code = url.searchParams.get('code') ?? ''
    const { data: st } = await db.from('ofc_oauth_states').select('user_id, return_url, created_at').eq('state', state).maybeSingle()
    if (!st) return new Response('این پیوند منقضی شده است؛ از تنظیمات دفتر در فرین دوباره «اتصال به Google Calendar» را بزنید.', { status: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    await db.from('ofc_oauth_states').delete().eq('state', state)
    const back = (k: string) => redirect(withParam(st.return_url as string, 'gcal', k))
    if (Date.now() - Date.parse(st.created_at as string) > 15 * 60_000) return back('expired')
    if (!code) return back(url.searchParams.get('error') === 'access_denied' ? 'denied' : 'error')
    const origin = new URL(st.return_url as string).origin
    const tr = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: clientId, client_secret: secret, redirect_uri: redirectUri(origin), grant_type: 'authorization_code' }),
    })
    const tok = await tr.json().catch(() => ({}))
    if (!tr.ok || !tok.refresh_token) { console.error('office-gcal token', tr.status, tok.error); return back('error') }
    // the calendar's name is its owner's address
    let email: string | null = null
    try {
      const r = await fetch(`${CAL}/calendars/primary/events?maxResults=1`, { headers: { Authorization: `Bearer ${tok.access_token}` } })
      email = ((await r.json()) as { summary?: string }).summary ?? null
    } catch { /* not needed */ }
    await db.from('ofc_google').upsert({
      id: 1, connected_by: st.user_id, google_email: email, calendar_id: 'primary', refresh_token: tok.refresh_token, access_token: tok.access_token,
      access_expires: new Date(Date.now() + (Number(tok.expires_in) || 3000) * 1000).toISOString(), sync_token: null, last_sync_at: null, last_error: null,
      connected_at: new Date().toISOString(),
    })
    // everything still ahead goes to Google on the first sync
    await db.rpc('ofc_gcal_reset')
    return back('ok')
  }

  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* empty */ }

  // ------------------------------------------------------------------ who is asking
  const cron = body.action === 'sync' && !!env.IM_CRON_SECRET && req.headers.get('x-cron-secret') === env.IM_CRON_SECRET
  let uid: string | null = null, role: string | null = null
  if (!cron) {
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '')
    if (!jwt) return json({ error: 'unauthorized' }, 401)
    const userDb = createClient(env.SUPABASE_URL!, env.SUPABASE_ANON_KEY!, { global: { headers: { Authorization: `Bearer ${jwt}` } } })
    const { data: u } = await userDb.auth.getUser(jwt)
    if (!u?.user) return json({ error: 'unauthorized' }, 401)
    if ((await userDb.rpc('sec_session_ok')).data !== true) return json({ error: 'second_step_required' }, 403)
    uid = u.user.id
    role = ((await userDb.rpc('ofc_role')).data as string | null) ?? null
    if (!role) return json({ error: 'not_office_member' }, 403)
  }
  if (!clientId || !secret) return json({ error: 'google_not_configured' }, 400)

  if (body.action === 'start') {
    if (role !== 'executive' && role !== 'admin') return json({ error: 'only_executive' }, 403)
    const ret = safeReturn(body.returnUrl)
    if (!ret) return json({ error: 'bad_return_url' }, 400)
    const state = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '')
    await db.from('ofc_oauth_states').delete().lt('created_at', new Date(Date.now() - 3600_000).toISOString())
    await db.from('ofc_oauth_states').insert({ state, user_id: uid, return_url: ret })
    return json({ url: authUrl(clientId, new URL(ret).origin, state) })
  }

  const { data: g } = await db.from('ofc_google').select('*').eq('id', 1).maybeSingle() as { data: GoogleRow | null }

  if (body.action === 'disconnect') {
    if (role !== 'executive' && role !== 'admin') return json({ error: 'only_executive' }, 403)
    if (g?.refresh_token) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(g.refresh_token)}`, { method: 'POST' }).catch(() => undefined)
    await db.from('ofc_google').delete().eq('id', 1)
    return json({ ok: true })
  }

  if (body.action !== 'sync') return json({ error: 'unknown_action' }, 400)
  if (!g?.refresh_token) return json({ skipped: 'not_connected' })
  // the timer runs every minute and the app asks right after a meeting changes; one run at a time, so a meeting is
  // never sent twice (a second caller gets «busy» and the running one picks its change up)
  if (cron && g.last_sync_at && Date.now() - Date.parse(g.last_sync_at) < 45_000) return json({ skipped: 'recent' })
  const { data: locked } = await db.rpc('ofc_gcal_try_lock', { p_seconds: 90 })
  if (!locked) return json({ skipped: 'busy' })

  const errors: string[] = []
  try {
    const token = await accessToken(g)
    const pushed = await push(token, g.calendar_id, errors)
    const pulled = await pull(token, g)
    const result = { at: new Date().toISOString(), pushed, pulled, errors: errors.slice(0, 8), by: cron ? 'server' : 'app' }
    await db.from('ofc_google').update({ last_sync_at: result.at, last_error: errors.length ? errors.join(' | ').slice(0, 400) : null, last_result: result }).eq('id', 1)
    return json({ ok: true, ...result })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await db.from('ofc_google').update({ last_sync_at: new Date().toISOString(), last_error: msg.slice(0, 400), last_result: { at: new Date().toISOString(), failed: msg.slice(0, 300), errors } }).eq('id', 1)
    return json({ error: msg }, 502)
  } finally {
    await db.rpc('ofc_gcal_unlock')
  }

  // ------------------------------------------------------------------ helpers
  async function accessToken(row: GoogleRow): Promise<string> {
    if (row.access_token && !expired(row.access_expires)) return row.access_token
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ refresh_token: row.refresh_token!, client_id: clientId, client_secret: secret, grant_type: 'refresh_token' }),
    })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.access_token) {
      // the person removed the access in their Google account: the connection is over
      if (j.error === 'invalid_grant') await db.from('ofc_google').update({ refresh_token: null, access_token: null, last_error: 'دسترسی به تقویم گوگل لغو شده است؛ دوباره متصل کنید.' }).eq('id', 1)
      throw new Error(`google_token: ${j.error ?? r.status}`)
    }
    await db.from('ofc_google').update({ access_token: j.access_token, access_expires: new Date(Date.now() + (Number(j.expires_in) || 3000) * 1000).toISOString() }).eq('id', 1)
    return j.access_token as string
  }

  async function gfetch(token: string, path: string, init: RequestInit = {}): Promise<Response> {
    return await fetch(`${CAL}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } })
  }

  async function push(token: string, cal: string, errors: string[]): Promise<{ created: number; updated: number; deleted: number }> {
    const since = new Date(Date.now() - 86_400_000).toISOString()
    const { data } = await db.from('ofc_meetings')
      .select('id, code, title, kind, location, online_link, starts_at, ends_at, all_day, status, confidential, participants, agenda, google_event_id')
      .eq('scope', 'office').in('sync_state', ['local', 'pending', 'error']).gt('ends_at', since).order('starts_at').limit(60)
    const n = { created: 0, updated: 0, deleted: 0 }
    for (const m of (data ?? []) as (MeetingRow & { google_event_id: string | null })[]) {
      const calPath = `/calendars/${encodeURIComponent(cal)}/events`
      try {
        if (m.status === 'cancelled' || m.status === 'done') {
          if (m.status === 'cancelled' && m.google_event_id) {
            const r = await gfetch(token, `${calPath}/${encodeURIComponent(m.google_event_id)}`, { method: 'DELETE' })
            if (!r.ok && r.status !== 404 && r.status !== 410) throw new Error(`حذف ناموفق (${r.status})`)
            n.deleted++
          }
          await db.rpc('ofc_gcal_mark', { p_id: m.id, p_event: m.google_event_id, p_etag: null, p_state: 'synced' })
          continue
        }
        let r = m.google_event_id
          ? await gfetch(token, `${calPath}/${encodeURIComponent(m.google_event_id)}`, { method: 'PATCH', body: JSON.stringify(eventBody(m)) })
          : null
        const patched = !!r && r.ok
        if (!r || r.status === 404 || r.status === 410) r = await gfetch(token, calPath, { method: 'POST', body: JSON.stringify(eventBody(m)) })
        const ev = await r.json().catch(() => ({})) as GEvent & { error?: { message?: string } }
        if (!r.ok) throw new Error(ev.error?.message ?? `ارسال ناموفق (${r.status})`)
        await db.rpc('ofc_gcal_mark', { p_id: m.id, p_event: ev.id, p_etag: ev.etag ?? null, p_state: 'synced' })
        if (patched) n.updated++; else n.created++
      } catch (e) {
        console.error('office-gcal push', m.code, e)
        errors.push(`${m.code}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 160))
        await db.rpc('ofc_gcal_mark', { p_id: m.id, p_event: m.google_event_id, p_etag: null, p_state: 'error' })
      }
    }
    return n
  }

  async function pull(token: string, row: GoogleRow): Promise<{ read: number; added: number; changed: number; cancelled: number }> {
    let syncToken = row.sync_token, pageToken: string | null = null, next: string | null = null
    const n = { read: 0, added: 0, changed: 0, cancelled: 0 }
    for (let page = 0; page < 10; page++) {
      const q = new URLSearchParams({ singleEvents: 'true', showDeleted: 'true', maxResults: '250' })
      if (syncToken) q.set('syncToken', syncToken)
      else q.set('timeMin', new Date(Date.now() - 7 * 86_400_000).toISOString())
      if (pageToken) q.set('pageToken', pageToken)
      const r = await gfetch(token, `/calendars/${encodeURIComponent(row.calendar_id)}/events?${q}`)
      if (r.status === 410) { syncToken = null; pageToken = null; await db.from('ofc_google').update({ sync_token: null }).eq('id', 1); continue }
      const j = await r.json().catch(() => ({})) as { items?: GEvent[]; nextPageToken?: string; nextSyncToken?: string; error?: { message?: string } }
      if (!r.ok) throw new Error(j.error?.message ?? `pull ${r.status}`)
      for (const ev of j.items ?? []) {
        const { data, error } = await db.rpc('ofc_gcal_apply', { p_ev: applyPayload(ev) })
        if (error) throw new Error(`اعمال رویداد «${ev.summary ?? ev.id}»: ${error.message}`)
        n.read++
        if (data === 'inserted') n.added++; else if (data === 'updated') n.changed++; else if (data === 'cancelled') n.cancelled++
      }
      if (j.nextPageToken) { pageToken = j.nextPageToken; continue }
      next = j.nextSyncToken ?? null
      break
    }
    if (next) await db.from('ofc_google').update({ sync_token: next }).eq('id', 1)
    return n
  }
})
