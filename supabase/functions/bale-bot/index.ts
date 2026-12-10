// The Bale (بله) bot of the missions module: links a Farin user to their Bale chat and sends them their travel cards.
//
//   BALE_BOT_TOKEN      the bot's token from @botfather in Bale — set on the server with
//                       deploy/server/function-secret.sh BALE_BOT_TOKEN (never stored in the database or the code)
//   BALE_BOT_USERNAME   optional, default igedc_mission_bot
//
// Actions (POST JSON, signed-in user): status · link · test · send_photo {missionId, image, caption, to?: user ids, ticketId?, greet?} · notify_issue {requestId}
// Linking uses getUpdates (no public webhook is needed): the user taps «شروع» on ble.ir/<bot>?start=<code>, then the app
// calls «link»; every pending «/start <code>» is matched to its one-time code (ms_bale_new_code) and the updates are confirmed.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { chatName, isBareStart, issueMessage, NOT_READ_REPLY, startCode, TICKET_GREETING, ticketFileKind, type BaleUpdate, type TicketLine } from './logic.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const env = Deno.env.toObject()
  const token = env.BALE_BOT_TOKEN ?? ''
  const bot = env.BALE_BOT_USERNAME || 'igedc_mission_bot'
  const api = (m: string) => `https://tapi.bale.ai/bot${token}/${m}`
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* empty */ }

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
  const db = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const linkOf = async (id: string) => (await db.from('ms_bale_links').select('chat_id, bale_name').eq('user_id', id).maybeSingle()).data as { chat_id: number; bale_name: string } | null

  if (body.action === 'status') {
    const l = await linkOf(me)
    return json({ configured: !!token, bot, linked: !!l, baleName: l?.bale_name ?? '' })
  }
  if (!token) return json({ error: 'bot_not_configured' }, 400)

  async function call(method: string, payload: Record<string, unknown>) {
    const r = await fetch(api(method), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.ok === false) throw new Error(`bale_${method}_failed: ${j.description ?? r.status}`)
    return j.result
  }
  const send = (chatId: number, text: string) => call('sendMessage', { chat_id: chatId, text })

  try {
    if (body.action === 'link') {
      // read every pending update, link the «/start <code>» ones, then confirm them all
      const updates = (await call('getUpdates', { timeout: 0, limit: 100 })) as BaleUpdate[]
      let last = 0
      const answered = new Set<number>()
      for (const up of updates ?? []) {
        last = Math.max(last, up.update_id)
        const text = up.message?.text, chat = up.message?.chat
        if (!chat) continue
        const code = startCode(text)
        if (code) {
          const { data: c } = await db.from('ms_bale_codes').select('user_id, created_at').eq('code', code).maybeSingle()
          if (c && Date.now() - Date.parse(c.created_at) < 30 * 60_000) {
            await db.from('ms_bale_links').upsert({ user_id: c.user_id, chat_id: chat.id, bale_name: chatName(chat), linked_at: new Date().toISOString() })
            await db.from('ms_bale_codes').delete().eq('code', code)
            await send(chat.id, 'حساب بله شما به سامانهٔ مأموریت وصل شد ✅\nاز این پس کارت سفر و اطلاعات بلیت مأموریت‌هایتان همین‌جا فرستاده می‌شود.').catch(() => undefined)
          } else {
            await send(chat.id, 'این کد اتصال معتبر نیست یا منقضی شده است. در سامانه دوباره «اتصال به بله» را بزنید.').catch(() => undefined)
          }
        } else if (isBareStart(text)) {
          await send(chat.id, 'برای اتصال، در سامانهٔ مأموریت دکمهٔ «اتصال به بله» را بزنید تا با کد اختصاصی شما به اینجا برگردید.').catch(() => undefined)
        } else if (!answered.has(chat.id)) {
          // nobody reads what is written to the bot: say so once, and where to turn instead
          answered.add(chat.id)
          await send(chat.id, NOT_READ_REPLY).catch(() => undefined)
        }
      }
      if (last) await call('getUpdates', { offset: last + 1, timeout: 0, limit: 1 }).catch(() => undefined)
      const l = await linkOf(me)
      return json({ linked: !!l, baleName: l?.bale_name ?? '' })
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
