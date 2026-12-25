// The executive's office in Bale. It speaks through «ندا», the one Farin bot:
//
//   BALE_BOT_TOKEN          «ندا». Its messages are read by the «bale-bot» function, which hands the office's to this
//                           one (action «update»).
//   BALE_OLD_BOT_TOKEN      the old «ندا», only while it moves to its new bot: a message the new bot cannot deliver (the
//                           person has not opened it yet) goes through the old one with a pointer to the new one.
//
// What it does:
//   * an outside person introduces themselves once, then uses a menu: a meeting, a phone call back, a message, the state
//     of their requests (and withdrawing one still under review) (logic.ts → converse);
//     the request lands in «تماس‌ها و درخواست‌های ملاقات» with channel «bale», and the answer of the office (accepted with
//     a time, moved, cancelled, rejected, referred) reaches them here from ofc_outbox;
//   * the executive and the office managers link their Bale chat (/start <code> from the module's settings) and get the
//     office's reminders — the same items as the bell — with buttons to confirm a meeting or decide a change request;
//     «/today» answers with today's agenda.
// Actions (POST JSON): tick (server timer, header x-cron-secret = IM_CRON_SECRET) · status · link · invites · test (signed-in staff).

import { createClient } from 'npm:@supabase/supabase-js@2'
import { botUsername } from '../bale-bot/botName.ts'
import { sendThroughOld } from '../bale-bot/moved.ts'
import { flushSmsOutbox } from '../sms/send.ts'
import { agendaText, cancelCode, helpText, isHelp, isHomeMarkup, inviteReply, inviteToken, outboxMarkup, profileField, chatName, converse, menuChoice, menuMarkup, outboxText, setNedaUser, staffMarkup, TODAY, quietNow, staffAction, staffMessage, startCode, submitted, trackMessage, type BaleUpdate, type Chat, type Draft, type Markup, type Note, type Profile, type Step, type TrackRow } from './logic.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const env = Deno.env.toObject()
  const token = env.BALE_BOT_TOKEN ?? ''
  const neda = !!token
  const oldToken = (env.BALE_OLD_BOT_TOKEN ?? '').trim() !== token ? (env.BALE_OLD_BOT_TOKEN ?? '').trim() : ''
  const api = (m: string) => `https://tapi.bale.ai/bot${token}/${m}`
  const nedaName = await botUsername(token, env.BALE_BOT_USERNAME || 'Neda_OfficialBot')
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* empty */ }
  const db = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })

  /** what the next messages are about, for the history in the app (set before a send; «reply» by default) */
  let ctx: { kind: string; ref?: string | null } = { kind: 'reply' }
  /** one row of the Bale history per message sent (bale_log); a failure here never stops the message itself */
  const logSend = (chatId: unknown, method: string, text: string, ok: boolean, error?: string) =>
    db.from('bale_log').insert({ bot: 'office', chat_id: Number(chatId), method, kind: ctx.kind, ref: ctx.ref ?? null, preview: text, ok, error: error ?? null })
      .then(({ error: e }) => { if (e) console.error('office-bot log', e.message) }, () => undefined)
  async function call(method: string, payload: Record<string, unknown>) {
    const r = await fetch(api(method), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    const j = await r.json().catch(() => ({}))
    const failed = !r.ok || j.ok === false
    // during the move: a chat that has not opened the new «ندا» yet gets the message from the old one, with the pointer
    if (failed && oldToken && method === 'sendMessage' && payload.chat_id != null) {
      try { const res = await sendThroughOld(db, oldToken, nedaName, payload); await logSend(payload.chat_id, method, `[ربات قبلی] ${String(payload.text ?? '')}`, true); return res } catch { /* report the first failure */ }
    }
    if (method.startsWith('send') && payload.chat_id != null) await logSend(payload.chat_id, method, String(payload.text ?? payload.caption ?? ''), !failed, failed ? String(j.description ?? r.status) : undefined)
    if (failed) throw new Error(`bale_${method}_failed: ${j.description ?? r.status}`)
    return j.result
  }
  const send = (chatId: number, text: string, markup?: Markup) => call('sendMessage', { chat_id: chatId, text, ...(markup ? { reply_markup: markup } : {}) })
  /** a picture (from the office bucket) with its caption; the buttons ride on the picture */
  async function sendPhoto(chatId: number, path: string, caption: string, markup?: Markup) {
    const { data: file, error } = await db.storage.from('office').download(path)
    if (error || !file) throw new Error(`card_missing: ${error?.message ?? path}`)
    const form = new FormData()
    form.append('chat_id', String(chatId))
    form.append('photo', new File([file], path.split('/').pop() ?? 'card.png', { type: 'image/png' }))
    form.append('caption', caption)
    if (markup) form.append('reply_markup', JSON.stringify(markup))
    const r = await fetch(api('sendPhoto'), { method: 'POST', body: form })
    const j = await r.json().catch(() => ({}))
    const failed = !r.ok || j.ok === false
    await logSend(chatId, 'sendPhoto', `[کارت دعوت] ${caption}`, !failed, failed ? String(j.description ?? r.status) : undefined)
    if (failed) throw new Error(`bale_sendPhoto_failed: ${j.description ?? r.status}`)
    return j.result
  }
  const kv = async (key: string) => ((await db.from('ofc_kv').select('value').eq('key', key).maybeSingle()).data as { value?: string } | null)?.value ?? ''
  const setKv = (key: string, value: string) => db.from('ofc_kv').upsert({ key, value, updated_at: new Date().toISOString() })

  /** the bot's @name, asked of Bale once and kept for the settings page */
  async function botName(): Promise<string> {
    if (nedaName && (await kv('bot_username')) !== nedaName) await setKv('bot_username', nedaName)
    return nedaName
  }

  // ------------------------------------------------------------------ what «ندا» hands over
  /** the Farin user of a chat (its one link to «ندا»), and whether he is of the executive's office */
  const userOf = async (chatId: number) => ((await db.from('ms_bale_links').select('user_id').eq('chat_id', chatId).limit(1).maybeSingle()).data as { user_id: string } | null)?.user_id ?? null
  const staffOf = async (chatId: number) => {
    const uid = await userOf(chatId)
    if (!uid) return uid
    const { data: r } = await db.rpc('ofc_role_of', { p_user: uid })
    return r ? uid : null
  }

  async function handle(up: BaleUpdate) {
    ctx = { kind: 'reply' }
    // a linked Farin user also gets the «ندا» buttons (today's mission, his work in Farin) under the office's menu
    if (neda) { const cid = up.callback_query?.message?.chat?.id ?? up.message?.chat?.id; setNedaUser(!!(cid && await userOf(cid))) }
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
      const iv = inviteReply(cq.data)
      if (iv) {
        const { data } = await db.rpc('ofc_bot_invite_reply', { p_chat: chatId, p_id: iv.id, p_yes: iv.yes })
        await call('answerCallbackQuery', { callback_query_id: cq.id, text: String(data ?? '').slice(0, 190) }).catch(() => undefined)
        await send(chatId, String(data ?? 'ثبت شد')).catch(() => undefined)
        return
      }
      const cx = cancelCode(cq.data)
      if (cx) {
        const { data } = await db.rpc('ofc_bot_cancel_request', { p_chat: chatId, p_code: cx })
        await call('answerCallbackQuery', { callback_query_id: cq.id, text: String(data ?? '').slice(0, 190) }).catch(() => undefined)
        await send(chatId, String(data ?? ''), menuMarkup()).catch(() => undefined)
        return
      }
      await call('answerCallbackQuery', { callback_query_id: cq.id }).catch(() => undefined)
      if (cq.data === 'req:submit' || cq.data === 'req:cancel' || profileField(cq.data)) await converseWith(chatId, cq.message?.chat, { text: cq.data }, !!(await staffOf(chatId)))
      return
    }
    const msg = up.message, chat = msg?.chat
    if (!chat) return
    const text = msg?.text?.trim()

    // someone opening the bot from their personal meeting invitation: the invitation comes at once
    const inv = inviteToken(text)
    if (inv) {
      const { data: r } = await db.rpc('ofc_bot_invite_claim', { p_token: inv, p_chat: chat.id, p_bale_name: chatName(chat) })
      if (!r) { await send(chat.id, 'این پیوند دعوت معتبر نیست یا جلسه لغو شده است.', menuMarkup()).catch(() => undefined); return }
      if (r === 'ok') {
        await send(chat.id, 'سلام 🌿 اینجا دفتر مجری طرح است. دعوت‌نامهٔ شما در پیام بعد می‌آید.', menuMarkup()).catch(() => undefined)
        await db.rpc('ofc_queue_invites'); await flushOutbox()
      } else {
        await send(chat.id, r === 'already' ? 'دعوت‌نامهٔ این جلسه پیش‌تر برای شما فرستاده شده است.' : 'سلام 🌿 اینجا دفتر مجری طرح است. دعوت‌نامهٔ جلسه پس از قطعی شدن زمان آن همین‌جا برای شما می‌آید.', menuMarkup()).catch(() => undefined)
      }
      return
    }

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

    // staff: the agenda; the menu buttons and a conversation already under way work for them as for anyone
    const uid = await staffOf(chat.id)
    if (uid) {
      const { data: st } = await db.from('ofc_bale_chats').select('step').eq('chat_id', chat.id).maybeSingle()
      const midFlow = !!st?.step && !['idle', 'menu'].includes(String(st.step))
      if ((text && (menuChoice(text) || midFlow)) || (midFlow && msg?.contact)) { await converseWith(chat.id, chat, { text, phone: msg?.contact?.phone_number }, true); return }
      if (isHelp(text)) { await send(chat.id, helpText(neda, true), staffMarkup()).catch(() => undefined); return }
      if (text && (/^(\/today|امروز|برنامه|برنامهٔ امروز)$/.test(text) || text === TODAY)) {
        // Iran keeps +03:30 all year
        const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
        const dayStart = new Date(`${day}T00:00:00+03:30`)
        const { data } = await db.from('ofc_meetings').select('title, starts_at, ends_at, status, location, all_day, confidential')
          .eq('scope', 'office').gte('starts_at', dayStart.toISOString()).lt('starts_at', new Date(dayStart.getTime() + 86_400_000).toISOString())
          .in('status', ['pending', 'confirmed', 'done']).order('starts_at')
        const { data: role } = await db.rpc('ofc_role_of', { p_user: uid })
        const rows = ((data ?? []) as { title: string; confidential: boolean; starts_at: string; ends_at: string; status: string; location: string | null; all_day: boolean }[])
          .map((r) => (r.confidential && role !== 'executive' ? { ...r, title: 'وقت محرمانه', location: null } : r))
        await send(chat.id, agendaText(rows), staffMarkup()).catch(() => undefined)
      } else {
        await send(chat.id, `یادآوری‌های دفتر همین‌جا می‌آید. «${TODAY}» برنامهٔ امروز را نشان می‌دهد؛ ثبت و ویرایش جلسات در فرین انجام می‌شود.`, staffMarkup()).catch(() => undefined)
      }
      return
    }

    // anyone else: the meeting-request conversation
    await converseWith(chat.id, chat, { text: text ?? '', phone: msg?.contact?.phone_number })
  }

  /** what Farin knows of a linked user: always read afresh (the office's copy of an outsider's details is not used) */
  async function farinProfile(uid: string): Promise<Profile | null> {
    const { data: p } = await db.from('profiles').select('full_name, organization, position_title, phone').eq('id', uid).maybeSingle()
    if (!p?.full_name) return null
    const [{ data: lvl }, { data: team }] = await Promise.all([
      db.rpc('esg_level', { p_user: uid }).then((r) => r, () => ({ data: null })),
      db.from('master_project_team').select('project_id, position_title').eq('user_id', uid).limit(20),
    ])
    const rows = (team ?? []) as { project_id: string; position_title: string | null }[]
    const ids = [...new Set(rows.map((r) => r.project_id))]
    const { data: prj } = ids.length ? await db.from('master_projects').select('id, official_name').in('id', ids) : { data: [] }
    const nameOf = new Map(((prj ?? []) as { id: string; official_name: string | null }[]).map((x) => [x.id, x.official_name ?? '']))
    const posts = rows.map((r) => [r.position_title, nameOf.get(r.project_id)].filter(Boolean).join(' — ')).filter(Boolean)
    return {
      name: String(p.full_name), org: String(p.organization ?? ''), role: String(p.position_title ?? ''), phone: p.phone ? String(p.phone) : null,
      farin: { level: typeof lvl === 'number' ? lvl : null, posts: [...new Set(posts)], site: (await kv('site')).replace(/\/+$/, '') || undefined },
    }
  }

  async function converseWith(chatId: number, chat: Chat | undefined, input: { text?: string; phone?: string }, staff = false) {
    const { data: row } = await db.from('ofc_bale_chats').select('step, draft, profile').eq('chat_id', chatId).maybeSingle()
    let profile = ((row?.profile as Profile) ?? {}) as Profile
    // a Farin user writing through «ندا» is not asked to introduce himself: his Farin profile is it
    if (neda) {
      const uid = await userOf(chatId)
      const fp = uid ? await farinProfile(uid) : null
      if (fp) profile = fp
    }
    const turn = converse(((row?.step as Step) ?? 'idle'), ((row?.draft as Draft) ?? {}), profile, input)
    const prof = turn.profile ?? profile
    // the staff keep their own keyboard (with today's agenda) whenever a conversation returns to the menu
    if (staff && isHomeMarkup(turn.markup)) turn.markup = staffMarkup()
    const home = () => (staff ? staffMarkup() : menuMarkup())
    const { farin: _farin, ...kept } = prof
    await db.from('ofc_bale_chats').upsert({ chat_id: chatId, step: turn.step, draft: turn.submit ? {} : turn.draft, profile: kept, bale_name: chatName(chat), updated_at: new Date().toISOString() })
    if (turn.submit) {
      const d = turn.draft
      const details = [d.time ? `زمان مناسب از نظر درخواست‌کننده: ${d.time}` : '', `ثبت از بله (${chatName(chat) || 'بدون نام'})`].filter(Boolean).join('\n')
      const subject = turn.submit === 'message' ? (d.subject ?? '').slice(0, 120) : d.subject ?? ''
      const { data: code, error } = await db.rpc('ofc_bot_new_request', {
        p_chat: chatId, p_name: prof.name ?? '', p_org: prof.org ?? '', p_role: prof.role ?? '', p_phone: prof.phone ?? '',
        p_subject: subject, p_details: turn.submit === 'message' ? [d.subject, details].join('\n\n') : details, p_mode: d.mode ?? 'in_person', p_kind: turn.submit,
      })
      await send(chatId, error ? `ثبت نشد: ${error.message.replace(/^.*ERROR:\s*/, '')}` : submitted(String(code), turn.submit), home()).catch(() => undefined)
      return
    }
    if (turn.track) {
      const { data } = await db.from('ofc_requests').select('code, kind, subject, status, received_at, decision_note, referred_to, meeting_id')
        .eq('bale_chat_id', String(chatId)).order('received_at', { ascending: false }).limit(6)
      const rows = (data ?? []) as (TrackRow & { meeting_id: string | null })[]
      const ids = rows.map((r) => r.meeting_id).filter(Boolean) as string[]
      const { data: ms } = ids.length ? await db.from('ofc_meetings').select('id, starts_at').in('id', ids) : { data: [] }
      const at = new Map(((ms ?? []) as { id: string; starts_at: string }[]).map((m) => [m.id, m.starts_at]))
      const t = trackMessage(rows.map((r) => ({ ...r, starts_at: r.meeting_id ? at.get(r.meeting_id) ?? null : null })))
      await send(chatId, t.text, t.markup ?? home()).catch(() => undefined)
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
      ctx = { kind: o.kind, ref: String(o.payload.code ?? o.payload.meeting_code ?? o.payload.title ?? '') || null }
      if (!text) { await db.from('ofc_outbox').update({ status: 'failed', error: 'unknown kind' }).eq('id', o.id); continue }
      try {
        const card = typeof o.payload.card === 'string' && o.kind.startsWith('invite') ? o.payload.card : ''
        if (card) {
          // the invitation card from the office; a caption is short in Bale, so a long text follows as its own message
          const markup = outboxMarkup(o.kind, o.payload)
          try {
            if (text.length <= 1000) await sendPhoto(o.chat_id, card, text, markup)
            else { await sendPhoto(o.chat_id, card, o.payload.personal ? 'دعوت‌نامهٔ جلسه' : 'دعوت‌نامهٔ دفتر مجری طرح'); await send(o.chat_id, text, markup) }
          } catch (e) { console.error('office-bot card', e); await send(o.chat_id, text, markup) }
        } else await send(o.chat_id, text, outboxMarkup(o.kind, o.payload))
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
      const [{ data: notes }, { data: extra }] = await Promise.all([
        db.rpc('ofc_notifications_for', { p_user: l.user_id }),
        // the directive's items (documents missing before a meeting, invitations not yet decided); absent before 009 is applied
        db.rpc('ofc_directive_items', { p_user: l.user_id }),
      ])
      const list = [...((notes ?? []) as Note[]), ...((extra ?? []) as Note[])]
      if (!list.length) continue
      const { data: sent } = await db.from('ofc_bale_sent').select('note_id').eq('user_id', l.user_id).in('note_id', list.map((x) => x.id))
      const done = new Set(((sent ?? []) as { note_id: string }[]).map((s) => s.note_id))
      for (const note of list.filter((x) => !done.has(x.id)).slice(0, 10)) {
        ctx = { kind: 'reminder', ref: (note as { title?: string }).title ?? null }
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
  // «ندا» hands over what was written to it for the office (the server only), and asks now and then for the outbox
  if (body.action === 'update' || body.action === 'flush') {
    if (!env.IM_CRON_SECRET || req.headers.get('x-cron-secret') !== env.IM_CRON_SECRET) return json({ error: 'unauthorized' }, 401)
    if (!token) return json({ error: 'bot_not_configured' }, 400)
    try {
      if (body.action === 'update') { await handle(body.update as BaleUpdate); return json({ ok: true }) }
      return json({ ok: true, sent: await flushOutbox() })
    } catch (e) { return json({ error: e instanceof Error ? e.message : String(e) }, 502) }
  }

  if (body.action === 'tick') {
    if (!env.IM_CRON_SECRET || req.headers.get('x-cron-secret') !== env.IM_CRON_SECRET) return json({ error: 'unauthorized' }, 401)
    // SMS notices of meetings (when the admin turned the SMS panel on): queue what is new, send what is due — with or
    // without a Bale bot. A failure here never stops the Bale work below.
    let sms: unknown = null
    try {
      const { error: qErr } = await db.rpc('ofc_sms_queue')
      if (qErr && !/ofc_sms_queue|does not exist/.test(qErr.message)) console.error('office-bot sms queue', qErr.message)
      sms = await flushSmsOutbox(db, env.SMS_API_KEY ?? '')
    } catch (e) { console.error('office-bot sms', e instanceof Error ? e.message : String(e)) }
    if (!token) return json({ skipped: 'bot_not_configured', sms })
    try {
      await botName()
      const reminders = await staffReminders()
      // the day before a meeting, its requester is reminded what to bring (queued into the outbox, sent just below)
      const { error: invErr } = await db.rpc('ofc_queue_invites')
      if (invErr) console.error('office-bot invites', invErr.message)
      const { error: prepErr } = await db.rpc('ofc_queue_prep')
      if (prepErr) console.error('office-bot prep', prepErr.message)
      // reminders of the minutes centre: approvals still awaited, actions near or past their deadline
      const { error: mnErr } = await db.rpc('ofc_mn_queue')
      if (mnErr) console.error('office-bot minutes', mnErr.message)
      // the morning brief (executive, office managers) and the end-of-day summary (office managers)
      const { error: brErr } = await db.rpc('ofc_queue_brief')
      if (brErr) console.error('office-bot brief', brErr.message)
      const outbox = await flushOutbox()
      // «ندا»'s own function listens and hands the office's messages here
      await setKv('last_tick', new Date().toISOString())
      return json({ ok: true, outbox, reminders, sms })
    } catch (e) { return json({ error: e instanceof Error ? e.message : String(e) }, 502) }
  }

  // signed-in staff
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '')
  if (!jwt) return json({ error: 'unauthorized: no_token' }, 401)
  const userDb = createClient(env.SUPABASE_URL!, env.SUPABASE_ANON_KEY!, { global: { headers: { Authorization: `Bearer ${jwt}` } } })
  const { data: u } = await userDb.auth.getUser(jwt)
  if (!u?.user) return json({ error: 'unauthorized' }, 401)
  // the service role below passes by the database's gate: a session that owes the second step stops here
  if ((await userDb.rpc('sec_session_ok')).data !== true) return json({ error: 'second_step_required' }, 403)
  const { data: role } = await userDb.rpc('ofc_role')
  // the bot's name (for invitation links) and sending one's own meetings' invitations: everyone who sets up meetings
  const { data: owns } = role ? { data: true } : await userDb.rpc('ofc_can_own_meetings')
  if (!role && !(owns && (body.action === 'status' || body.action === 'invites'))) return json({ error: 'not_office_member' }, 403)

  if (body.action === 'status') {
    // the app's own address, for the «باز کردن در فرین» button of reminders
    if (typeof body.site === 'string' && /^https:\/\/[^\s"'<>/]{3,200}\/?$/.test(body.site)) { if ((await kv('site')) !== body.site) await setKv('site', body.site) }
    return json({ configured: !!token, bot: token ? await botName() : '' })
  }
  if (!token) return json({ error: 'bot_not_configured' }, 400)
  try {
    if (body.action === 'link') {
      // the server's tick is listening to Bale all the time and links the chat within seconds; here we only look
      const { data: l } = await db.from('ofc_bale_links').select('bale_name').eq('user_id', u.user.id).maybeSingle()
      return json({ linked: !!l, baleName: l?.bale_name ?? '' })
    }
    if (body.action === 'invites') {
      // right after the office saves a meeting's invitees: send what is due now instead of at the next tick
      const { data: queued, error } = await db.rpc('ofc_queue_invites')
      if (error) return json({ error: error.message }, 502)
      const sent = await flushOutbox()
      return json({ queued, sent })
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
