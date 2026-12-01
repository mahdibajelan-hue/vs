import { CheckCircle2, ClipboardList, FileCheck, FilePen, Grid3x3, Lock, PaintRoller, Paintbrush, Plus, RotateCcw, Zap, type LucideIcon } from 'lucide-react'
import { fa } from './common'
import { FORM_GROUP_LABEL_FA, type FormDef } from '../lib/formCatalog'
import { dayCell, type DayCell } from '../lib/dayBoard'
import { REPORT_STATUS_LABEL_FA, type Report } from '../types'
import { fmtD } from '../../finance/components/fn'

const ICON: Record<string, LucideIcon> = { pipe_permit: FileCheck, coating_line: PaintRoller, coating_daily: Paintbrush, bond_test: Zap, geotextile: Grid3x3 }
const STATE_FA = { todo: 'ثبت نشده', open: 'پیش‌نویس — ادامهٔ ثبت', sent: 'ارسال‌شده برای نظارت', approved: 'تأییدشده', rejected: 'ردشده — ثبت دوباره' } as const
const StateIcon = ({ c }: { c: DayCell }) => { const I = c.state === 'approved' ? CheckCircle2 : c.state === 'sent' ? Lock : c.state === 'open' ? FilePen : c.state === 'rejected' ? RotateCcw : Plus; return <I size={16} aria-hidden /> }

/**
 * «وضعیت کارگاه» — the first step of the day on the line workbench: the day's site status report (site, manpower,
 * machinery, stoppages and HSE, work done, next day's plan) of the front, and the other site minutes that have no step
 * of their own on the line (pipe release, pipeline coating, coating tests, geotextile and the project's own forms).
 */
export function SiteStage({ reports, date, front, canRecord, others, onOpen, onCreate }: {
  reports: Report[]; date: string; front: string; canRecord: boolean; others: FormDef[]
  onOpen: (reportId: string) => void; onCreate: (formKey: string) => void
}) {
  const work = dayCell(reports, 'work', date, front)
  const act = (c: DayCell) => { if (c.report && c.state !== 'rejected') onOpen(c.report.id); else if (canRecord) onCreate(c.formKey) }
  const cells = others.map((f) => ({ f, c: dayCell(reports, f.key, date, front) }))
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
      {cells.length > 0 && (
        <section className="st-others" aria-label="سایر صورتجلسات">
          <header><b>سایر صورتجلسات این روز</b><small>صورتجلسه‌هایی که گام جداگانه‌ای روی خط ندارند · {fa(cells.filter((x) => x.c.report).length)} از {fa(cells.length)} ثبت‌شده</small></header>
          <div className="st-grid">
            {cells.map(({ f, c }) => { const I = ICON[f.key] ?? ClipboardList; return (
              <button key={f.key} type="button" className={`st-tile st-${c.state}`} onClick={() => act(c)} disabled={!c.report && !canRecord}>
                <span className="st-ico sm" aria-hidden><I size={18} strokeWidth={1.8} /></span>
                <span className="st-main"><b>{f.title}</b><small>{FORM_GROUP_LABEL_FA[f.group].replace(/\s*\(.*\)/, '')}</small></span>
                <span className="st-state"><StateIcon c={c} />{c.report && c.state !== 'rejected' ? `${c.report.reportNo} · ` : ''}{STATE_FA[c.state]}</span>
              </button>
            ) })}
          </div>
        </section>
      )}
    </div>
  )
}
