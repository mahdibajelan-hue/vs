// The Bale (بله) bot of the executive's office — a bot of its own, separate from the missions bot.
//
//   BALE_OFFICE_BOT_TOKEN   the bot's token from @botfather in Bale — set on the server only, with
//                           deploy/server/function-secret.sh BALE_OFFICE_BOT_TOKEN (never in the database or the code)
//
// What it does (all through getUpdates; no public webhook is needed):
//   * an outside person writes to the bot and requests a meeting in a short conversation (logic.ts → converse);
//     the request lands in «تماس‌ها و درخواست‌های ملاقات» with channel «bale», and the answer of the office (accepted with
//     a time, moved, cancelled, rejected, referred) reaches them here from ofc_outbox;
//   * the executive and the office managers link their Bale chat (/start <code> from the module's settings) and get the
//     office's reminders — the same items as the bell — with buttons to confirm a meeting or decide a change request;
//     «/today» answers with today's agenda.
// Actions (POST JSON): tick (server timer, header x-cron-secret = IM_CRON_SECRET) · status · link · test (signed-in staff).

import { createClient } from 'npm:@supabase/supabase-js@2'
import { agendaText, chatName, converse, outboxText, quietNow, staffAction, staffMessage, startCode, submitted, type BaleUpdate, type Chat, type Draft, type Markup, type Note, type Step } from './logic.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const env = Deno.env.toObject()
  const token = env.BALE_OFFICE_BOT_TOKEN ?? ''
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
  const send = (chatId: number, text: string, markup?: Markup) => call('sendMessage', { chat_id: chatId, text, ...(markup ? { reply_markup: markup } : {}) })
  const kv = async (key: string) => ((await db.from('ofc_kv').select('value').eq('key', key).maybeSingle()).data as { value?: string } | null)?.value ?? ''
  const setKv = (key: string, value: string) => db.from('ofc_kv').upsert({ key, value, updated_at: new Date().toISOString() })

  /** the bot's @name, asked of Bale once and kept for the settings page */
  async function botName(): Promise<string> {
    let n = await kv('bot_username')
    if (!n && token) { try { n = ((await call('getMe', {})) as { username?: string }).username ?? ''; if (n) await setKv('bot_username', n) } catch { /* later */ } }
    return n
  }

  // ------------------------------------------------------------------ reading what was written to the bot
  async function processUpdates(): Promise<number> {
    const updates = ((await call('getUpdates', { timeout: 0, limit: 100 })) ?? []) as BaleUpdate[]
    let last = 0
    for (const up of updates) {
      last = Math.max(last, up.update_id)
      try { await handle(up) } catch (e) { console.error('office-bot update', e) }
    }
    if (last) await call('getUpdates', { offset: last + 1, timeout: 0, limit: 1 }).catch(() => undefined)
    return updates.length
  }

  const staffOf = async (chatId: number) => ((await db.from('ofc_bale_links').select('user_id').eq('chat_id', chatId).maybeSingle()).data as { user_id: string } | null)?.user_id ?? null

  async function handle(up: BaleUpdate) {
    // a button
    if (up.callback_query) {
      const cq = up.callback_query, chatId = cq.message?.chat?.id
      if (!chatId) return
      const act = staffAction(cq.data)
      if (act) {
        const { data } = await db.rpc('ofc_bot_act', { p_chat: chatId, p_action: act.action, p_id: act.id })
        await call('answerCallbackQuery', { callback_query_id: cq.id, text: String(data ?? '').slice(0, 190) }).catch(() => undefined)
        await send(chatId, String(data ?? 'انجام شد')).catch(() => undefined)
        return
      }
      await call('answerCallbackQuery', { callback_query_id: cq.id }).catch(() => undefined)
      if (cq.data === 'req:submit' || cq.data === 'req:cancel') await converseWith(chatId, cq.message?.chat, { text: cq.data })
      return
    }
    const msg = up.message, chat = msg?.chat
    if (!chat) return
    const text = msg?.text?.trim()

    // a staff member linking their chat
    const code = startCode(text)
    if (code) {
      const { data: c } = await db.from('ofc_bale_codes').select('user_id, created_at').eq('code', code).maybeSingle()
      if (c && Date.now() - Date.parse(c.created_at as string) < 30 * 60_000) {
        await db.from('ofc_bale_links').delete().eq('chat_id', chat.id)
        await db.from('ofc_bale_links').upsert({ user_id: c.user_id, chat_id: chat.id, bale_name: chatName(chat), linked_at: new Date().toISOString() })
        await db.from('ofc_bale_codes').delete().eq('code', code)
        // what is already in the bell is not sent again: only what comes from now on
        const { data: notes } = await db.rpc('ofc_notifications_for', { p_user: c.user_id })
        const rows = ((notes ?? []) as Note[]).map((n) => ({ user_id: c.user_id, note_id: n.id }))
        if (rows.length) await db.from('ofc_bale_sent').upsert(rows, { onConflict: 'user_id,note_id', ignoreDuplicates: true })
        await send(chat.id, 'حساب بلهٔ شما به دفتر مجری طرح در فرین وصل شد ✅\nاز این پس یادآوری جلسات، درخواست‌های تازه و موارد نیازمند تصمیم همین‌جا می‌آید.\n«/today» برنامهٔ امروز را نشان می‌دهد.').catch(() => undefined)
      } else {
        await send(chat.id, 'این کد اتصال معتبر نیست یا منقضی شده است. در فرین، تنظیمات دفتر، دوباره «اتصال به بله» را بزنید.').catch(() => undefined)
      }
      return
    }

    // staff: the agenda, else a short help (staff do not fill in the requesters' form)
    const uid = await staffOf(chat.id)
    if (uid) {
      if (text && /^(\/today|امروز|برنامه)$/.test(text)) {
        // Iran keeps +03:30 all year
        const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
        const dayStart = new Date(`${day}T00:00:00+03:30`)
        const { data } = await db.from('ofc_meetings').select('title, starts_at, ends_at, status, location, all_day, confidential')
          .gte('starts_at', dayStart.toISOString()).lt('starts_at', new Date(dayStart.getTime() + 86_400_000).toISOString())
          .in('status', ['pending', 'confirmed', 'done']).order('starts_at')
        const { data: role } = await db.rpc('ofc_role_of', { p_user: uid })
        const rows = ((data ?? []) as { title: string; confidential: boolean; starts_at: string; ends_at: string; status: string; location: string | null; all_day: boolean }[])
          .map((r) => (r.confidential && role !== 'executive' ? { ...r, title: 'وقت محرمانه', location: null } : r))
        await send(chat.id, agendaText(rows)).catch(() => undefined)
      } else {
        await send(chat.id, 'یادآوری‌های دفتر همین‌جا می‌آید. «/today» برنامهٔ امروز را نشان می‌دهد؛ ثبت و ویرایش در فرین انجام می‌شود.').catch(() => undefined)
      }
      return
    }

    // anyone else: the meeting-request conversation
    await converseWith(chat.id, chat, { text: text ?? '', phone: msg?.contact?.phone_number })
  }

  async function converseWith(chatId: number, chat: Chat | undefined, input: { text?: string; phone?: string }) {
    const { data: row } = await db.from('ofc_bale_chats').select('step, draft, last_request_id').eq('chat_id', chatId).maybeSingle()
    let open: string | null = null
    if (row?.last_request_id) {
      const { data: q } = await db.from('ofc_requests').select('code, status').eq('id', row.last_request_id).maybeSingle()
      if (q && ['new', 'awaiting_decision'].includes(q.status as string)) open = q.code as string
    }
    const turn = converse(((row?.step as Step) ?? 'idle'), ((row?.draft as Draft) ?? {}), input, open)
    await db.from('ofc_bale_chats').upsert({ chat_id: chatId, step: turn.step, draft: turn.submit ? {} : turn.draft, bale_name: chatName(chat), updated_at: new Date().toISOString() })
    if (turn.submit) {
      const d = turn.draft
      const details = [d.time ? `زمان پیشنهادی درخواست‌کننده: ${d.time}` : '', `ثبت از بله (${chatName(chat) || 'بدون نام'})`].filter(Boolean).join('\n')
      const { data: code, error } = await db.rpc('ofc_bot_new_request', { p_chat: chatId, p_name: d.name ?? '', p_org: d.org ?? '', p_role: d.role ?? '', p_phone: d.phone ?? '', p_subject: d.subject ?? '', p_details: details, p_mode: d.mode ?? 'in_person' })
      await send(chatId, error ? `ثبت نشد: ${error.message.replace(/^.*ERROR:\s*/, '')}` : submitted(String(code)), { remove_keyboard: true }).catch(() => undefined)
      return
    }
    if (turn.reply) await send(chatId, turn.reply, turn.markup).catch(() => undefined)
  }

  // ------------------------------------------------------------------ sending
  /** the requesters' news (ofc_outbox), oldest first */
  async function flushOutbox(): Promise<number> {
    const { data } = await db.from('ofc_outbox').select('id, chat_id, kind, payload, attempts').eq('status', 'queued').order('created_at').limit(30)
    let n = 0
    for (const o of (data ?? []) as { id: number; chat_id: number; kind: string; payload: Record<string, unknown>; attempts: number }[]) {
      const text = outboxText(o.kind, o.payload)
      if (!text) { await db.from('ofc_outbox').update({ status: 'failed', error: 'unknown kind' }).eq('id', o.id); continue }
      try {
        await send(o.chat_id, text)
        await db.from('ofc_outbox').update({ status: 'sent', sent_at: new Date().toISOString(), attempts: o.attempts + 1 }).eq('id', o.id)
        n++
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        await db.from('ofc_outbox').update({ attempts: o.attempts + 1, error: msg.slice(0, 300), status: o.attempts + 1 >= 5 ? 'failed' : 'queued' }).eq('id', o.id)
      }
    }
    return n
  }

  /** the office's reminders to linked staff: each item once; none at night (they wait for the morning) */
  async function staffReminders(): Promise<number> {
    if (quietNow()) return 0
    const site = await kv('site')
    const { data: links } = await db.from('ofc_bale_links').select('user_id, chat_id')
    let n = 0
    for (const l of (links ?? []) as { user_id: string; chat_id: number }[]) {
      const { data: notes } = await db.rpc('ofc_notifications_for', { p_user: l.user_id })
      const list = (notes ?? []) as Note[]
      if (!list.length) continue
      const { data: sent } = await db.from('ofc_bale_sent').select('note_id').eq('user_id', l.user_id).in('note_id', list.map((x) => x.id))
      const done = new Set(((sent ?? []) as { note_id: string }[]).map((s) => s.note_id))
      for (const note of list.filter((x) => !done.has(x.id)).slice(0, 10)) {
        // marked first: a second tick before the message is out must not send it twice
        const { error } = await db.from('ofc_bale_sent').insert({ user_id: l.user_id, note_id: note.id })
        if (error) continue
        const m = staffMessage(note, site ? `${site.replace(/\/+$/, '')}/office` : '')
        try { await send(l.chat_id, m.text, m.markup); n++ } catch (e) { console.error('office-bot reminder', e) }
      }
    }
    return n
  }

  // ------------------------------------------------------------------ entry points
  if (body.action === 'tick') {
    if (!env.IM_CRON_SECRET || req.headers.get('x-cron-secret') !== env.IM_CRON_SECRET) return json({ error: 'unauthorized' }, 401)
    if (!token) return json({ skipped: 'bot_not_configured' })
    try {
      await botName()
      const read = await processUpdates()
      const outbox = await flushOutbox()
      const reminders = await staffReminders()
      await setKv('last_tick', new Date().toISOString())
      return json({ ok: true, read, outbox, reminders })
    } catch (e) { return json({ error: e instanceof Error ? e.message : String(e) }, 502) }
  }

  // signed-in staff
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '')
  if (!jwt) return json({ error: 'unauthorized: no_token' }, 401)
  const userDb = createClient(env.SUPABASE_URL!, env.SUPABASE_ANON_KEY!, { global: { headers: { Authorization: `Bearer ${jwt}` } } })
  const { data: u } = await userDb.auth.getUser(jwt)
  if (!u?.user) return json({ error: 'unauthorized' }, 401)
  const { data: role } = await userDb.rpc('ofc_role')
  if (!role) return json({ error: 'not_office_member' }, 403)

  if (body.action === 'status') {
    // the app's own address, for the «باز کردن در فرین» button of reminders
    if (typeof body.site === 'string' && /^https:\/\/[^\s"'<>/]{3,200}\/?$/.test(body.site)) { if ((await kv('site')) !== body.site) await setKv('site', body.site) }
    return json({ configured: !!token, bot: token ? await botName() : '' })
  }
  if (!token) return json({ error: 'bot_not_configured' }, 400)
  try {
    if (body.action === 'link') {
      const read = await processUpdates()
      const { data: l } = await db.from('ofc_bale_links').select('bale_name').eq('user_id', u.user.id).maybeSingle()
      return json({ linked: !!l, baleName: l?.bale_name ?? '', read })
    }
    if (body.action === 'test') {
      const { data: l } = await db.from('ofc_bale_links').select('chat_id').eq('user_id', u.user.id).maybeSingle()
      if (!l) return json({ error: 'not_linked' }, 400)
      await send(l.chat_id as number, 'پیام آزمایشی دفتر مجری طرح: اتصال ربات بله درست کار می‌کند ✅')
      return json({ sent: true })
    }
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 502)
  }
  return json({ error: 'unknown_action' }, 400)
})
