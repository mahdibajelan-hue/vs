// The Bale (بله) bot of the missions module: links a Farin user to their Bale chat and sends them their travel cards.
//
//   BALE_BOT_TOKEN      the bot's token from @botfather in Bale — set on the server with
//                       deploy/server/function-secret.sh BALE_BOT_TOKEN (never stored in the database or the code)
//   BALE_BOT_USERNAME   optional, default igedc_mission_bot
//
// Actions (POST JSON, signed-in user): status · link · test · send_photo {missionId, image, caption, to?: user ids, ticketId?, greet?} · notify_issue {requestId}
//   · brief_now {missionId, kind: morning|night} (a trial of the reminder, to the caller). «status» also stores the app's
//   address ({linkBase: …/missions/mission/plan?r=}) so reminders can link to a mission's visit plan.
//   tick — the server's timer (header x-cron-secret = IM_CRON_SECRET): answers what was written to the bot and sends the
//   07:30 plan of the day and the 20:00 reminder of unreported stations, once per person and day. Bale only reminds:
//   stations are reported in the app.
// Linking uses getUpdates (no public webhook is needed): the user taps «شروع» on ble.ir/<bot>?start=<code>, then the app
// calls «link»; every pending «/start <code>» is matched to its one-time code (ms_bale_new_code) and the updates are confirmed.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { chatName, isBareStart, issueMessage, missionLink, morningMessage, nightMessage, NOT_READ_REPLY, planLink, remindOnlyReply, STAGE_EVENT, stageMessage, startCode, tehranNow, TICKET_GREETING, ticketFileKind, type BaleUpdate, type Station, type TicketLine } from './logic.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret' }
/** the statuses of a trip under way: the plan is followed and reported on */
const TRIP = ['approved', 'debrief']
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const env = Deno.env.toObject()
  const token = env.BALE_BOT_TOKEN ?? ''
  const bot = env.BALE_BOT_USERNAME || 'igedc_mission_bot'
  const api = (m: string) => `https://tapi.bale.ai/bot${token}/${m}`
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* empty */ }

  const db = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  /** what the next messages are about, for the history in the app (bale_log); «reply» by default */
  const ctx: Ctx = { kind: 'reply', ref: null }
  const logSend = (chatId: unknown, method: string, text: string, ok: boolean, error?: string) =>
    db.from('bale_log').insert({ bot: 'missions', chat_id: Number(chatId), method, kind: ctx.kind, ref: ctx.ref, preview: text, ok, error: error ?? null })
      .then(({ error: e }: { error: { message: string } | null }) => { if (e) console.error('bale-bot log', e.message) }, () => undefined)
  async function call(method: string, payload: Record<string, unknown>) {
    const r = await fetch(api(method), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    const j = await r.json().catch(() => ({}))
    const failed = !r.ok || j.ok === false
    if (method.startsWith('send') && payload.chat_id != null) await logSend(payload.chat_id, method, String(payload.text ?? payload.caption ?? ''), !failed, failed ? String(j.description ?? r.status) : undefined)
    if (failed) throw new Error(`bale_${method}_failed: ${j.description ?? r.status}`)
    return j.result
  }
  const send = (chatId: number, text: string) => call('sendMessage', { chat_id: chatId, text })
  const plan = makePlan(db, call, send, ctx)

  // the server's timer: no user, its own key
  if (body.action === 'tick') {
    if (!env.IM_CRON_SECRET || req.headers.get('x-cron-secret') !== env.IM_CRON_SECRET) return json({ error: 'unauthorized' }, 401)
    if (!token) return json({ error: 'bot_not_configured' }, 400)
    try {
      const read = await plan.processUpdates()
      const reminders = await plan.scheduled()
      const notices = await plan.stageNotices().catch((e) => { console.error('bale-bot notices', e); return -1 })
      return json({ ok: true, read, reminders, notices })
    } catch (e) { return json({ error: e instanceof Error ? e.message : String(e) }, 502) }
  }

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '')
  const userDb = createClient(env.SUPABASE_URL!, env.SUPABASE_ANON_KEY!, { global: { headers: { Authorization: `Bearer ${jwt}` } } })
  // the user is read from their own token: without it a newer client library finds no session and refuses
  if (!jwt) return json({ error: 'unauthorized: no_token' }, 401)
  const { data: u, error: ue } = await userDb.auth.getUser(jwt)
  if (!u?.user) {
    console.error('bale-bot: user not recognised', ue?.message ?? '')
    return json({ error: `unauthorized: ${ue?.message ?? 'session'}` }, 401)
  }
  const me = u.user.id
  const linkOf = async (id: string) => (await db.from('ms_bale_links').select('chat_id, bale_name').eq('user_id', id).maybeSingle()).data as { chat_id: number; bale_name: string } | null

  if (body.action === 'status') {
    if (typeof body.linkBase === 'string') await plan.rememberLinkBase(body.linkBase)
    const l = await linkOf(me)
    return json({ configured: !!token, bot, linked: !!l, baleName: l?.bale_name ?? '' })
  }
  if (!token) return json({ error: 'bot_not_configured' }, 400)

  try {
    if (body.action === 'link') {
      // every pending update: «/start <code>» links, anything else is answered once with where to report
      const read = await plan.processUpdates()
      const l = await linkOf(me)
      return json({ linked: !!l, baleName: l?.bale_name ?? '', read })
    }

    if (body.action === 'brief_now') {
      // a trial: the morning brief or the night summary of a mission, now, to the caller only
      const missionId = String(body.missionId ?? ''), kind = body.kind === 'night' ? 'night' : 'morning'
      const { data: ok } = await userDb.rpc('ms_can_plan', { p_mission: missionId })
      if (!ok) return json({ error: 'not_allowed' }, 403)
      const l = await linkOf(me)
      if (!l) return json({ error: 'not_linked' }, 400)
      ctx.kind = kind === 'night' ? 'night' : 'morning'
      const r = await plan.brief(missionId, kind, l.chat_id, true)
      return json(r)
    }

    if (body.action === 'test') {
      ctx.kind = 'test'
      const l = await linkOf(me)
      if (!l) return json({ error: 'not_linked' }, 400)
      await send(l.chat_id, 'پیام آزمایشی سامانهٔ مأموریت: اتصال ربات بله درست کار می‌کند ✅')
      return json({ sent: true })
    }

    if (body.action === 'send_photo') {
      // one card to one or more people of the mission: the applicant (always allowed) and the traveller on the card
      const missionId = String(body.missionId ?? ''), image = String(body.image ?? ''), caption = String(body.caption ?? '').slice(0, 1000)
      const { data: ok } = await userDb.rpc('ms_bale_can_send', { p_mission: missionId })
      if (!ok) return json({ error: 'not_allowed' }, 403)
      const { data: m } = await db.from('ms_missions').select('requester_id, code').eq('id', missionId).maybeSingle()
      ctx.kind = 'travel_card'; ctx.ref = (m?.code as string | undefined) ?? null
      if (!m) return json({ error: 'mission_not_found' }, 404)
      const { data: travellers } = await db.from('ms_participants').select('user_id').eq('mission_id', missionId).not('user_id', 'is', null)
      const allowed = new Set<string>([m.requester_id, ...((travellers ?? []).map((t) => t.user_id as string))])
      const wanted = Array.isArray(body.to) && body.to.length ? (body.to as unknown[]).map(String) : [m.requester_id]
      const to = [...new Set(wanted)].filter((id) => allowed.has(id))
      if (!to.length) return json({ error: 'not_allowed' }, 403)
      const bytes = Uint8Array.from(atob(image.replace(/^data:image\/\w+;base64,/, '')), (c) => c.charCodeAt(0))
      if (bytes.length < 100 || bytes.length > 8_000_000) return json({ error: 'bad_image' }, 400)
      // the scanned original of the ticket, when support attached one (ms-tickets bucket), goes along with the card
      let scan: { bytes: Blob; kind: ReturnType<typeof ticketFileKind> } | null = null
      if (body.ticketId) {
        const { data: t } = await db.from('ms_tickets').select('mission_id, file_path').eq('id', String(body.ticketId)).maybeSingle()
        if (t && t.mission_id === missionId && t.file_path) {
          const { data: f } = await db.storage.from('ms-tickets').download(t.file_path)
          if (f && f.size > 0 && f.size < 20_000_000) { const kind = ticketFileKind(t.file_path); scan = { bytes: new Blob([await f.arrayBuffer()], { type: kind.type }), kind } }
        }
      }
      async function upload(method: string, chatId: number, field: string, file: Blob, name: string, cap: string) {
        const form = new FormData()
        form.append('chat_id', String(chatId))
        if (cap) form.append('caption', cap)
        form.append(field, file, name)
        const r = await fetch(api(method), { method: 'POST', body: form })
        const j = await r.json().catch(() => ({}))
        const failed = !r.ok || j.ok === false
        await logSend(chatId, method, `[${name === 'travel-card.png' ? 'کارت سفر' : 'اصل بلیت'}] ${cap}`, !failed, failed ? String(j.description ?? r.status) : undefined)
        if (failed) throw new Error(`bale_${method}_failed: ${j.description ?? r.status}`)
      }
      const { data: profs } = await db.from('profiles').select('id, full_name').in('id', to)
      const nameOf = (id: string) => (profs ?? []).find((p) => p.id === id)?.full_name || 'کاربر'
      const sent: string[] = [], notLinked: string[] = []
      for (const id of to) {
        const l = await linkOf(id)
        if (!l) { notLinked.push(nameOf(id)); continue }
        // greet: true greets everyone the card goes to; a list of user ids greets only those (a batch greets each person once)
        if (body.greet === true || (Array.isArray(body.greet) && (body.greet as unknown[]).map(String).includes(id))) await send(l.chat_id, TICKET_GREETING)
        // as a PNG file, not a photo: Bale re-encodes photos to JPEG, which blurs the card and blackens its rounded corners
        await upload('sendDocument', l.chat_id, 'document', new Blob([bytes], { type: 'image/png' }), 'travel-card.png', caption)
        if (scan) await upload(scan.kind.method, l.chat_id, scan.kind.field, scan.bytes, scan.kind.name, 'اصل بلیت')
        sent.push(nameOf(id))
      }
      return json({ sent, notLinked })
    }

    if (body.action === 'notify_issue') {
      const requestId = String(body.requestId ?? '')
      const { data: isSup } = await userDb.rpc('ms_is_support')
      if (!isSup) return json({ error: 'not_allowed' }, 403)
      const { data: r } = await db.from('ms_ticket_requests').select('mission_id, directions, status').eq('id', requestId).maybeSingle()
      if (!r || r.status !== 'issued') return json({ error: 'request_not_issued' }, 400)
      const [{ data: m }, { data: legs }, { data: tickets }] = await Promise.all([
        db.from('ms_missions').select('code, requester_id, master_project_id').eq('id', r.mission_id).maybeSingle(),
        db.from('ms_legs').select('*').eq('mission_id', r.mission_id),
        db.from('ms_tickets').select('*').eq('mission_id', r.mission_id),
      ])
      if (!m) return json({ error: 'mission_not_found' }, 404)
      ctx.kind = 'ticket'; ctx.ref = m.code as string
      const l = await linkOf(m.requester_id)
      if (!l) return json({ sent: false, reason: 'recipient_not_linked' })
      const { data: proj } = await db.from('master_projects').select('official_name, short_name').eq('id', m.master_project_id).maybeSingle()
      const { data: parts } = await db.from('ms_participants').select('id, full_name, user_id').eq('mission_id', r.mission_id)
      const ids = (parts ?? []).filter((p) => p.user_id).map((p) => p.user_id)
      const { data: profs } = ids.length ? await db.from('profiles').select('id, full_name').in('id', ids) : { data: [] }
      // a colleague with an account is named from their profile, a manually entered companion from the participant row
      const nameOf = (pid: string) => { const p = (parts ?? []).find((x) => x.id === pid); return (profs ?? []).find((x) => x.id === p?.user_id)?.full_name || p?.full_name || '' }
      const lines: TicketLine[] = []
      for (const leg of (legs ?? []).filter((x) => (r.directions as string[]).includes(x.direction))) {
        if (['air', 'rail', 'bus'].includes(leg.transport)) {
          for (const t of (tickets ?? []).filter((x) => x.leg_id === leg.id)) {
            lines.push({ direction: leg.direction, origin: leg.origin, destination: leg.destination, transport: leg.transport, person: nameOf(t.participant_id), carrier: t.carrier ?? '', ticketNo: t.ticket_no ?? '', seat: t.seat ?? '', date: t.depart_date, time: t.depart_time, arrive: t.arrive_time })
          }
        } else if (leg.transport === 'company_car' || leg.transport === 'contractor_car') {
          lines.push({ direction: leg.direction, origin: leg.origin, destination: leg.destination, transport: leg.transport, person: '', carrier: '', ticketNo: '', seat: '', date: leg.proposed_date, time: leg.proposed_time, arrive: null, vehicle: leg.vehicle ?? {} })
        }
      }
      await send(l.chat_id, issueMessage(m.code, proj?.short_name || proj?.official_name || '', lines))
      return json({ sent: true })
    }
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 502)
  }
  return json({ error: 'unknown_action' }, 400)
})

