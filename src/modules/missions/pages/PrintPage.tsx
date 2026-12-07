import { useEffect } from 'react'
import { ArrowRight, Loader2, Printer } from 'lucide-react'
import { useMissionStore } from '../store/useMissionStore'
import { useTravelStore } from '../store/useTravelStore'
import { useNav } from '../nav'
import { CostItemsPaper, TicketRequestPaper } from '../components/travel/Papers'

/** Print preview of the two official A4 forms; only the paper is printed. */
export function PrintPage({ id, doc }: { id: string; doc: 'cost' | 'ticket' }) {
  const { go } = useNav()
  const bundle = useMissionStore((s) => s.bundle)
  const openMission = useMissionStore((s) => s.openMission)
  const travel = useTravelStore((s) => (s.missionId === id ? s.data : null))
  const load = useTravelStore((s) => s.load)

  useEffect(() => {
    if (bundle?.mission.id !== id) openMission(id)
    load(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const m = bundle?.mission.id === id ? bundle.mission : null
  return (
    <div className="flex flex-col gap-3">
      <div className="ms-no-print mx-auto flex w-full max-w-[210mm] flex-wrap items-center justify-between gap-2">
        <button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => go({ kind: 'mission', id })}><ArrowRight size={14} aria-hidden /> بازگشت به مأموریت</button>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="فرم">
          <button role="tab" aria-selected={doc === 'ticket'} className={`ms-chip ${doc === 'ticket' ? 'is-on' : ''}`} onClick={() => go({ kind: 'print', id, doc: 'ticket' })}>فرم درخواست تهیهٔ بلیت</button>
          <button role="tab" aria-selected={doc === 'cost'} className={`ms-chip ${doc === 'cost' ? 'is-on' : ''}`} onClick={() => go({ kind: 'print', id, doc: 'cost' })}>اقلام مشمول هزینه</button>
        </div>
        <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={!m || !travel} onClick={() => window.print()}><Printer size={14} aria-hidden /> چاپ / ذخیرهٔ PDF</button>
      </div>
      {!m || !travel ? (
        <div className="flex h-64 items-center justify-center"><Loader2 className="animate-spin" style={{ color: 'var(--ms-accent)' }} aria-label="در حال بارگذاری" /></div>
      ) : (
        <div className="ms-a4-wrap">{doc === 'cost' ? <CostItemsPaper m={m} t={travel} /> : <TicketRequestPaper m={m} t={travel} />}</div>
      )}
    </div>
  )
}
