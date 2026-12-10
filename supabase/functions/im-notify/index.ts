// Issue Management — notification dispatcher.
//
// Pipeline: SQL generator (im_generate_notifications) fills im_notif_outbox → this function delivers the non-in-app rows.
// In-app rows are read straight from the outbox by my_notifications(); they never pass through here.
//
// Honest by design: a channel is only used when its provider is configured. Without it the rows are marked `skipped`
// (error `provider_not_configured:<channel>`) — the UI shows that state; nothing is pretended to be sent.
//
//   IM_BALE_BOT_TOKEN      the «پیام‌رسان» channel: the Bale bot «Issue Tracker» (token from @botfather in Bale). Set on
//                          the server with  bash /opt/farin-src/deploy/server/function-secret.sh IM_BALE_BOT_TOKEN
//   IM_BALE_BOT_USERNAME   the bot's username in Bale (for the «اتصال به بله» link), e.g. issue_tracker_bot
//   IM_APP_URL             optional: the app's address, put under each Bale message
//   IM_EMAIL_WEBHOOK_URL / IM_SMS_WEBHOOK_URL / IM_PUSH_WEBHOOK_URL / IM_MESSENGER_WEBHOOK_URL   (https only)
//   IM_<CHANNEL>_WEBHOOK_TOKEN   optional bearer token for the gateway
//   IM_CRON_SECRET         lets a scheduler (the server's farin-update timer, pg_cron + pg_net…) call «dispatch» without a user
//
// Actions (POST JSON):
//   status · dispatch                          an admin, or header x-cron-secret
//   bale_status · bale_link · bale_test        any signed-in user, about their own Bale link
// Linking uses getUpdates (no public webhook): the user opens ble.ir/<bot>?start=<code> (code from im_bale_new_code) and
// taps «شروع»; «bale_link» — and every «dispatch» — reads the pending «/start <code>» messages and stores the chat.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { BALE_BAD_CODE, BALE_HOW, BALE_LINKED, BALE_NOT_READ, baleMessage, chatName, EXTERNAL_CHANNELS, isBareStart, messengerByBale, outcomeOf, providerFor, startCode, type BaleUpdate, type Channel } from './logic.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const env = Deno.env.toObject()
  const url = env.SUPABASE_URL!
  const service = env.SUPABASE_SERVICE_ROLE_KEY
  let body: { action?: string } = {}
  try { body = await req.json() } catch { /* empty */ }
  const action = body.action ?? ''

  const baleToken = (env.IM_BALE_BOT_TOKEN ?? '').trim()
  const baleBot = (env.IM_BALE_BOT_USERNAME ?? '').trim().replace(/^@/, '')
  async function bale(method: string, payload: Record<string, unknown>) {
    const r = await fetch(`https://tapi.bale.ai/bot${baleToken}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.ok === false) throw new Error(`bale_${method}_failed: ${j.description ?? r.status}`)
    return j.result
  }
  const say = (chatId: number, text: string) => bale('sendMessage', { chat_id: chatId, text })

  // read the bot's pending messages: «/start <code>» links an account, anything else gets one short answer
  async function syncBale(db: SupabaseClient) {
    if (!baleToken) return 0
    const updates = (await bale('getUpdates', { timeout: 0, limit: 100 })) as BaleUpdate[]
    let last = 0, linked = 0
    const answered = new Set<number>()
    for (const up of updates ?? []) {
      last = Math.max(last, up.update_id)
      const text = up.message?.text, chat = up.message?.chat
      if (!chat) continue
      const code = startCode(text)
      if (code) {
        const { data: c } = await db.from('im_bale_codes').select('user_id, created_at').eq('code', code).maybeSingle()
        if (c && Date.now() - Date.parse(c.created_at) < 30 * 60_000) {
          await db.from('im_bale_links').upsert({ user_id: c.user_id, chat_id: chat.id, bale_name: chatName(chat), linked_at: new Date().toISOString() })
          await db.from('im_bale_codes').delete().eq('code', code)
          // linking Bale is the person asking for its alerts: the «پیام‌رسان» preference goes on (a new row keeps the defaults)
          const { data: pr } = await db.from('im_notif_prefs').select('user_id').eq('user_id', c.user_id).maybeSingle()
          if (pr) await db.from('im_notif_prefs').update({ messenger: true, updated_at: new Date().toISOString() }).eq('user_id', c.user_id)
          else await db.from('im_notif_prefs').insert({ user_id: c.user_id, messenger: true })
          await say(chat.id, BALE_LINKED).catch(() => undefined)
          linked++
        } else await say(chat.id, BALE_BAD_CODE).catch(() => undefined)
      } else if (isBareStart(text)) {
        await say(chat.id, BALE_HOW).catch(() => undefined)
      } else if (!answered.has(chat.id)) {
        answered.add(chat.id)
        await say(chat.id, BALE_NOT_READ).catch(() => undefined)
      }
    }
    if (last) await bale('getUpdates', { offset: last + 1, timeout: 0, limit: 1 }).catch(() => undefined)
    return linked
  }

  // ---- auth: cron secret, or a signed-in user (an admin for status / dispatch)
  const cron = !!env.IM_CRON_SECRET && req.headers.get('x-cron-secret') === env.IM_CRON_SECRET
  let me = ''
  if (!cron) {
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '')
    if (!jwt) return json({ error: 'unauthorized: no_token' }, 401)
    const userClient = createClient(url, env.SUPABASE_ANON_KEY!, { global: { headers: { Authorization: `Bearer ${jwt}` } } })
    const { data: u } = await userClient.auth.getUser(jwt)
    if (!u?.user) return json({ error: 'unauthorized' }, 401)
    me = u.user.id
    if (!action.startsWith('bale_')) {
      const { data: isAdmin } = await userClient.rpc('is_admin_user')
      if (!isAdmin) return json({ error: 'admin_only' }, 403)
    }
  }
  if (!service) return json({ error: 'service_role_not_available' }, 500)
  const db = createClient(url, service, { auth: { persistSession: false } })

  // ---- a person's own Bale link
  if (action.startsWith('bale_')) {
    if (!me) return json({ error: 'user_only' }, 400)
    const linkOf = async () => (await db.from('im_bale_links').select('chat_id, bale_name').eq('user_id', me).maybeSingle()).data as { chat_id: number; bale_name: string } | null
    try {
      if (action === 'bale_link') await syncBale(db)
      if (action === 'bale_test') {
        const l = await linkOf()
        if (!l) return json({ error: 'not_linked' }, 400)
        await say(l.chat_id, '🔔 پیام آزمایشی «مدیریت موانع و اقدامات»: اتصال ربات بله درست کار می‌کند ✅')
        return json({ sent: true })
      }
      const l = await linkOf()
      return json({ configured: !!baleToken, bot: baleBot, linked: !!l, baleName: l?.bale_name ?? '' })
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : String(e) }, 502)
    }
  }

  const channels = Object.fromEntries(EXTERNAL_CHANNELS.map((c) => [c, c === 'messenger' ? messengerByBale(env) || !!providerFor(env, c) : !!providerFor(env, c)])) as Record<Channel, boolean>
  if (action === 'status') return json({ channels, cron: !!env.IM_CRON_SECRET, bale: { configured: !!baleToken, bot: baleBot } })

  // 1) generate (idempotent) — only needs the service role
  const gen = await db.rpc('im_generate_notifications')
  const genRisk = await db.rpc('rm_generate_notifications') // Risk module (same outbox, scope 'risk'); failure must not block delivery
  let baleLinked = 0
  try { baleLinked = await syncBale(db) } catch (e) { console.error('im-notify: bale updates', e instanceof Error ? e.message : e) }

  // 2) deliver due rows
  const { data: rows } = await db.from('im_notif_outbox').select('*').neq('channel', 'in_app').eq('status', 'queued').lte('scheduled_at', new Date().toISOString()).lt('attempts', 5).order('level', { ascending: false }).limit(300)
  const stats = { sent: 0, skipped: 0, retry: 0, failed: 0 }
  type Row = { id: number; channel: string; recipient_id: string; title: string; body: string; level: number; severity: string; attempts: number; issue_id: string | null; risk_id: string | null; payload: { code?: string } | null }
  async function settle(r: Row, o: ReturnType<typeof outcomeOf>) {
    const patch = o.status === 'sent' ? { status: 'sent', sent_at: new Date().toISOString(), attempts: r.attempts + 1, last_error: '' }
      : o.status === 'skipped' ? { status: 'skipped', last_error: o.error }
      : o.status === 'failed' ? { status: 'failed', attempts: r.attempts + 1, last_error: o.error }
      : { attempts: r.attempts + 1, last_error: o.error, scheduled_at: new Date(Date.now() + o.delayMin * 60000).toISOString() }
    await db.from('im_notif_outbox').update(patch).eq('id', r.id)
    stats[o.status]++
  }

  // 2a) the messenger through Bale: everything one person has now goes in one message
  const all = (rows ?? []) as Row[]
  const viaBale = messengerByBale(env)
  if (viaBale) {
    const byUser = new Map<string, Row[]>()
    for (const r of all.filter((x) => x.channel === 'messenger')) byUser.set(r.recipient_id, [...(byUser.get(r.recipient_id) ?? []), r])
    if (byUser.size) {
      const { data: links } = await db.from('im_bale_links').select('user_id, chat_id').in('user_id', [...byUser.keys()])
      const chatOf = new Map((links ?? []).map((l) => [l.user_id as string, l.chat_id as number]))
      for (const [uid, list] of byUser) {
        const chat = chatOf.get(uid)
        let ok = false, error = ''
        if (chat) {
          try {
            await say(chat, baleMessage(list.map((r) => ({ title: r.title, body: r.body, level: r.level, severity: r.severity, code: r.payload?.code ?? null })), (env.IM_APP_URL ?? '').trim()))
            ok = true
          } catch (e) { error = e instanceof Error ? e.message : 'network_error' }
        }
        for (const r of list) await settle(r, outcomeOf({ configured: true, hasContact: !!chat, ok, error, attempts: r.attempts, channel: 'messenger' }))
      }
    }
  }

  // 2b) the other channels (and the messenger when it goes through a webhook): one call per row
  const profiles = new Map<string, { email: string; phone: string; messenger: string }>()
  for (const r of all.filter((x) => !(viaBale && x.channel === 'messenger'))) {
    const ch = r.channel as Channel
    if (!profiles.has(r.recipient_id)) {
      const [{ data: p }, { data: pref }] = await Promise.all([db.from('profiles').select('email').eq('id', r.recipient_id).maybeSingle(), db.from('im_notif_prefs').select('contact').eq('user_id', r.recipient_id).maybeSingle()])
      const c = (pref?.contact ?? {}) as Record<string, string>
      profiles.set(r.recipient_id, { email: p?.email ?? '', phone: c.phone ?? '', messenger: c.messenger_id ?? '' })
    }
    const who = profiles.get(r.recipient_id)!
    const to = ch === 'email' ? who.email : ch === 'sms' ? who.phone : ch === 'messenger' ? who.messenger : r.recipient_id
    const prov = providerFor(env, ch)
    let ok = false, error = ''
    if (prov && to) {
      try {
        const res = await fetch(prov.url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(prov.token ? { Authorization: `Bearer ${prov.token}` } : {}) }, body: JSON.stringify({ channel: ch, to, title: r.title, body: r.body, issue_id: r.issue_id, risk_id: r.risk_id, code: r.payload?.code, level: r.level, severity: r.severity }) })
        ok = res.ok
        if (!ok) error = `http_${res.status}`
      } catch (e) { error = e instanceof Error ? e.message : 'network_error' }
    }
    await settle(r, outcomeOf({ configured: !!prov, hasContact: !!to, ok, error, attempts: r.attempts, channel: ch }))
  }
  return json({ channels, generated: gen.data ?? null, generated_risk: genRisk.data ?? null, bale_linked: baleLinked, delivered: stats, picked: all.length })
})
