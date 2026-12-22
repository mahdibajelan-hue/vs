// «ندا» moved to a new Bale bot (from @igdc_mission_bot to the new one, BALE_BOT_TOKEN). While the old bot's token is
// still set on the server (BALE_OLD_BOT_TOKEN), it only points people to the new one:
//   * every linked Farin user gets one notice from the old bot with a personal one-tap link to the new one (the link
//     also re-links their chat, if Bale gives the new bot another chat id);
//   * whoever writes to the old bot gets the same pointer;
//   * a message the new bot cannot deliver (the person has not opened it yet) goes through the old bot, with the pointer.
// Once everyone has moved, the token is removed (deploy/server/neda-move.sh --finish) and the old bot can be deleted.

// deno-lint-ignore no-explicit-any
type Db = any

/** the pointer under a message the old bot delivers */
export const movedPointer = (link: string) => `\n\n📣 «ندا» به نشانی تازه منتقل شد. این پیوند را بزنید و «شروع» را لمس کنید:\n${link}`
export const movedNotice = (link: string) =>
  `📣 ربات «ندا» به نشانی تازه منتقل شد.\nاز این پس همهٔ پیام‌های فرین (مأموریت‌ها، دفتر مجری طرح، موانع و اقدامات، تبریک‌ها) از ربات تازه می‌آید.\n\nبرای ادامه، این پیوند را بزنید و «شروع» را لمس کنید؛ حساب شما خودکار وصل می‌شود:\n${link}\n\nاین ربات به‌زودی حذف می‌شود.`

async function oldCall(token: string, method: string, payload: Record<string, unknown>) {
  const r = await fetch(`https://tapi.bale.ai/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || j.ok === false) throw new Error(`bale_old_${method}_failed: ${j.description ?? r.status}`)
  return j.result
}

/** the new bot's link for a person: with a one-time code when they are a Farin user, so one tap links them */
export async function personalLink(db: Db, bot: string, userId: string | null): Promise<string> {
  if (!userId) return `https://ble.ir/${bot}`
  const { data: code } = await db.rpc('neda_farewell_code', { p_user: userId })
  return `https://ble.ir/${bot}${code ? `?start=${code}` : ''}`
}

/** deliver through the old bot, with the pointer (a chat the new bot cannot reach yet) */
export async function sendThroughOld(db: Db, oldToken: string, bot: string, payload: Record<string, unknown>) {
  const chatId = Number(payload.chat_id)
  const { data: l } = await db.from('ms_bale_links').select('user_id').eq('chat_id', chatId).maybeSingle()
  const link = await personalLink(db, bot, (l as { user_id?: string } | null)?.user_id ?? null)
  const { reply_markup: _keyboardOfTheNewBot, ...rest } = payload
  return oldCall(oldToken, 'sendMessage', { ...rest, text: `${String(payload.text ?? '')}${movedPointer(link)}` })
}

/** one tick of the old bot: answer what was written to it, and send the notice to a few linked people */
export async function retireOldBot(db: Db, oldToken: string, bot: string): Promise<{ answered: number; noticed: number }> {
  const out = { answered: 0, noticed: 0 }
  if (!oldToken) return out
  try {
    const ups = ((await oldCall(oldToken, 'getUpdates', { timeout: 0, limit: 100 })) ?? []) as { update_id: number; message?: { chat?: { id: number } }; callback_query?: { id: string; message?: { chat?: { id: number } } } }[]
    let last = 0
    const seen = new Set<number>()
    for (const up of ups) {
      last = Math.max(last, up.update_id)
      if (up.callback_query) await oldCall(oldToken, 'answerCallbackQuery', { callback_query_id: up.callback_query.id, text: '«ندا» به نشانی تازه منتقل شد.' }).catch(() => undefined)
      const chatId = up.message?.chat?.id ?? up.callback_query?.message?.chat?.id
      if (!chatId || seen.has(chatId)) continue
      seen.add(chatId)
      const { data: l } = await db.from('ms_bale_links').select('user_id').eq('chat_id', chatId).maybeSingle()
      const link = await personalLink(db, bot, (l as { user_id?: string } | null)?.user_id ?? null)
      await oldCall(oldToken, 'sendMessage', { chat_id: chatId, text: movedNotice(link), reply_markup: { remove_keyboard: true } }).then(() => out.answered++, () => undefined)
    }
    if (last) await oldCall(oldToken, 'getUpdates', { offset: last + 1, timeout: 0, limit: 1 }).catch(() => undefined)
  } catch (e) { console.error('neda old bot', e instanceof Error ? e.message : String(e)) }
  // the notice, once per linked person (a handful each minute); marked first, so a second tick never sends it twice
  const { data: rows } = await db.from('ms_bale_links').select('user_id, chat_id').is('moved_notice_at', null).limit(15)
  for (const r of (rows ?? []) as { user_id: string; chat_id: number }[]) {
    await db.from('ms_bale_links').update({ moved_notice_at: new Date().toISOString() }).eq('user_id', r.user_id)
    const link = await personalLink(db, bot, r.user_id)
    await oldCall(oldToken, 'sendMessage', { chat_id: r.chat_id, text: movedNotice(link), reply_markup: { remove_keyboard: true } }).then(() => out.noticed++, () => undefined)
  }
  return out
}
