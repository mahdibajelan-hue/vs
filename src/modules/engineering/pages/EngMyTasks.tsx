import { useMemo } from 'react'
import { addDays } from '../../execution/lib/periods'
import type { EpcModel } from '../../execution/lib/useEpcModel'
import { blockers } from '../../execution/lib/engine/packages'
import { holderOf } from '../packages/SixWeeksPage'
import { useStreamDocs } from '../lib/stream'
import { BdInbox } from '../../basicdesign/BdInbox'
import { BdWorkList } from '../../basicdesign/BdWorkList'
import { LensBar, useLens } from '../components/LensBar'

/** «کارهای من»: what waits for the viewer's side, then the documents between the two parties as one compact list */
export function EngMyTasks({ m, projectId, onGo }: { m: EpcModel; projectId: string; onGo: (tab: string) => void }) {
  const { lens, setLens, canSwitch, real } = useLens(projectId)
  const all = useStreamDocs(), docs = useMemo(() => all.filter((x) => x.projectId === projectId), [all, projectId])
  // detailed design only: documents that stop site work within three weeks — of the work packages, or of links typed row by row
  const blocks = useMemo(() => { const all = blockers(m.packs, m.today); return new Map([...all].filter(([id]) => { const d = docs.find((x) => x.id === id), n = m.packs.flatMap((v) => v.open).find((x) => x.docId === id); return d && n && (lens === 'manager' || holderOf(d, n).side === lens) })) }, [m.packs, m.today, docs, lens])
  const holding = useMemo(() => (m.packs.length ? blocks.size : new Set(m.impacts.filter((i) => i.state !== 'ok' && i.state !== 'restricted' && (!i.needDate || i.needDate <= addDays(m.today, 21))).map((i) => i.docId)).size), [m.packs, blocks, m.impacts, m.today])
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <LensBar lens={lens} setLens={setLens} canSwitch={canSwitch} real={real} />
      <BdInbox projectId={projectId} lens={lens} today={m.today} onGo={onGo} holding={holding} blocks={blocks} />
      <BdWorkList key={lens} projectId={projectId} today={m.today} docs={docs} lens={lens} onGo={onGo} blocks={blocks} />
    </div>
  )
}
