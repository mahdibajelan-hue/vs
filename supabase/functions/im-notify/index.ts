// Issue Management — notification dispatcher.
//
// Pipeline: SQL generator (im_generate_notifications) fills im_notif_outbox → this function delivers the non-in-app rows.
// In-app rows are read straight from the outbox by my_notifications(); they never pass through here.
//
// Honest by design: a channel is only used when its provider is configured. Without it the rows are marked `skipped`
// (error `provider_not_configured:<channel>`) — the UI shows that state; nothing is pretended to be sent.
//
//   BALE_BOT_TOKEN         the «پیام‌رسان» channel: «ندا», the one Farin bot (people link it once, from their profile;
//                          its messages are read by the «bale-bot» function)
//   IM_BALE_BOT_TOKEN      the retired issues bot, kept for a while: whoever writes to it is pointed to «ندا», and the
//                          people linked to it get one farewell with a one-tap link. Without BALE_BOT_TOKEN it is still
//                          the channel's own bot as before (IM_BALE_BOT_USERNAME its name).
//   IM_APP_URL             optional: the app's address, put under each Bale message
//   IM_EMAIL_WEBHOOK_URL / IM_SMS_WEBHOOK_URL / IM_PUSH_WEBHOOK_URL / IM_MESSENGER_WEBHOOK_URL   (https only)
//   IM_<CHANNEL>_WEBHOOK_TOKEN   optional bearer token for the gateway
//   IM_CRON_SECRET         lets a scheduler (the server's farin-update timer, pg_cron + pg_net…) call «dispatch» without a user
//
// Actions (POST JSON):
//   status · dispatch                          an admin, or header x-cron-secret
//   bale_status · bale_link · bale_test        any signed-in user, about their own Bale link
//   sms_test                                   any signed-in user: a test SMS to their own number via the SMS panel
// SMS: with no IM_SMS_WEBHOOK_URL, the «پیامک» channel goes through the system SMS panel (sec_settings +
// SMS_API_KEY) when the admin ticked «هشدارهای مدیریت موانع و اقدامات» there.
// Linking uses getUpdates (no public webhook): the user opens ble.ir/<bot>?start=<code> (code from im_bale_new_code) and
// taps «شروع»; «bale_link» — and every «dispatch» — reads the pending «/start <code>» messages and stores the chat.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { botUsername } from '../bale-bot/botName.ts'
import { dispatch as smsDispatch, normPhone } from '../sms/send.ts'
import { BALE_BAD_CODE, BALE_HOW, BALE_LINKED, BALE_NOT_READ, baleMessages, chatName, type AlertCtx, EXTERNAL_CHANNELS, isBareStart, messengerByBale, outcomeOf, providerFor, startCode, type BaleUpdate, type Channel } from './logic.ts'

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

  const neda = !!(env.BALE_BOT_TOKEN ?? '').trim()
  const baleToken = ((env.BALE_BOT_TOKEN || env.IM_BALE_BOT_TOKEN) ?? '').trim()
  const baleBot = neda ? await botUsername(baleToken, env.BALE_BOT_USERNAME || 'igedc_mission_bot') : (env.IM_BALE_BOT_USERNAME ?? '').trim().replace(/^@/, '')
  const legacyToken = neda && (env.IM_BALE_BOT_TOKEN ?? '').trim() && env.IM_BALE_BOT_TOKEN!.trim() !== baleToken ? env.IM_BALE_BOT_TOKEN!.trim() : ''
  async function bale(method: string, payload: Record<string, unknown>, tok = baleToken) {
    const r = await fetch(`https://tapi.bale.ai/bot${tok}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.ok === false) throw new Error(`bale_${method}_failed: ${j.description ?? r.status}`)
    return j.result
  }
  const say = (chatId: number, text: string) => bale('sendMessage', { chat_id: chatId, text })

  // the retired issues bot: whoever writes to it is pointed to «ندا»; its linked people get one farewell with a link
  async function retireLegacy(db: SupabaseClient) {
    if (!legacyToken) return 0
    const link = (code?: string) => `https://ble.ir/${baleBot}${code ? `?start=${code}` : ''}`
    const personal = async (chatId: number) => {
      const { data: l } = await db.from('im_bale_links_legacy').select('user_id').eq('chat_id', chatId).maybeSingle()
      if (!l) return link()
      const { data: now } = await db.from('ms_bale_links').select('user_id').eq('user_id', l.user_id).maybeSingle()
      if (now) return link()
      const { data: code } = await db.rpc('neda_farewell_code', { p_user: l.user_id })
      return link(code ? String(code) : undefined)
    }
    let n = 0
    try {
      const ups = (await bale('getUpdates', { timeout: 0, limit: 100 }, legacyToken)) as BaleUpdate[]
      let last = 0
      const seen = new Set<number>()
      for (const up of ups ?? []) {
        last = Math.max(last, up.update_id)
        const chat = up.message?.chat
        if (!chat || seen.has(chat.id)) continue
        seen.add(chat.id)
        await bale('sendMessage', { chat_id: chat.id, text: `این ربات بازنشسته شد 🌿 هشدارهای «مدیریت موانع و اقدامات» از این پس از ربات «ندا» می‌آید.\nاین پیوند را بزنید و «شروع» را لمس کنید:\n${await personal(chat.id)}` }, legacyToken).catch(() => undefined)
      }
      if (last) await bale('getUpdates', { offset: last + 1, timeout: 0, limit: 1 }, legacyToken).catch(() => undefined)
    } catch (e) { console.error('im-notify legacy', e instanceof Error ? e.message : e) }
    const { data: rows } = await db.from('im_bale_links_legacy').select('user_id, chat_id').is('farewell_at', null).limit(15)
    for (const r of (rows ?? []) as { user_id: string; chat_id: number }[]) {
      await db.from('im_bale_links_legacy').update({ farewell_at: new Date().toISOString() }).eq('user_id', r.user_id)
      await bale('sendMessage', { chat_id: r.chat_id, text: `📣 ربات‌های فرین یکی شدند: هشدارهای «مدیریت موانع و اقدامات» و پیام‌های همهٔ بخش‌ها از این پس از ربات «ندا» می‌آید.\nبا این پیوند یک بار «شروع» را بزنید تا حساب شما وصل شود:\n${await personal(r.chat_id)}` }, legacyToken).then(() => n++, () => undefined)
    }
    return n
  }

  // read the bot's pending messages: «/start <code>» links an account, anything else gets one short answer
  // (with «ندا» its own function reads them; here only the retired bot is answered)
  async function syncBale(db: SupabaseClient) {
    if (neda) { await retireLegacy(db); return 0 }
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
    if (!action.startsWith('bale_') && action !== 'sms_test') {
      const { data: isAdmin } = await userClient.rpc('is_admin_user')
      if (!isAdmin) return json({ error: 'admin_only' }, 403)
    }
  }
  if (!service) return json({ error: 'service_role_not_available' }, 500)
  const db = createClient(url, service, { auth: { persistSession: false } })

  // ---- SMS through the system's own SMS panel (admin «امنیت و پیامک»: provider, line, cap; key = SMS_API_KEY secret)
  const smsKey = (env.SMS_API_KEY ?? '').trim()
  const { data: secS } = await db.from('sec_settings').select('*').eq('id', 1).maybeSingle()
  const monthStart = () => { const t = new Date(Date.now() + 3.5 * 3600_000); return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1) - 3.5 * 3600_000).toISOString() }
  const smsUsed = async () => (await db.from('sms_log').select('id', { count: 'exact', head: true }).eq('ok', true).gte('at', monthStart())).count ?? 0
  /** send one SMS by the panel and log it; returns '' or the reason it did not go */
  async function panelSms(phone: string, text: string, kind: string, ref: string | null, who: string | null): Promise<string> {
    if (!secS?.sms_enabled) return 'sms_disabled'
    if (!smsKey) return 'sms_key_missing'
    if (await smsUsed() >= (secS.sms_monthly_cap ?? 0)) return 'sms_cap_reached'
    try {
      const sent = await smsDispatch(secS, smsKey, phone, kind, text, {})
      await db.from('sms_log').insert({ user_id: who, phone, kind, ref, body: text, provider: secS.sms_provider, ok: true, provider_ref: sent.ref, via: sent.via })
      return ''
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e)
      await db.from('sms_log').insert({ user_id: who, phone, kind, ref, body: text, provider: secS.sms_provider, ok: false, error: m.slice(0, 300) })
      return m.slice(0, 200)
    }
  }
  const smsPanelOn = !!smsKey && !!secS?.sms_enabled && !!secS?.sms_uses?.issue_alerts
  const phoneOf = async (uid: string) => {
    const [{ data: p }, { data: pref }] = await Promise.all([db.from('profiles').select('phone').eq('id', uid).maybeSingle(), db.from('im_notif_prefs').select('contact').eq('user_id', uid).maybeSingle()])
    return ((pref?.contact as Record<string, string> | null)?.phone ?? '').trim() || (p?.phone ?? '')
  }

  if (action === 'sms_test') {
    // a test SMS to the caller's own number (the one in «اعلان و تشدید», else the sign-up mobile); 3 per hour
    if (!me) return json({ error: 'user_only' }, 400)
    const phone = normPhone(await phoneOf(me))
    if (!phone) return json({ error: 'no_phone' }, 400)
    const { count } = await db.from('sms_log').select('id', { count: 'exact', head: true }).eq('user_id', me).eq('kind', 'test').gte('at', new Date(Date.now() - 3600_000).toISOString())
    if ((count ?? 0) >= 3) return json({ error: 'too_many' }, 429)
    const why = await panelSms(phone, 'پیام آزمایشی «مدیریت موانع و اقدامات» فرین: پیامک سامانه به شما می‌رسد.', 'test', 'issues', me)
    const masked = `${phone.slice(0, 4)}***${phone.slice(-3)}`
    if (why) return json({ error: why, phone: masked }, 502)
    return json({ ok: true, phone: masked, alertsBySms: smsPanelOn })
  }

  // ---- a person's own Bale link
  if (action.startsWith('bale_')) {
    if (!me) return json({ error: 'user_only' }, 400)
    const linkOf = async () => (await db.from('im_bale_links').select('chat_id, bale_name').eq('user_id', me).maybeSingle()).data as { chat_id: number; bale_name: string } | null
    try {
      if (action === 'bale_link') await syncBale(db)
      if (action === 'bale_test') {
        const l = await linkOf()
        if (!l) return json({ error: 'not_linked' }, 400)
        // a real sample: the person's latest alerts of one project, in the very format the delivery rounds use
        const { data: recent } = await db.from('im_notif_outbox').select('*').eq('recipient_id', me).eq('channel', 'in_app').is('risk_id', null).not('issue_id', 'is', null).order('id', { ascending: false }).limit(40)
        const ctx = await contextOf((recent ?? []) as Row[])
        const first = (recent ?? [])[0] as Row | undefined
        const project = first ? ctx.get(first.id)?.project ?? '' : ''
        const seen = new Set<string>(), sample: AlertCtx[] = []
        for (const r of (recent ?? []) as Row[]) {
          const a = ctx.get(r.id)
          if (!a || a.project !== project || seen.has(`${r.rule_key}|${r.issue_id}|${r.task_id}`) || sample.length >= 3) continue
          seen.add(`${r.rule_key}|${r.issue_id}|${r.task_id}`); sample.push(a)
        }
        await say(l.chat_id, '🧪 پیام آزمایشی «مدیریت موانع و اقدامات»: اتصال ربات بله درست کار می‌کند ✅' + (sample.length ? `\nنمونهٔ هشدارهای شما در پروژهٔ «${project || '—'}» در پیام بعد آمده است (این نمونه ارسال واقعی نیست و چیزی در صف ثبت نمی‌شود).` : ''))
        if (sample.length) for (const text of baleMessages(sample, { appUrl: (env.IM_APP_URL ?? '').trim() })) await say(l.chat_id, text)
        return json({ sent: true, sample: sample.length, project })
      }
      const l = await linkOf()
      return json({ configured: !!baleToken, bot: baleBot, linked: !!l, baleName: l?.bale_name ?? '' })
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : String(e) }, 502)
    }
  }

  const channels = Object.fromEntries(EXTERNAL_CHANNELS.map((c) => [c, c === 'messenger' ? messengerByBale(env) || !!providerFor(env, c) : c === 'sms' ? !!providerFor(env, c) || smsPanelOn : !!providerFor(env, c)])) as Record<Channel, boolean>
  if (action === 'status') return json({ channels, cron: !!env.IM_CRON_SECRET, bale: { configured: !!baleToken, bot: baleBot } })

  // 1) generate (idempotent) — only needs the service role
  const gen = await db.rpc('im_generate_notifications')
  const genRisk = await db.rpc('rm_generate_notifications') // Risk module (same outbox, scope 'risk'); failure must not block delivery
  let baleLinked = 0
  try { baleLinked = await syncBale(db) } catch (e) { console.error('im-notify: bale updates', e instanceof Error ? e.message : e) }

  // 2) deliver due rows
  const { data: rows } = await db.from('im_notif_outbox').select('*').neq('channel', 'in_app').eq('status', 'queued').lte('scheduled_at', new Date().toISOString()).lt('attempts', 5).order('level', { ascending: false }).limit(300)
  const stats = { sent: 0, skipped: 0, retry: 0, failed: 0 }
  type Row = { id: number; rule_key: string; task_id: string | null; channel: string; recipient_id: string; title: string; body: string; level: number; severity: string; attempts: number; issue_id: string | null; risk_id: string | null; payload: { code?: string; note?: string } | null }
  async function settle(r: Row, o: ReturnType<typeof outcomeOf>) {
    const patch = o.status === 'sent' ? { status: 'sent', sent_at: new Date().toISOString(), attempts: r.attempts + 1, last_error: '' }
      : o.status === 'skipped' ? { status: 'skipped', last_error: o.error }
      : o.status === 'failed' ? { status: 'failed', attempts: r.attempts + 1, last_error: o.error }
      : { attempts: r.attempts + 1, last_error: o.error, scheduled_at: new Date(Date.now() + o.delayMin * 60000).toISOString() }
    await db.from('im_notif_outbox').update(patch).eq('id', r.id)
    stats[o.status]++
  }

  // the context of each Bale alert: project, issue, action, people and dates — so a person on several projects can follow it up
  async function contextOf(list: Row[]): Promise<Map<number, AlertCtx>> {
    const ids = <T,>(xs: (T | null | undefined)[]) => [...new Set(xs.filter((x): x is T => x != null && x !== ''))]
    const issueIds = ids(list.map((r) => r.issue_id)), taskIds = ids(list.map((r) => r.task_id))
    const decCodes = ids(list.map((r) => r.title.match(/DEC-\d+/)?.[0]))
    const [{ data: issues }, { data: tasks }, { data: decs }] = await Promise.all([
      issueIds.length ? db.from('im_issues').select('id, project_id, code, title, stage, severity, pursuer_id, owner_id, follow_up_id, approver_id, resolve_due_date, deadline_date, created_at, identified_at, extension_count, blocked_kind, blocked_note').in('id', issueIds) : { data: [] },
      taskIds.length ? db.from('im_issue_tasks').select('id, title, status, progress, due_date, executor_id, accountable_id, approver_id, extension_count, blocked_note').in('id', taskIds) : { data: [] },
      decCodes.length ? db.from('im_decisions').select('code, title, needed_by, decider_id, created_at').in('code', decCodes) : { data: [] },
    ])
    const iss = new Map((issues ?? []).map((x) => [x.id as string, x]))
    const tks = new Map((tasks ?? []).map((x) => [x.id as string, x]))
    const dcs = new Map((decs ?? []).map((x) => [x.code as string, x]))
    const projIds = ids((issues ?? []).map((x) => x.project_id as string))
    const [{ data: projs }, { data: maps }] = await Promise.all([
      projIds.length ? db.from('im_projects').select('id, name').in('id', projIds) : { data: [] },
      projIds.length ? db.from('rasta_project_mappings').select('source_project_id, master_project_id').eq('source_module', 'issues').eq('status', 'confirmed').in('source_project_id', projIds) : { data: [] },
    ])
    const masterIds = ids((maps ?? []).map((m) => m.master_project_id as string))
    const { data: masters } = masterIds.length ? await db.from('master_projects').select('id, short_name, official_name').in('id', masterIds) : { data: [] }
    const projName = (pid: string) => {
      const m = (maps ?? []).find((x) => x.source_project_id === pid)
      const mp = m && (masters ?? []).find((x) => x.id === m.master_project_id)
      return (mp && (mp.short_name || mp.official_name)) || (projs ?? []).find((x) => x.id === pid)?.name || ''
    }
    const people = ids([...(issues ?? []).flatMap((x) => [x.pursuer_id, x.owner_id, x.follow_up_id, x.approver_id]), ...(tasks ?? []).flatMap((x) => [x.executor_id, x.accountable_id, x.approver_id]), ...(decs ?? []).map((x) => x.decider_id)] as (string | null)[])
    const { data: profs } = people.length ? await db.from('profiles').select('id, full_name').in('id', people) : { data: [] }
    const nm = (id: string | null | undefined) => (id && (profs ?? []).find((x) => x.id === id)?.full_name) || ''
    const out = new Map<number, AlertCtx>()
    for (const r of list) {
      const i = r.issue_id ? iss.get(r.issue_id) : undefined
      const t = r.task_id ? tks.get(r.task_id) : undefined
      const dc = dcs.get(r.title.match(/DEC-\d+/)?.[0] ?? '')
      out.set(r.id, {
        rule: r.rule_key, title: r.title, body: r.body, level: r.level, severity: (i?.severity as string) || r.severity,
        code: (i?.code as string) || r.payload?.code || null, project: i ? projName(i.project_id as string) : '', issueTitle: (i?.title as string) || r.body,
        stage: (i?.stage as string) || '',
        task: t ? { title: t.title as string, status: t.status as string, progress: t.progress as number | null, due: t.due_date as string | null } : null,
        decision: dc ? { code: dc.code as string, title: dc.title as string, neededBy: dc.needed_by as string | null } : null,
        responsible: dc ? nm(dc.decider_id) : t ? nm(t.executor_id) || nm(t.accountable_id) : nm(i?.pursuer_id) || nm(i?.owner_id),
        followUp: nm(i?.follow_up_id), approver: t ? nm(t.approver_id) || nm(i?.approver_id) : nm(i?.approver_id),
        due: (i?.resolve_due_date as string) || (i?.deadline_date as string) || null,
        registered: dc ? (dc.created_at as string) : t ? null : ((i?.identified_at as string) || (i?.created_at as string) || null),
        extensions: Number((t ?? i)?.extension_count ?? 0) || 0,
        blocked: ((t?.blocked_note as string) || (i?.blocked_note as string) || '').slice(0, 120),
        note: (r.payload?.note ?? '').slice(0, 300),
      })
    }
    return out
  }

  // 2a) the messenger through Bale: everything one person has now goes in one message (or a few, under Bale's limit)
  const all = (rows ?? []) as Row[]
  const viaBale = messengerByBale(env)
  if (viaBale) {
    const byUser = new Map<string, Row[]>()
    for (const r of all.filter((x) => x.channel === 'messenger')) byUser.set(r.recipient_id, [...(byUser.get(r.recipient_id) ?? []), r])
    const ctx = byUser.size ? await contextOf([...byUser.values()].flat()).catch((e) => { console.error('im-notify: context', e instanceof Error ? e.message : e); return new Map<number, AlertCtx>() }) : new Map<number, AlertCtx>()
    if (byUser.size) {
      const { data: links } = await db.from('im_bale_links').select('user_id, chat_id').in('user_id', [...byUser.keys()])
      const chatOf = new Map((links ?? []).map((l) => [l.user_id as string, l.chat_id as number]))
      for (const [uid, list] of byUser) {
        const chat = chatOf.get(uid)
        let ok = false, error = ''
        if (chat) {
          try {
            const alerts = list.map((r) => ctx.get(r.id) ?? { rule: r.rule_key, title: r.title, body: r.body, level: r.level, severity: r.severity, code: r.payload?.code ?? null })
            for (const text of baleMessages(alerts, { appUrl: (env.IM_APP_URL ?? '').trim() })) await say(chat, text)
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
      const [{ data: p }, { data: pref }] = await Promise.all([db.from('profiles').select('email, phone').eq('id', r.recipient_id).maybeSingle(), db.from('im_notif_prefs').select('contact').eq('user_id', r.recipient_id).maybeSingle()])
      // SMS goes to the sign-up mobile number unless the person set another one in «اعلان و تشدید»
      const c = (pref?.contact ?? {}) as Record<string, string>
      profiles.set(r.recipient_id, { email: p?.email ?? '', phone: (c.phone ?? '').trim() || (p?.phone ?? ''), messenger: c.messenger_id ?? '' })
    }
    const who = profiles.get(r.recipient_id)!
    const to = ch === 'email' ? who.email : ch === 'sms' ? who.phone : ch === 'messenger' ? who.messenger : r.recipient_id
    const prov = providerFor(env, ch)
    let ok = false, error = ''
    if (ch === 'sms' && !prov && smsPanelOn) {
      // no SMS webhook: the system's SMS panel; short text (a Persian SMS part is 70 characters)
      const phone = normPhone(to)
      if (phone) {
        const text = `فرین | ${r.title}${r.body ? `\n${r.body}` : ''}`.slice(0, 200)
        error = await panelSms(phone, text, 'issue_alert', r.issue_id ?? r.risk_id, r.recipient_id)
        ok = !error
      }
      await settle(r, outcomeOf({ configured: true, hasContact: !!phone, ok, error, attempts: r.attempts, channel: ch }))
      continue
    }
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