// ------------------------------------------------------------------------------------- the visit plan in Bale

// deno-lint-ignore no-explicit-any
type Db = any
type Call = (method: string, payload: Record<string, unknown>) => Promise<unknown>
type Send = (chatId: number, text: string) => Promise<unknown>
interface Ctx { kind: string; ref: string | null }
interface Mission { id: string; code: string; start_date: string; end_date: string; status: string; requester_id: string; master_project_id: string | null }

function makePlan(db: Db, call: Call, send: Send, ctx: Ctx) {
  const userOfChat = async (chatId: number) => ((await db.from('ms_bale_links').select('user_id').eq('chat_id', chatId).maybeSingle()).data as { user_id: string } | null)?.user_id ?? null
  const daysOf = (a: string, b: string) => { const out: string[] = []; for (let t = Date.parse(`${a}T12:00:00Z`); t <= Date.parse(`${b}T12:00:00Z`) && out.length < 60; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10)); return out }
  const itemsOf = async (missionId: string): Promise<Station[]> =>
    (((await db.from('ms_plan_items').select('id, day, start_time, minutes, title, status, checklist').eq('mission_id', missionId).order('day').order('start_time')).data ?? []) as Record<string, unknown>[])
      .map((r) => ({ id: r.id as string, day: r.day as string, startTime: r.start_time as string, minutes: r.minutes as number, title: r.title as string, status: r.status as string, checklist: (r.checklist as { text: string }[]) ?? [] }))
  const projectOf = async (id: string | null) => id ? (((await db.from('master_projects').select('short_name, official_name').eq('id', id).maybeSingle()).data ?? {}) as { short_name?: string; official_name?: string }) : {}

  let linkBase: string | null = null
  async function linkFor(missionId: string): Promise<string> {
    if (linkBase === null) linkBase = (((await db.from('ms_bot_settings').select('value').eq('key', 'plan_link_base').maybeSingle()).data as { value?: string } | null)?.value ?? '')
    return planLink(linkBase, missionId)
  }
  /** the app's address, as the app reports it (only a plain http(s) address that ends in the plan link) */
  async function rememberLinkBase(v: string) {
    if (!/^https?:\/\/[^\s"'<>]{3,300}[?&]r=$/.test(v) || /\/\/(localhost|127\.)/.test(v)) return
    const cur = (((await db.from('ms_bot_settings').select('value').eq('key', 'plan_link_base').maybeSingle()).data as { value?: string } | null)?.value ?? '')
    if (cur !== v) await db.from('ms_bot_settings').upsert({ key: 'plan_link_base', value: v, updated_at: new Date().toISOString() })
    linkBase = v
  }

  /** the trip a traveller is on today (for the link in the answer to a message), else none */
  async function tripToday(uid: string): Promise<string | null> {
    const today = tehranNow().day
    const ids = (((await db.from('ms_participants').select('mission_id').eq('user_id', uid)).data ?? []) as { mission_id: string }[]).map((p) => p.mission_id)
    const or = `requester_id.eq.${uid}${ids.length ? `,id.in.(${ids.join(',')})` : ''}`
    const { data } = await db.from('ms_missions').select('id').in('status', TRIP).or(or).lte('start_date', today).gte('end_date', today).limit(1)
    return ((data ?? []) as { id: string }[])[0]?.id ?? null
  }

  async function processUpdates(): Promise<number> {
    const updates = ((await call('getUpdates', { timeout: 0, limit: 100 })) ?? []) as (BaleUpdate & { callback_query?: { id: string } })[]
    let last = 0
    const answered = new Set<number>()
    ctx.kind = 'reply'; ctx.ref = null
    for (const up of updates) {
      last = Math.max(last, up.update_id)
      try {
        // a button of an earlier version of the bot
        if (up.callback_query) { await call('answerCallbackQuery', { callback_query_id: up.callback_query.id, text: 'گزارش ایستگاه‌ها را در سامانه ثبت کنید.' }).catch(() => undefined); continue }
        const msg = up.message, chat = msg?.chat
        if (!chat) continue
        const text = msg?.text
        const code = startCode(text)
        if (code) {
          const { data: c } = await db.from('ms_bale_codes').select('user_id, created_at').eq('code', code).maybeSingle()
          if (c && Date.now() - Date.parse(c.created_at as string) < 30 * 60_000) {
            await db.from('ms_bale_links').upsert({ user_id: c.user_id, chat_id: chat.id, bale_name: chatName(chat), linked_at: new Date().toISOString() })
            await db.from('ms_bale_codes').delete().eq('code', code)
            await send(chat.id, 'حساب بله شما به سامانهٔ مأموریت وصل شد ✅\nاز این پس کارت سفر، برنامهٔ روزانهٔ بازدید (ساعت ۷:۳۰) و یادآوری گزارش (ساعت ۲۰) همین‌جا فرستاده می‌شود.').catch(() => undefined)
          } else {
            await send(chat.id, 'این کد اتصال معتبر نیست یا منقضی شده است. در سامانه دوباره «اتصال به بله» را بزنید.').catch(() => undefined)
          }
          continue
        }
        if (isBareStart(text)) { await send(chat.id, 'برای اتصال، در سامانهٔ مأموریت دکمهٔ «اتصال به بله» را بزنید تا با کد اختصاصی شما به اینجا برگردید.').catch(() => undefined); continue }
        if (answered.has(chat.id)) continue
        answered.add(chat.id)
        const uid = await userOfChat(chat.id)
        const trip = uid ? await tripToday(uid) : null
        await send(chat.id, uid ? remindOnlyReply(trip ? await linkFor(trip) : '') : NOT_READ_REPLY).catch(() => undefined)
      } catch (e) {
        console.error('bale-bot update', e)
      }
    }
    if (last) await call('getUpdates', { offset: last + 1, timeout: 0, limit: 1 }).catch(() => undefined)
    return updates.length
  }

  /** a reminder of one mission to one chat; `trial` shows the first planned day when the trip does not cover today */
  async function brief(missionId: string, kind: 'morning' | 'night', chatId: number, trial: boolean): Promise<{ sent: boolean; day?: string; reason?: string }> {
    const { data: m } = await db.from('ms_missions').select('id, code, start_date, end_date, status, requester_id, master_project_id').eq('id', missionId).maybeSingle()
    if (!m) return { sent: false, reason: 'mission_not_found' }
    const all = await itemsOf(missionId)
    const today = tehranNow().day
    const inTrip = (m as Mission).start_date <= today && today <= (m as Mission).end_date
    if (!inTrip && !trial) return { sent: false, reason: 'not_today' }
    const day = inTrip ? today : all[0]?.day ?? (m as Mission).start_date
    const items = all.filter((s) => s.day === day)
    if (!items.length) return { sent: false, reason: 'no_stations' }
    const days = daysOf(m.start_date as string, m.end_date as string)
    const link = await linkFor(missionId)
    const head = inTrip ? '' : '🧪 پیام آزمایشی (امروز روز سفر نیست؛ اولین روز برنامه نشان داده شد)\n\n'
    ctx.kind = kind; ctx.ref = m.code as string
    let text: string | null
    if (kind === 'morning') {
      const pr = await projectOf(m.master_project_id as string | null)
      text = morningMessage(m.code as string, pr.short_name || pr.official_name || '', Math.max(1, days.indexOf(day) + 1), days.length, day, items, link)
    } else text = nightMessage(m.code as string, day, items, link)
    if (!text) return { sent: false, day, reason: 'all_reported' }
    await send(chatId, head + text)
    return { sent: true, day }
  }

  /** 07:30–12:00 the plan of the day, from 20:00 the reminder of unreported stations: once per person, mission and day */
  async function scheduled(): Promise<number> {
    const { day, minute } = tehranNow()
    const kind = minute >= 450 && minute < 720 ? 'morning' : minute >= 1200 ? 'night' : null
    if (!kind) return 0
    const { data: ms } = await db.from('ms_missions').select('id, requester_id').in('status', TRIP).lte('start_date', day).gte('end_date', day)
    let n = 0
    for (const m of (ms ?? []) as { id: string; requester_id: string }[]) {
      const parts = (((await db.from('ms_participants').select('user_id').eq('mission_id', m.id).not('user_id', 'is', null)).data ?? []) as { user_id: string }[]).map((p) => p.user_id)
      for (const uid of [...new Set([m.requester_id, ...parts])]) {
        const { data: done } = await db.from('ms_bale_sent').select('user_id').eq('mission_id', m.id).eq('user_id', uid).eq('kind', kind).eq('day', day).maybeSingle()
        if (done) continue
        const { data: l } = await db.from('ms_bale_links').select('chat_id').eq('user_id', uid).maybeSingle()
        if (!l) continue
        try {
          // marked first: a timer that runs again before the message is out must not send it twice
          const { error } = await db.from('ms_bale_sent').insert({ mission_id: m.id, user_id: uid, kind, day })
          if (error) continue
          const r = await brief(m.id, kind, l.chat_id as number, false)
          if (r.sent) n++
        } catch (e) { console.error('bale-bot reminder', e) }
      }
    }
    return n
  }

  /**
   * Every stage change of a mission (ms_events) to its requester, to Administrative Affairs and to the project executive
   * (the mission's approver and everyone with the executive role). Each event is marked first, so a timer that runs again
   * never sends it twice; only the last day's events are read, so a new installation does not replay old history.
   */
  async function stageNotices(): Promise<number> {
    const since = new Date(Date.now() - 24 * 3600_000).toISOString()
    const { data: evs } = await db.from('ms_events').select('id, mission_id, actor_id, event, comment, created_at')
      .in('event', Object.keys(STAGE_EVENT)).gte('created_at', since).order('created_at').limit(60)
    const list = (evs ?? []) as { id: string; mission_id: string; actor_id: string | null; event: string; comment: string | null }[]
    if (!list.length) return 0
    const { data: done } = await db.from('ms_bale_event_sent').select('event_id').in('event_id', list.map((e) => e.id))
    const sentIds = new Set(((done ?? []) as { event_id: string }[]).map((d) => d.event_id))
    const todo = list.filter((e) => !sentIds.has(e.id))
    if (!todo.length) return 0
    const { data: roles } = await db.from('ms_roles').select('user_id, role').in('role', ['executive', 'admin_affairs'])
    const staff = ((roles ?? []) as { user_id: string }[]).map((r) => r.user_id)
    if (linkBase === null) await linkFor('')
    let n = 0
    for (const e of todo) {
      // marked first: if sending fails half-way it is not retried into duplicates
      const { error } = await db.from('ms_bale_event_sent').insert({ event_id: e.id })
      if (error) continue
      const { data: m } = await db.from('ms_missions').select('id, code, requester_id, approver_id, master_project_id, status, claim_stage').eq('id', e.mission_id).maybeSingle()
      if (!m) continue
      const people = [...new Set([m.requester_id, m.approver_id, ...staff].filter(Boolean) as string[])]
      const { data: profs } = await db.from('profiles').select('id, full_name').in('id', [...people, ...(e.actor_id ? [e.actor_id] : [])])
      const nameOf = (id: string | null) => ((profs ?? []) as { id: string; full_name: string | null }[]).find((p) => p.id === id)?.full_name ?? ''
      const pr = await projectOf(m.master_project_id as string | null)
      ctx.kind = `stage:${e.event}`; ctx.ref = m.code as string
      const text = stageMessage({ code: m.code as string, project: pr.short_name || pr.official_name || '', event: e.event, actor: nameOf(e.actor_id), comment: e.comment ?? '',
        status: m.status as string, claimStage: (m.claim_stage as string | null) ?? null, requester: nameOf(m.requester_id as string), link: missionLink(linkBase ?? '', m.id as string) })
      if (!text) continue
      const { data: links } = await db.from('ms_bale_links').select('user_id, chat_id').in('user_id', people)
      for (const l of (links ?? []) as { chat_id: number }[]) {
        try { await send(l.chat_id, text); n++ } catch (err) { console.error('bale-bot notice', err) }
      }
    }
    return n
  }

  return { processUpdates, brief, scheduled, rememberLinkBase, stageNotices }
}
