// The real username of «ندا» in Bale, asked from Bale itself (getMe) with the bot's token, so the links
// (ble.ir/<username>?start=…) always point at the bot that exists, whatever it was renamed to. Cached per worker;
// BALE_BOT_USERNAME is only the fallback when Bale cannot be asked.
const cache = new Map<string, { name: string; at: number }>()

export async function botUsername(token: string, fallback = ''): Promise<string> {
  const clean = (s: string) => s.trim().replace(/^@/, '')
  if (!token) return clean(fallback)
  const hit = cache.get(token)
  if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.name
  try {
    const r = await fetch(`https://tapi.bale.ai/bot${token}/getMe`, { signal: AbortSignal.timeout(6000) })
    const j = await r.json().catch(() => ({})) as { ok?: boolean; result?: { username?: string } }
    const name = clean(j.result?.username ?? '')
    if (j.ok !== false && name) { cache.set(token, { name, at: Date.now() }); return name }
    console.error('bale getMe: no username', r.status)
  } catch (e) { console.error('bale getMe', e instanceof Error ? e.message : String(e)) }
  return clean(fallback)
}
