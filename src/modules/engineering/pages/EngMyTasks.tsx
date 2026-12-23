import { useMemo } from 'react'
import { addDays } from '../../execution/lib/periods'
import type { EpcModel } from '../../execution/lib/useEpcModel'
import { useStreamDocs } from '../lib/stream'
import { BdInbox } from '../../basicdesign/BdInbox'
import { BdWorkList } from '../../basicdesign/BdWorkList'
import { LensBar, useLens } from '../components/LensBar'

/** «کارهای من»: what waits for the viewer's side, then the documents between the two parties as one compact list */
export function EngMyTasks({ m, projectId, onGo }: { m: EpcModel; projectId: string; onGo: (tab: string) => void }) {
  const { lens, setLens, canSwitch, real } = useLens(projectId)
  const all = useStreamDocs(), docs = useMemo(() => all.filter((x) => x.projectId === projectId), [all, projectId])
  // detailed design only: documents a site activity needs within three weeks (basic design has no such links)
  const holding = useMemo(() => new Set(m.impacts.filter((i) => i.state !== 'ok' && i.state !== 'restricted' && (!i.needDate || i.needDate <= addDays(m.today, 21))).map((i) => i.docId)).size, [m.impacts, m.today])
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <LensBar lens={lens} setLens={setLens} canSwitch={canSwitch} real={real} />
      <BdInbox projectId={projectId} lens={lens} today={m.today} onGo={onGo} holding={holding} />
      <BdWorkList key={lens} projectId={projectId} today={m.today} docs={docs} lens={lens} onGo={onGo} />
    </div>
  )
}
