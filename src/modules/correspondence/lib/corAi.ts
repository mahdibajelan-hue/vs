import { supabase } from '../../../lib/supabaseClient'
import { pingGateway } from '../../missions/ai/gatewayProvider'
import { GENERAL } from './model'

/** The editor service of letters (edge function cor-ai). null = not set up on this server, or it did not answer: the built-in rules go on. */
export async function askEditor<T>(task: 'proof' | 'rewrite', projectId: string, subject: string, body: string): Promise<T | null> {
  try {
    const { data, error } = await supabase.functions.invoke('cor-ai', { body: { task, project: projectId === GENERAL ? null : projectId, subject, body } })
    return !error && data?.available ? data.result as T : null
  } catch { return null }
}
let ready: Promise<{ editor: boolean; voice: boolean }> | null = null
/** what this server offers, asked once a visit: the editor, and turning speech into text where the browser cannot */
export const services = () => (ready ??= (async () => {
  const [e, v] = await Promise.all([supabase.functions.invoke('cor-ai', { body: { task: 'ping' } }).then(({ data }) => !!data?.available, () => false), pingGateway()])
  if (!e && !v.available) ready = null
  return { editor: e, voice: v.available }
})())
