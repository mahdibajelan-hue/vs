import { useState } from 'react'
import { CheckCircle2, ClipboardList, FilePen, FileSpreadsheet, Lock, Plus, RotateCcw } from 'lucide-react'
import { DrModal } from './DrPaper'
import type { useExecutionModel } from '../lib/useExecutionModel'
import { dayCell, type DayCell } from '../lib/dayBoard'
import { REPORT_STATUS_LABEL_FA, type Report } from '../types'
import { fmtD } from '../../finance/components/fn'

const STATE_FA = { todo: 'ثبت نشده', open: 'پیش‌نویس — ادامهٔ ثبت', sent: 'ارسال‌شده برای نظارت', approved: 'تأییدشده', rejected: 'ردشده — ثبت دوباره' } as const
const StateIcon = ({ c }: { c: DayCell }) => { const I = c.state === 'approved' ? CheckCircle2 : c.state === 'sent' ? Lock : c.state === 'open' ? FilePen : c.state === 'rejected' ? RotateCcw : Plus; return <I size={16} aria-hidden /> }

/**
 * «وضعیت کارگاه» — the first step of the day on the line workbench: the day's site status report (site, manpower,
 * machinery, stoppages and HSE, work done, next day's plan) of the front — and under it the day's DR sheet.
 */
export function SiteStage({ m, projectId, reports, date, front, canRecord, onOpen, onCreate }: {
  m: ReturnType<typeof useExecutionModel>; projectId: string
  reports: Report[]; date: string; front: string; canRecord: boolean
  onOpen: (reportId: string) => void; onCreate: (formKey: string) => void
}) {
  const work = dayCell(reports, 'work', date, front)
  const [dr, setDr] = useState(false)
  const act = (c: DayCell) => { if (c.report && c.state !== 'rejected') onOpen(c.report.id); else if (canRecord) onCreate(c.formKey) }
  return (
    <div className="st">
      <button type="button" className={`st-work st-${work.state}`} onClick={() => act(work)} disabled={!work.report && !canRecord}>
        <span className="st-ico" aria-hidden><ClipboardList size={26} strokeWidth={1.7} /></span>
        <span className="st-main"><b>گزارش وضعیت کارگاه</b>
          <small>وضعیت سایت · نیروی انسانی · ماشین‌آلات · توقف‌ها و HSE · شرح عملیات · برنامهٔ روز آتی</small>
          <small className="st-for">{fmtD(date)}{front ? ` · ${front}` : ''}</small></span>
        <span className="st-state"><StateIcon c={work} />{work.report && work.state !== 'rejected' ? `${work.report.reportNo} · ${REPORT_STATUS_LABEL_FA[work.report.status]}` : STATE_FA[work.state]}</span>
        <span className="st-cta">{work.report && work.state !== 'rejected' ? (work.state === 'open' ? 'ادامهٔ ثبت' : 'مشاهده') : 'ثبت گزارش این روز'}</span>
      </button>
      {/* the day's DR sheet: built from the site minutes and the work reports of the day, signed with the site status report */}
      <button type="button" className="st-work st-dr" onClick={() => setDr(true)}>
        <span className="st-ico" aria-hidden><FileSpreadsheet size={26} strokeWidth={1.7} /></span>
        <span className="st-main"><b>گزارش روزانهٔ عملیات اجرایی (DR)</b>
          <small>کارکرد تا روز قبل · امروز · تجمعی · باقیمانده و درصد پیشرفت هر عملیات، از صورتجلسه‌ها و گزارش‌های کارکرد</small>
          <small className="st-for">{fmtD(date)} · امضاها همان امضاهای گزارش وضعیت کارگاه</small></span>
        <span className="st-cta">مشاهده و امضا</span>
      </button>
      {dr && <DrModal m={m} projectId={projectId} date={date} site={work.report && work.state !== 'rejected' ? work.report : null} onClose={() => setDr(false)} />}
    </div>
  )
}
