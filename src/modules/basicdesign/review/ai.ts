import { supabase } from '../../../lib/supabaseClient'
import { curStream } from '../words'

/** Asks the review assistant (edge function bd-ai). null = not set up on this server, or it did not answer; the built-in rules go on. Answers are proposals only. */
export async function askAi<T>(task: 'polish' | 'check_reply' | 'similar' | 'summary' | 'letter', payload: Record<string, unknown>): Promise<T | null> {
  try { const { data, error } = await supabase.functions.invoke('bd-ai', { body: { task, payload, stream: curStream() } }); return !error && data?.available ? data.result as T : null } catch { return null }
}
export const NO_AI = 'سرویس هوش مصنوعی روی این سرور در دسترس نیست؛ راهنماهای داخلی سامانه همچنان کار می‌کند.'
