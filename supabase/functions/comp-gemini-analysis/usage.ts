// Counts the calls to the AI services (supabase/security/010_ai_usage.sql): function, service, model, tokens, result — never a text or a person.
// The same file stands beside every function that uses a model. A count that cannot be written never stops the work.
type Fetch = typeof globalThis.fetch
const AI = /(:generateContent|\/chat\/completions|\/audio\/transcriptions)(\?|$)/
export function readUsage(url: string, sent: unknown, got: unknown): { model: string; tin: number; tout: number } {
  const d = (got ?? {}) as { usage?: Record<string, number>; usageMetadata?: Record<string, number> }, g = d.usageMetadata, o = d.usage
  let model = /\/models\/([^/:]+):/.exec(url)?.[1] ?? ''
  if (!model && typeof sent === 'string') try { model = String((JSON.parse(sent) as { model?: string }).model ?? '') } catch { /* not a JSON body */ }
  if (!model && sent instanceof FormData) model = String(sent.get('model') ?? '')
  return { model: decodeURIComponent(model), tin: Number(g?.promptTokenCount ?? o?.prompt_tokens ?? 0) || 0, tout: g ? (Number(g.candidatesTokenCount) || 0) + (Number(g.thoughtsTokenCount) || 0) : Number(o?.completion_tokens ?? 0) || 0 }
}
export function meter(fn: string) {
  const real: Fetch = globalThis.fetch.bind(globalThis)
  const note = async (url: string, sent: unknown, got: unknown, status: number) => {
    try {
      const base = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'); if (!base || !key) return
      const u = readUsage(url, sent, got)
      const r = await real(`${base}/rest/v1/rpc/ai_note`, { method: 'POST', signal: AbortSignal.timeout(2500), headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }, body: JSON.stringify({ p_fn: fn, p_host: new URL(url).host, p_model: u.model, p_in: u.tin, p_out: u.tout, p_status: status }) })
      await r.body?.cancel()
    } catch { /* only a count */ }
  }
  globalThis.fetch = (async (input: Parameters<Fetch>[0], init?: Parameters<Fetch>[1]) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!AI.test(url)) return real(input, init)
    let res: Response
    try { res = await real(input, init) } catch (e) { await note(url, init?.body, null, 0); throw e }
    const got = await res.clone().json().catch(() => null)
    await note(url, init?.body, got, res.status)
    return res
  }) as Fetch
}
