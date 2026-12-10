import { useMemo } from 'react'
import { Printer } from 'lucide-react'
import { formatJalali } from '../../../lib/jalali'
import { useScoped } from '../lib/useScoped'
import { useUserDirectory } from '../lib/useUsers'
import { todayIso } from '../lib/issueRing'
import { effectiveDue } from '../lib/imModel'
import { weeklyPrintHtml, weeklyReport } from '../lib/imWeekly'
import { openPrint } from '../lib/imPrint'
import { IssueCode, SeverityChip } from '../components/ui'
import { RemindButton } from '../components/RemindButton'

/** «گزارش هفتگی جلسه»: the last seven days per project — late issues, waiting decisions, new and closed — ready to print. */
export function WeeklyReportPage({ onOpen }: { onOpen: (issueId: string) => void }) {
  const { issues, decisions, projects } = useScoped()
  const users = useUserDirectory()
  const today = todayIso()
  const r = useMemo(() => weeklyReport(issues, decisions, projects.map((p) => ({ id: p.id, name: p.name })), today), [issues, decisions, projects, today])
  const t = r.totals
  const tiles: [number, string, boolean][] = [[t.open, 'مسئلهٔ باز', false], [t.created, 'جدید این هفته', false], [t.closed, 'بسته‌شده این هفته', false], [t.overdue, 'تأخیردار', t.overdue > 0], [t.decisions, 'تصمیم منتظر', t.decisions > 0], [t.noPursuer, 'بدون مسئول', t.noPursuer > 0]]

  return (
    <div className="im-page">
      <div className="im-topbar">
        <div><div className="im-page-title">گزارش هفتگی جلسه</div><div className="im-page-sub">از {formatJalali(r.from)} تا {formatJalali(r.to)} · {r.projects.length} پروژه</div></div>
        <button className="im-btn im-btn-primary" onClick={() => openPrint(weeklyPrintHtml(r, users.name))} disabled={!r.projects.length}><Printer size={15} aria-hidden /> چاپ گزارش هفتگی</button>
      </div>
      <div className="im-week-tiles">{tiles.map(([n, l, bad]) => <div key={l} className={bad ? 'bad' : ''}><b>{n}</b><span>{l}</span></div>)}</div>
      {r.projects.length === 0 && <div className="im-empty">در هفتهٔ گذشته موردی برای گزارش نیست.</div>}
      {r.projects.map((w) => (
        <div key={w.id} className="im-card" style={{ marginBottom: 12 }}>
          <div className="im-section-title">{w.name}<span className="im-helper">{w.open} باز · {w.created.length} جدید · {w.closed.length} بسته · {w.overdue.length} تأخیردار</span></div>
          {w.overdue.length > 0 && (
            <div className="im-checklist">
              {w.overdue.map(({ issue: i, late }) => (
                <div key={i.id} className="im-week-row">
                  <button className="im-week-open" onClick={() => onOpen(i.id)}>
                    <span><IssueCode issue={i} /> <b>{i.title}</b></span>
                    <span className="im-helper">{i.pursuerId ? `مسئول انجام ⬅️ ${users.name(i.pursuerId)}` : 'بدون مسئول انجام'} · سررسید {formatJalali(effectiveDue(i))} · <b style={{ color: 'var(--im-coral)' }}>{late} روز تأخیر</b></span>
                  </button>
                  <span className="im-week-side"><SeverityChip level={i.severity ?? i.priority} />{i.pursuerId && <RemindButton issueId={i.id} pursuerName={users.name(i.pursuerId)} compact />}</span>
                </div>
              ))}
            </div>
          )}
          {w.decisions.length > 0 && <div className="im-helper" style={{ marginTop: 8 }}>تصمیم‌های منتظر: {w.decisions.map(({ d, late }) => `${d.code} (${users.name(d.deciderId)}${late > 0 ? `، ${late} روز گذشته` : ''})`).join(' · ')}</div>}
          {w.noPursuer.length > 0 && <div className="im-helper" style={{ marginTop: 6, color: 'var(--im-coral)' }}>بدون مسئول انجام: {w.noPursuer.map((i) => i.code).join('، ')}</div>}
          {w.overdue.length === 0 && w.decisions.length === 0 && <div className="im-helper">در این پروژه موردی عقب نیفتاده است.</div>}
        </div>
      ))}
    </div>
  )
}
