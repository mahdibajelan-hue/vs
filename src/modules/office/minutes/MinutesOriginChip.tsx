import { useEffect, useState } from 'react'
import { Gavel } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { useDeepLinkStore } from '../../../store/useDeepLinkStore'
import { useModuleStore } from '../../../store/useModuleStore'

interface Origin { minutes_id: string; minutes_code: string; minutes_title: string; resolution_code: string; resolution_title: string }
const cache = new Map<string, Promise<Origin | null>>()
const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)

/**
 * On an action of the issues module that came from a resolution: «صورت‌جلسهٔ … / مصوبهٔ …», opening the minutes in the
 * office module. Nothing is shown for other actions (one cached look-up per action).
 */
export function MinutesOriginChip({ taskId }: { taskId: string }) {
  const [o, setO] = useState<Origin | null>(null)
  useEffect(() => {
    if (!isUuid(taskId)) return
    let live = true
    if (!cache.has(taskId)) cache.set(taskId, Promise.resolve(supabase.rpc('ofc_mn_source_of_task', { p_task: taskId })).then(({ data }) => ((data ?? []) as Origin[])[0] ?? null, () => null))
    void cache.get(taskId)!.then((x) => { if (live) setO(x) })
    return () => { live = false }
  }, [taskId])
  if (!o) return null
  return (
    <button type="button" className="im-chip" style={{ cursor: 'pointer', color: '#9a4fcf', borderColor: 'color-mix(in srgb, #9a4fcf 40%, transparent)' }}
      title={`مصوبهٔ ${o.resolution_code}: ${o.resolution_title} — صورت‌جلسهٔ ${o.minutes_title}`}
      onClick={() => { useDeepLinkStore.getState().request({ module: 'office', recordId: o.minutes_id }); useModuleStore.getState().enterModule('office') }}>
      <Gavel size={12} aria-hidden /> مصوبهٔ {o.resolution_code}
    </button>
  )
}
