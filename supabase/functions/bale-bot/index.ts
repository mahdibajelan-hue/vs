// The Bale (بله) bot of the missions module: links a Farin user to their Bale chat and sends them their travel cards.
//
//   BALE_BOT_TOKEN      the bot's token from @botfather in Bale — set on the server with
//                       deploy/server/function-secret.sh BALE_BOT_TOKEN (never stored in the database or the code)
//   BALE_BOT_USERNAME   optional, default igedc_mission_bot
//
// Actions (POST JSON, signed-in user): status · link · test · send_photo {missionId, image, caption, to?: user ids, ticketId?, greet?} · notify_issue {requestId}
//   · poll (read what travellers sent now) · brief_now {missionId, kind: morning|night} (a trial brief to the caller)
//   tick — the server's one-minute timer (header x-cron-secret = IM_CRON_SECRET): reads what travellers sent, and sends
//   the 07:30 brief and the 20:00 summary of the visit plan once per person and day.
// Linking uses getUpdates (no public webhook is needed): the user taps «شروع» on ble.ir/<bot>?start=<code>, then the app
// calls «link»; every pending «/start <code>» is matched to its one-time code (ms_bale_new_code) and the updates are confirmed.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { byShort, chatName, incomingOf, isBareStart, issueMessage, likelyStation, morningMessage, nightMessage, NOT_READ_REPLY, parseCallback, pickKeyboard, resultKeyboard, startCode, tehranNow, TICKET_GREETING, ticketFileKind, type BaleCallback, type BaleUpdate, type Incoming, type Station, type TicketLine } from './logic.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret' }
/** the statuses of a trip under way: the plan is followed and reported on */
const TRIP = ['approved', 'debrief']
const NO_TRIP_REPLY = 'پیام شما رسید، اما مأموریت در جریانی برای شما پیدا نشد. ارسال گزارش در بله برای مأموریت‌های «تأییدشده» یا «در حال گزارش‌گیری» است که برنامهٔ بازدید دارند.'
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
  async function call(method: string, payload: Record<string, unknown>) {
    const r = await fetch(api(method), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.ok === false) throw new Error(`bale_${method}_failed: ${j.description ?? r.status}`)
    return j.result
  }
  const send = (chatId: number, text: string, markup?: unknown) => call('sendMessage', { chat_id: chatId, text, ...(markup ? { reply_markup: markup } : {}) })
  const plan = makePlan(db, call, send, token, env)

  // the server's timer: no user, its own key
  if (body.action === 'tick') {
    if (!env.IM_CRON_SECRET || req.headers.get('x-cron-secret') !== env.IM_CRON_SECRET) return json({ error: 'unauthorized' }, 401)
    if (!token) return json({ error: 'bot_not_configured' }, 400)
    try {
      const read = await plan.processUpdates()
      const briefs = await plan.scheduled()
      return json({ ok: true, read, briefs })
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
    const l = await linkOf(me)
    return json({ configured: !!token, bot, linked: !!l, baleName: l?.bale_name ?? '' })
  }
  if (!token) return json({ error: 'bot_not_configured' }, 400)

  try {
    if (body.action === 'link' || body.action === 'poll') {
      // every pending update: «/start <code>» links, button presses and trip messages are handled, the rest answered once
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
      const r = await plan.brief(missionId, kind, l.chat_id, true)
      return json(r)
    }

    if (body.action === 'test') {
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
      const { data: m } = await db.from('ms_missions').select('requester_id').eq('id', missionId).maybeSingle()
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
        if (!r.ok || j.ok === false) throw new Error(`bale_${method}_failed: ${j.description ?? r.status}`)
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
type Send = (chatId: number, text: string, markup?: unknown) => Promise<unknown>
interface Mission { id: string; code: string; start_date: string; end_date: string; status: string; requester_id: string; master_project_id: string | null }

function makePlan(db: Db, call: Call, send: Send, token: string, env: Record<string, string>) {
  const userOfChat = async (chatId: number) => ((await db.from('ms_bale_links').select('user_id').eq('chat_id', chatId).maybeSingle()).data as { user_id: string } | null)?.user_id ?? null
  const daysOf = (a: string, b: string) => { const out: string[] = []; for (let t = Date.parse(`${a}T12:00:00Z`); t <= Date.parse(`${b}T12:00:00Z`) && out.length < 60; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10)); return out }
  const itemsOf = async (missionId: string): Promise<Station[]> =>
    (((await db.from('ms_plan_items').select('id, day, start_time, minutes, title, status, checklist, note').eq('mission_id', missionId).order('day').order('start_time')).data ?? []) as Record<string, unknown>[])
      .map((r) => ({ id: r.id as string, day: r.day as string, startTime: r.start_time as string, minutes: r.minutes as number, title: r.title as string, status: r.status as string, checklist: (r.checklist as { text: string }[]) ?? [], note: r.note as string }))
  const projectOf = async (id: string | null) => id ? (((await db.from('master_projects').select('short_name, official_name').eq('id', id).maybeSingle()).data ?? {}) as { short_name?: string; official_name?: string }) : {}

  /** the day of the plan shown for «today»: today when the trip covers it, else (a trial) the first day that has stations */
  function dayFor(m: Mission, items: Station[], today: string): { day: string; trial: boolean } {
    if (m.start_date <= today && today <= m.end_date) return { day: today, trial: false }
    return { day: items[0]?.day ?? m.start_date, trial: true }
  }

  /** the trip a traveller is on: under way today first; otherwise (a trial) their latest trip with a plan */
  async function activeMission(uid: string, today: string): Promise<Mission | null> {
    const ids = (((await db.from('ms_participants').select('mission_id').eq('user_id', uid)).data ?? []) as { mission_id: string }[]).map((p) => p.mission_id)
    const or = `requester_id.eq.${uid}${ids.length ? `,id.in.(${ids.join(',')})` : ''}`
    const { data } = await db.from('ms_missions').select('id, code, start_date, end_date, status, requester_id, master_project_id').in('status', TRIP).or(or).order('start_date', { ascending: false }).limit(10)
    const list = (data ?? []) as Mission[]
    const now = list.find((m) => m.start_date <= today && today <= m.end_date)
    if (now) return now
    for (const m of list) if ((await db.from('ms_plan_items').select('id', { count: 'exact', head: true }).eq('mission_id', m.id)).count) return m
    return null
  }

  async function transcribe(bytes: Uint8Array, mime: string): Promise<string> {
    if (!env.IM_CRON_SECRET) return ''
    try {
      let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      const r = await fetch(`${env.SUPABASE_URL}/functions/v1/mission-ai`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'x-cron-secret': env.IM_CRON_SECRET },
        body: JSON.stringify({ task: 'transcribe', payload: { audio: btoa(bin), mime, lang: 'fa' } }),
      })
      const j = await r.json().catch(() => ({}))
      return typeof j.text === 'string' ? j.text.trim().slice(0, 3000) : ''
    } catch { return '' }
  }

  /** a text, voice, photo, location or file from a traveller: kept in the inbox, then «which station?» */
  async function onIncoming(uid: string, chatId: number, inc: Incoming): Promise<boolean> {
    const { day: today, minute } = tehranNow()
    const m = await activeMission(uid, today)
    if (!m) return false
    let filePath: string | null = null, body = inc.body
    if (inc.fileId) {
      const f = (await call('getFile', { file_id: inc.fileId })) as { file_path?: string; file_size?: number }
      if (f?.file_path && (f.file_size ?? 0) < 20_000_000) {
        const r = await fetch(`https://tapi.bale.ai/file/bot${token}/${f.file_path}`)
        if (r.ok) {
          const bytes = new Uint8Array(await r.arrayBuffer())
          filePath = `${m.id}/bale/${crypto.randomUUID()}.${inc.ext || 'bin'}`
          const up = await db.storage.from('mission-evidence').upload(filePath, new Blob([bytes], { type: inc.mime }), { contentType: inc.mime })
          if (up.error) filePath = null
          if (inc.kind === 'voice' && !body) body = await transcribe(bytes, inc.mime || 'audio/ogg')
        }
      }
    }
    const { data: row, error } = await db.from('ms_bale_inbox').insert({ mission_id: m.id, user_id: uid, chat_id: chatId, kind: inc.kind, body, file_path: filePath, mime: inc.mime ?? '', lat: inc.lat ?? null, lng: inc.lng ?? null }).select('id').single()
    if (error || !row) throw new Error(error?.message ?? 'inbox_insert_failed')
    const all = await itemsOf(m.id)
    const { day } = dayFor(m, all, today)
    const items = all.filter((s) => s.day === day)
    const heard = inc.kind === 'voice' ? (body ? `\n🎙 متن پیام: «${body.slice(0, 300)}»` : '\n🎙 پیام صوتی ذخیره شد (متن آن آماده نشد).') : ''
    if (!items.length) await send(chatId, `دریافت شد ✔️ (مأموریت ${m.code})${heard}\nامروز ایستگاهی در برنامه نیست؛ در صندوق مأموریت ماند و در سامانه به ایستگاه وصل می‌شود.`)
    else await send(chatId, `دریافت شد ✔️ (مأموریت ${m.code})${heard}\nمال کدام ایستگاه است؟`, pickKeyboard(row.id as number, items, day === today ? likelyStation(items, minute) : null))
    return true
  }

  async function onCallback(cb: BaleCallback): Promise<void> {
    const answer = (text: string) => call('answerCallbackQuery', { callback_query_id: cb.id, text }).catch(() => undefined)
    const chatId = cb.message?.chat?.id ?? cb.from?.id
    const p = parseCallback(cb.data)
    const uid = chatId ? await userOfChat(chatId) : null
    if (!p || !uid || !chatId) { await answer('این دکمه دیگر معتبر نیست.'); return }
    if (p.t === 'a') {
      const { data: r } = await db.from('ms_bale_inbox').select('id, mission_id, user_id, status').eq('id', p.inbox).maybeSingle()
      if (!r || r.user_id !== uid) { await answer('پیام پیدا نشد.'); return }
      if (r.status !== 'new') { await answer('این پیام قبلاً ثبت شده است.'); return }
      if (!p.item) { await answer('در صندوق ماند'); await send(chatId, '📥 در صندوق مأموریت ماند؛ در صفحهٔ مأموریت می‌توانید به ایستگاه وصلش کنید.'); return }
      const it = byShort(await itemsOf(r.mission_id as string), p.item)
      if (!it) { await answer('ایستگاه پیدا نشد.'); return }
      const { error } = await db.rpc('ms_bale_attach_core', { p_inbox: r.id, p_item: it.id, p_by: uid })
      if (error) { await answer('ثبت نشد'); throw new Error(error.message) }
      await answer('ثبت شد')
      await send(chatId, `📌 به ایستگاه «${it.title}» وصل شد.`)
      return
    }
    const m = await activeMission(uid, tehranNow().day)
    const it = m ? byShort(await itemsOf(m.id), p.item) : null
    if (!m || !it) { await answer('ایستگاه پیدا نشد.'); return }
    await db.from('ms_plan_items').update({ status: p.result, done_at: new Date().toISOString(), done_by: uid, updated_at: new Date().toISOString() }).eq('id', it.id)
    const label = p.result === 'done' ? '✅ انجام شد' : p.result === 'partial' ? '⚠️ ناقص' : '❌ انجام نشد'
    await answer(label)
    await send(chatId, `${label} — «${it.title}»${p.result === 'done' ? '' : '\nدلیل یا توضیح را همین‌جا بنویسید یا صوتی بفرستید.'}`)
  }

  async function processUpdates(): Promise<number> {
    const updates = ((await call('getUpdates', { timeout: 0, limit: 100 })) ?? []) as (BaleUpdate & { callback_query?: BaleCallback; message?: Record<string, unknown> & BaleUpdate['message'] })[]
    let last = 0
    const answered = new Set<number>()
    for (const up of updates) {
      last = Math.max(last, up.update_id)
      try {
        if (up.callback_query) { await onCallback(up.callback_query); continue }
        const msg = up.message, chat = msg?.chat
        if (!chat) continue
        const text = msg?.text
        const code = startCode(text)
        if (code) {
          const { data: c } = await db.from('ms_bale_codes').select('user_id, created_at').eq('code', code).maybeSingle()
          if (c && Date.now() - Date.parse(c.created_at as string) < 30 * 60_000) {
            await db.from('ms_bale_links').upsert({ user_id: c.user_id, chat_id: chat.id, bale_name: chatName(chat), linked_at: new Date().toISOString() })
            await db.from('ms_bale_codes').delete().eq('code', code)
            await send(chat.id, 'حساب بله شما به سامانهٔ مأموریت وصل شد ✅\nاز این پس کارت سفر، برنامهٔ روزانهٔ بازدید و یادآوری گزارش شب همین‌جا فرستاده می‌شود؛ در سفر هم می‌توانید نکته، عکس، صدا یا موقعیت را همین‌جا بفرستید.').catch(() => undefined)
          } else {
            await send(chat.id, 'این کد اتصال معتبر نیست یا منقضی شده است. در سامانه دوباره «اتصال به بله» را بزنید.').catch(() => undefined)
          }
          continue
        }
        if (isBareStart(text)) { await send(chat.id, 'برای اتصال، در سامانهٔ مأموریت دکمهٔ «اتصال به بله» را بزنید تا با کد اختصاصی شما به اینجا برگردید.').catch(() => undefined); continue }
        const uid = await userOfChat(chat.id)
        const inc = incomingOf(msg)
        if (uid && inc && await onIncoming(uid, chat.id, inc)) continue
        if (!answered.has(chat.id)) {
          answered.add(chat.id)
          await send(chat.id, uid ? NO_TRIP_REPLY : NOT_READ_REPLY).catch(() => undefined)
        }
      } catch (e) {
        console.error('bale-bot update', e)
      }
    }
    if (last) await call('getUpdates', { offset: last + 1, timeout: 0, limit: 1 }).catch(() => undefined)
    return updates.length
  }

  /** the brief of one mission to one chat; `trial` shows the first planned day when the trip does not cover today */
  async function brief(missionId: string, kind: 'morning' | 'night', chatId: number, trial: boolean): Promise<{ sent: boolean; day?: string; reason?: string }> {
    const { data: m } = await db.from('ms_missions').select('id, code, start_date, end_date, status, requester_id, master_project_id').eq('id', missionId).maybeSingle()
    if (!m) return { sent: false, reason: 'mission_not_found' }
    const all = await itemsOf(missionId)
    const today = tehranNow().day
    const { day, trial: off } = dayFor(m as Mission, all, today)
    if (off && !trial) return { sent: false, reason: 'not_today' }
    const items = all.filter((s) => s.day === day)
    if (!items.length) return { sent: false, reason: 'no_stations' }
    const days = daysOf(m.start_date as string, m.end_date as string)
    const pr = await projectOf(m.master_project_id as string | null)
    const head = off ? '🧪 پیام آزمایشی (روز سفر امروز نیست؛ اولین روز برنامه نشان داده شد)\n\n' : ''
    const text = kind === 'morning'
      ? morningMessage(m.code as string, pr.short_name || pr.official_name || '', Math.max(1, days.indexOf(day) + 1), days.length, day, items)
      : nightMessage(m.code as string, day, items)
    const kb = resultKeyboard(items)
    await send(chatId, head + text, kb.inline_keyboard.length ? kb : undefined)
    return { sent: true, day }
  }

  /** 07:30–12:00 the morning brief, from 20:00 the night summary: once per person, mission and day */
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
          const r = await brief(m.id, kind, l.chat_id as number, false)
          // a day without stations is also marked, so it is not looked at again every minute
          await db.from('ms_bale_sent').insert({ mission_id: m.id, user_id: uid, kind, day })
          if (r.sent) n++
        } catch (e) { console.error('bale-bot brief', e) }
      }
    }
    return n
  }

  return { processUpdates, brief, scheduled }
}
