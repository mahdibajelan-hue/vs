import { useEffect, useMemo, useState } from 'react'
import { Check, ClipboardCheck, GitPullRequestArrow, Lock, MessagesSquare, PackageCheck, Users } from 'lucide-react'
import { useAuthStore } from '../../../store/useAuthStore'
import { Empty, fa } from '../../execution/components/common'
import { officialDocs } from '../../execution/epcTypes'
import { useEpcStore } from '../../execution/store/useEpcStore'
import '../basicdesign.css'
import './freeze.css'
import { CertStage } from './CertStage'
import { ChangesStage } from './ChangeStage'
import { firstStage, stages, type StageNo } from './freezeCore'
import { OperatorStage } from './OperatorStage'
import { ReleaseStage } from './ReleaseStage'
import { ReviewStage } from './ReviewStage'
import { useFreezeStore } from './useFreezeStore'
import { W, streamDocs } from '../words'

const ICON = [MessagesSquare, Users, Lock, GitPullRequestArrow, PackageCheck]
/** «تثبیت طراحی»: from the operator's comments to a signed baseline, and every change after it */
export function BdFreezePage({ projectId, today, onGo }: { projectId: string; today: string; onGo: (tab: string) => void }) {
  const { data, error, load, projectId: at } = useFreezeStore(), all = useEpcStore(streamDocs), uid = useAuthStore((s) => s.profile?.id ?? null), [on, setOn] = useState<StageNo | null>(null)
  useEffect(() => { setOn(null); void load(projectId) }, [projectId, load])
  const docs = useMemo(() => officialDocs(all).filter((d) => d.projectId === projectId && d.status !== 'superseded').sort((a, b) => a.docNo.localeCompare(b.docNo)), [all, projectId]), byId = useMemo(() => new Map(all.map((d) => [d.id, d])), [all])
  const st = useMemo(() => (data ? stages(data, today, uid).filter((s) => s.no !== 5 || !data.operator_only) : null), [data, today, uid])
  if (error) return <Empty>{error}</Empty>
  if (!data || !st || at !== projectId) return <div className="im-skeleton" style={{ height: 240 }} />
  const cur = on ?? firstStage(st), p = { projectId, data, docs, byId, today }, go = (to: StageNo | string) => { if (typeof to === 'number') { setOn(to); window.scrollTo({ top: 0 }) } else onGo(to) }
  return (
    <div className="bd-compose fz">
      <ol className="im-card fz-path" aria-label={W('مسیر تثبیت طراحی پایه')}>{st.map((s, i) => { const I = s.tone === 'done' ? Check : ICON[i]; return (
        <li key={s.no} className={`is-${s.tone}`}><button type="button" aria-current={cur === s.no ? 'step' : undefined} onClick={() => setOn(s.no)}><i aria-hidden><I size={17} /></i><span><b>{s.title}</b><small>{s.line}</small></span>{s.count > 0 && <em title="در انتظار شما">{fa(s.count)}</em>}</button></li>) })}</ol>
      {!docs.length ? <Empty>{W('ابتدا فهرست مدارک طراحی پایه را ثبت کنید.')}</Empty> : cur === 1 ? <OperatorStage {...p} /> : cur === 2 ? <ReviewStage {...p} /> : cur === 3 ? <CertStage {...p} go={go} /> : cur === 5 ? <ReleaseStage {...p} /> : <ChangesStage {...p} />}
      {data.operator_only && <p className="im-helper" style={{ margin: 0 }}><ClipboardCheck size={13} aria-hidden style={{ display: 'inline', verticalAlign: -2 }} /> شما به‌عنوان نمایندهٔ بهره‌بردار وارد شده‌اید. نظر خود را برای هر مدرک در مرحلهٔ «نظر بهره‌بردار» ثبت کنید.</p>}
    </div>)
}
