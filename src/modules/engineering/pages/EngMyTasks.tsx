import { useMemo, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { addDays } from '../../execution/lib/periods'
import type { EpcModel } from '../../execution/lib/useEpcModel'
import { useEngStream, useStreamDocs, useWords } from '../lib/stream'
import { BdInbox } from '../../basicdesign/BdInbox'
import { useBdStore } from '../../basicdesign/useBdStore'
import { KpiCard } from '../../finance/components/fn'
import { fa } from '../../execution/components/common'
import { COURT_COLOR, COURT_LABEL_FA, TASK_KIND_LABEL_FA, buildEngTasks, courtOf, type TaskKind } from '../lib/roles'
import { useExecutionStore } from '../../execution/store/useExecutionStore'
import { DocCycle, cycleLine } from '../components/DocCycle'
import { LensBar, useLens } from '../components/LensBar'

/** «کارهای من»: the documents whose next move belongs to the viewer's role — with the allowed moves right on the card (the database re-checks the role). */
export function EngMyTasks({ m, projectId, onGo }: { m: EpcModel; projectId: string; onGo: (tab: string) => void }) {
  const streamDocs = useStreamDocs()
  const basic = useEngStream() === 'basic', w = useWords()
  const openTransmittal = useBdStore((s) => s.openTransmittal)
  const { lens, setLens, canSwitch, real } = useLens(projectId)
  const docs = streamDocs.filter((x) => x.projectId === projectId)
  const blocked = useMemo(() => new Set(m.impacts.filter((i) => i.state !== 'ok' && i.state !== 'restricted' && (!i.needDate || i.needDate <= addDays(m.today, 21))).map((i) => i.docId)), [m.impacts, m.today])
  const tasks = useMemo(() => buildEngTasks(docs, lens, m.today, blocked), [docs, lens, m.today, blocked])
  const [kind, setKind] = useState<TaskKind | 'all'>('all')
  const kinds = useMemo(() => { const c = new Map<TaskKind, number>(); for (const t of tasks) c.set(t.kind, (c.get(t.kind) ?? 0) + 1); return c }, [tasks])
  const shown = kind === 'all' ? tasks : tasks.filter((t) => t.kind === kind)
  const byId = new Map(docs.map((x) => [x.id, x]))
  const canSubmit = useExecutionStore((s) => s.can(projectId, 'edit_activities'))
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <LensBar lens={lens} setLens={setLens} canSwitch={canSwitch} real={real} />
      {basic && <BdInbox projectId={projectId} lens={lens} onGo={onGo} />}
      <div className="fn-kpis">
        <KpiCard i={0} label={basic ? 'مدارک در نوبت من' : 'کارهای باز من'} value={fa(tasks.length)} tone={tasks.length ? 'warn' : 'good'} />
        <KpiCard i={1} label="فوری" value={fa(tasks.filter((t) => t.urgent).length)} tone={tasks.some((t) => t.urgent) ? 'bad' : 'good'} sub={basic ? 'معوق، بحرانی یا بدون AFD' : 'معوق، بحرانی یا مانع اجرا'} />
        {basic ? <KpiCard i={2} label="منتظر بارگذاری AFD" value={fa(tasks.filter((t) => t.kind === 'afd').length)} tone={tasks.some((t) => t.kind === 'afd') ? 'bad' : 'good'} /> : <KpiCard i={2} label="مانع اجرا" value={fa(tasks.filter((t) => t.blocking).length)} tone={tasks.some((t) => t.blocking) ? 'bad' : 'good'} />}
        <KpiCard i={3} label="معوق" value={fa(tasks.filter((t) => t.overdueDays > 0).length)} tone={tasks.some((t) => t.overdueDays > 0) ? 'bad' : 'good'} />
      </div>
      <div className="mt-pills no-print">
        <button className={`mt-pill${kind === 'all' ? ' on' : ''}`} onClick={() => setKind('all')}>همه<em>{fa(tasks.length)}</em></button>
        {[...kinds].map(([k, n]) => <button key={k} className={`mt-pill${kind === k ? ' on' : ''}`} onClick={() => setKind(k)}>{w(TASK_KIND_LABEL_FA[k])}<em>{fa(n)}</em></button>)}
      </div>
      {shown.length === 0 ? (
        <div className="im-card im-empty" style={{ padding: 30, display: 'grid', gap: 8, justifyItems: 'center' }}><CheckCircle2 size={28} style={{ color: 'var(--im-mint)' }} /><b>کار بازی برای شما نیست</b><span className="im-helper" style={{ margin: 0 }}>وقتی مدرکی به نوبت شما برسد یا از موعد بگذرد اینجا می‌آید.</span></div>
      ) : (
        <div className="mt-tasks">
          {shown.map((t) => {
            const row = byId.get(t.docId); if (!row) return null
            return (
              <div key={t.id} data-rec={t.id.split(':').join(' ')} className={`mt-task${t.urgent ? ' urgent' : ''}`} style={{ display: 'grid', gap: 6, cursor: 'default' }}>
                <span className="mt-task-k">{w(TASK_KIND_LABEL_FA[t.kind])}{t.blocking ? ' · مانع اجرا' : ''}{t.critical ? ' · بحرانی' : ''}</span>
                <b style={{ overflowWrap: 'anywhere' }}>{t.title}</b>
                <small style={{ overflowWrap: 'anywhere' }}>{w(t.sub)}{t.overdueDays > 0 ? ` · ${fa(t.overdueDays)} روز معوق` : ''}</small>
                <small style={{ color: COURT_COLOR[courtOf(row.status)] }}>توپ دست: {w(COURT_LABEL_FA[courtOf(row.status)])}{cycleLine(row) ? ` · ${cycleLine(row)}` : ''}</small>
                {!basic ? <DocCycle doc={row} lens={lens} canSubmit={canSubmit} compact />
                  : <button type="button" className="im-btn im-btn-sm" style={{ justifySelf: 'start' }} onClick={() => { const tr = courtOf(row.status) === 'consultant' ? row.cycles.find((c) => c.result === 'pending')?.transmittalId : null; if (t.kind !== 'afd') openTransmittal(tr ?? 'new'); onGo(t.kind === 'afd' ? 'register' : 'transmittals') }}>
                    {t.kind === 'afd' ? 'بارگذاری AFD در فهرست مدارک' : courtOf(row.status) === 'consultant' ? 'باز کردن ترانسمیتال' : 'ارسال با ترانسمیتال'}</button>}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
