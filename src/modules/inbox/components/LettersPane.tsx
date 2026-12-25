import { Clock, Mail } from 'lucide-react'
import { faDigits, fmtD } from '../../finance/components/fn'
import { useDeepLinkStore } from '../../../store/useDeepLinkStore'
import { useModuleStore } from '../../../store/useModuleStore'
import { useProjectContextStore } from '../../../store/useProjectContextStore'
import { GENERAL, WORK_FA } from '../../correspondence/lib/model'
import { useCorStore } from '../../correspondence/store/useCorStore'
import type { WorkItem } from '../../correspondence/types'
import { faRaw as fa } from '../../../lib/faNum'
import { dueIn } from '../lib/model'

/** The letters that wait for the signed-in person — to sign, to correct, referred, or unanswered — apart from the crowd of alerts. */
export function LettersPane({ onLeave }: { onLeave: () => void }) {
  const work = useCorStore((s) => s.work)
  const open = (w: WorkItem) => {
    onLeave()
    useDeepLinkStore.getState().request({ module: 'correspondence', recordId: w.letterId, masterProjectId: w.projectId === GENERAL ? undefined : w.projectId })
    useProjectContextStore.getState().setProject(w.projectId === GENERAL ? null : w.projectId)
    useModuleStore.getState().enterModule('correspondence')
  }
  if (!work.length) return <div className="ib-empty tall"><Mail size={34} aria-hidden /><b>نامه‌ای منتظر شما نیست</b><span>نامه‌های منتظر امضا، ارجاع‌ها و پاسخ‌های عقب‌افتاده اینجا می‌آید.</span></div>
  return (
    <div className="ib-list ib-letters">
      {work.map((w) => { const d = dueIn(w.due); return (
        <button key={`${w.kind}:${w.refId ?? w.letterId}`} className={`ib-row${w.urgent ? ' urgent' : ''}`} onClick={() => open(w)}>
          <span className="ib-row-top"><span className="ib-ico" style={{ ['--c' as string]: '#6366f1' }}><Mail size={13} /></span><span className={`ib-kind g-${w.kind === 'overdue' || w.kind === 'info' ? 'fix' : 'decide'}`}>{WORK_FA[w.kind]}</span>{w.urgent && <span className="ib-due bad">فوری</span>}{w.secret && <span className="ib-due warn">محرمانه</span>}</span>
          <b className="ib-row-title">{w.subject}</b>
          <span className="ib-row-sub">{[w.no && faDigits(w.no), w.party, w.by && `از ${w.by}`, w.note].filter(Boolean).join(' · ')}</span>
          <span className="ib-row-foot"><span>{w.project}</span>{d != null && <span className={`ib-due ${d < 0 ? 'bad' : d <= 3 ? 'warn' : 'plain'}`}><Clock size={11} /> {d < 0 ? `${fa(-d)} روز دیرکرد` : `مهلت ${fmtD(w.due)}`}</span>}</span>
        </button>) })}
    </div>
  )
}
