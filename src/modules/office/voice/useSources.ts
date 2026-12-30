import { useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabaseClient'

/** where the accepted resolutions of a set of minutes came from (only for those who may read its talk), and whether there is any talk to show */
export function useSources(minutesId: string, stamp?: unknown) {
  const [x, setX] = useState<{ any: boolean; of: Map<string, { segment: string | null; quote: string }> }>({ any: false, of: new Map() })
  useEffect(() => {
    let on = true
    void Promise.all([supabase.from('ofc_vc_segments').select('id').eq('minutes_id', minutesId).limit(1), supabase.from('ofc_vc_items').select('resolution_id, segments, quote').eq('minutes_id', minutesId).eq('state', 'accepted').not('resolution_id', 'is', null)])
      .then(([s, i]) => { if (on) setX({ any: !!s.data?.length, of: new Map((i.data ?? []).map((r) => [r.resolution_id as string, { segment: (r.segments as string[])[0] ?? null, quote: r.quote as string }])) }) }, () => undefined)
    return () => { on = false }
  }, [minutesId, stamp])
  return x
}
