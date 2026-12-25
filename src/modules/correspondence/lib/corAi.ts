import { supabase } from '../../../lib/supabaseClient'
import { pingGateway } from '../../missions/ai/gatewayProvider'
import { GENERAL } from './model'
import { NO_LESSONS, type Lessons, type Term } from './proof'

export type Tone = 'polite' | 'firm' | 'notice'
export const TONES: [Tone, string][] = [['polite', 'محترمانه'], ['firm', 'قاطع'], ['notice', 'اخطار قراردادی']]
export type Size = 'short' | 'normal' | 'long'
export const SIZES: [Size, string][] = [['short', 'کوتاه'], ['normal', 'معمولی'], ['long', 'مفصل']]
export interface Words { subject: string; body: string; terms?: Term[]; tone?: Tone; size?: Size; points?: string; incoming?: { subject: string; body: string }; to?: string }
/** why the last request was not answered, when a limit was reached (supabase/security/012_ai_limits.sql); else empty */
export let refusal = ''
const LIMIT: Record<string, string> = { limit_person: 'سهم امروز شما از دستیار تمام شده است؛ فردا دوباره در دسترس است. بررسی داخلی همچنان کار می‌کند.', limit_total: 'سقف مصرف دستیار در سامانه پر شده است؛ به مدیر سامانه خبر دهید. بررسی داخلی همچنان کار می‌کند.' }
/** The editor service of letters (edge function cor-ai). null = not set up on this server, or it did not answer: the built-in rules go on. */
export async function askEditor<T>(task: 'write' | 'proof' | 'rewrite' | 'reply' | 'english', projectId: string, words: Words): Promise<T | null> {
  refusal = ''
  try {
    const { data, error } = await supabase.functions.invoke('cor-ai', { body: { task, project: projectId === GENERAL ? null : projectId, ...words, terms: (words.terms ?? []).map(({ term, wrong, en }) => ({ term, wrong, en })) } })
    refusal = LIMIT[String(data?.error ?? '')] ?? ''
    return !error && data?.available ? data.result as T : null
  } catch { return null }
}
export interface Alike { id: string; date: string | null; subject: string; body: string }
/** the company's own issued letters with a subject like this one; no outside service is asked */
export async function alike(projectId: string, subject: string): Promise<Alike[] | null> {
  const { data, error } = await supabase.rpc('cor_alike', { p_project: projectId === GENERAL ? null : projectId, p_subject: subject })
  return error ? null : (data ?? []) as Alike[]
}
let known: Promise<Lessons> | null = null
/** read once a visit; a server that does not keep them has none */
export const lessons = () => (known ??= (async () => { const { data } = await supabase.rpc('cor_lessons'); const x = (data ?? {}) as Partial<Lessons>; return { learned: x.learned ?? [], quiet: x.quiet ?? [], phrases: x.phrases ?? [] } })().catch(() => NO_LESSONS))
/** a correction accepted or refused; only short ones say something about words */
export function learn(list: { w: string; g: string; ok: boolean }[]) {
  const small = list.filter((x) => x.w.length <= 60 && x.g.length <= 60 && x.w.split(' ').length <= 4)
  if (small.length) void supabase.rpc('cor_learn', { p: small }).then(() => undefined, () => undefined)
}
let ready: Promise<{ editor: boolean; voice: boolean }> | null = null
/** what this server offers, asked once a visit: the editor, and turning speech into text where the browser cannot */
export const services = () => (ready ??= (async () => {
  const [e, v] = await Promise.all([supabase.functions.invoke('cor-ai', { body: { task: 'ping' } }).then(({ data }) => !!data?.available, () => false), pingGateway('letters')])
  if (!e && !v.available) ready = null
  return { editor: e, voice: v.voice }
})())
