import { useMemo, useState } from 'react'
import { Award, Printer, TriangleAlert, Users } from 'lucide-react'
import { formatJalali } from '../../../lib/jalali'
import { useScoped } from '../lib/useScoped'
import { useUserDirectory } from '../lib/useUsers'
import { todayIso } from '../lib/issueRing'
import { effectiveDue } from '../lib/imModel'
import { weeklyPrintHtml, weeklyReport } from '../lib/imWeekly'
import { openPrint } from '../lib/imPrint'
import { IssueCode, SeverityChip } from '../components/ui'
import { RemindButton } from '../components/RemindButton'
import { MIN_ITEMS, PERSON_STATE_FA, STATE_COLOR, peopleScorecard, tickRowsHtml, type PersonRow, type PersonState } from '../lib/imPeople'
import { Segmented } from '../components/ui'

/** «گزارش هفتگی جلسه»: the last seven days per project — late issues, waiting decisions, new and closed — ready to print. */
export function WeeklyReportPage({ onOpen }: { onOpen: (issueId: string) => void }) {
  const { issues, decisions, projects, tasks } = useScoped()
  const [days, setDays] = useState<'7' | '30' | '90'>('30')
  const users = useUserDirectory()
  const today = todayIso()
  const r = useMemo(() => weeklyReport(issues, decisions, projects.map((p) => ({ id: p.id, name: p.name })), today), [issues, decisions, projects, today])
  const t = r.totals
  const people = useMemo(() => peopleScorecard(issues, tasks, today, Number(days)), [issues, tasks, today, days])
  const tiles: [number, string, boolean][] = [[t.open, 'مسئلهٔ باز', false], [t.created, 'جدید این هفته', false], [t.closed, 'بسته‌شده این هفته', false], [t.overdue, 'تأخیردار', t.overdue > 0], [t.decisions, 'تصمیم منتظر', t.decisions > 0], [t.noPursuer, 'بدون مسئول', t.noPursuer > 0]]

  return (
    <div className="im-page">
      <div className="im-topbar">
        <div><div className="im-page-title">گزارش هفتگی جلسه</div><div className="im-page-sub">از {formatJalali(r.from)} تا {formatJalali(r.to)} · {r.projects.length} پروژه</div></div>
        <button className="im-btn im-btn-primary" onClick={() => openPrint(weeklyPrintHtml(r, users.name, { rows: people.rows, from: people.from, days: Number(days) }))} disabled={!r.projects.length}><Printer size={15} aria-hidden /> چاپ گزارش هفتگی</button>
      </div>
      <div className="im-week-tiles">{tiles.map(([n, l, bad]) => <div key={l} className={bad ? 'bad' : ''}><b>{n}</b><span>{l}</span></div>)}</div>
      <PeopleSection rows={people.rows} from={people.from} to={today} days={days} setDays={setDays} name={users.name} />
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

/** «عملکرد افراد»: who keeps their issues and actions on time — the lieflat F5 tick-rows chart, the verdict lists and the figures. */
function PeopleSection({ rows, from, to, days, setDays, name }: { rows: PersonRow[]; from: string; to: string; days: '7' | '30' | '90'; setDays: (d: '7' | '30' | '90') => void; name: (id: string) => string }) {
  const chart = useMemo(() => tickRowsHtml(rows, name, { animate: true }), [rows, name])
  const good = rows.filter((r) => r.verdict === 'good'), weak = rows.filter((r) => r.verdict === 'weak')
  const states: PersonState[] = ['doneOnTime', 'doneLate', 'openOk', 'openLate']
  return (
    <section className="lf-card" aria-label="عملکرد افراد">
      <div className="lf-head">
        <div>
          <h2>{weak.length ? `${weak.length.toLocaleString('fa-IR')} نفر کارهایشان عقب افتاده${good.length ? `؛ ${good.length.toLocaleString('fa-IR')} نفر به‌موقع پیش رفته‌اند` : ''}` : good.length ? `${good.length.toLocaleString('fa-IR')} نفر کارهایشان را به‌موقع پیش برده‌اند` : 'عملکرد افراد در پیگیری مسائل و اقدام‌ها'}</h2>
          <div className="lf-sub">از {formatJalali(from)} تا {formatJalali(to)} · {states.map((st) => <span key={st} className="lf-key"><i style={{ background: STATE_COLOR[st] }} />{PERSON_STATE_FA[st]}</span>)}</div>
        </div>
        <Segmented<'7' | '30' | '90'> value={days} onChange={setDays} options={[{ id: '7', label: 'هفتهٔ اخیر' }, { id: '30', label: '۳۰ روز' }, { id: '90', label: '۹۰ روز' }]} />
      </div>
      {rows.length === 0 ? <div className="lf-empty">در این بازه کاری به نام کسی ثبت نشده است.</div> : <>
        <div className="lf-chart" dangerouslySetInnerHTML={{ __html: chart }} />
        <div className="lf-verdicts">
          <div className="lf-col good">
            <h3><Award size={15} aria-hidden /> عملکرد خوب</h3>
            {good.length ? good.map((r) => <p key={r.userId}><b>{name(r.userId)}</b> · {r.onTimePct.toLocaleString('fa-IR')}٪ به‌موقع · {(r.count.doneOnTime + r.count.doneLate).toLocaleString('fa-IR')} مورد انجام‌شده</p>) : <p className="lf-mute">کسی هنوز به این معیار نرسیده است.</p>}
          </div>
          <div className="lf-col weak">
            <h3><TriangleAlert size={15} aria-hidden /> نیازمند پیگیری جدی</h3>
            {weak.length ? weak.map((r) => <p key={r.userId}><b>{name(r.userId)}</b> · {r.count.openLate.toLocaleString('fa-IR')} مورد معوق{r.maxLate ? ` (بیشترین ${r.maxLate.toLocaleString('fa-IR')} روز)` : ''} · {r.onTimePct.toLocaleString('fa-IR')}٪ به‌موقع</p>) : <p className="lf-mute">کسی در وضعیت ضعیف نیست.</p>}
          </div>
        </div>
        <div className="lf-table-wrap">
          <table className="lf-table">
            <thead><tr><th>نام</th><th>مسائل بسته‌شده</th><th>مسائل باز</th><th>اقدام انجام‌شده</th><th>اقدام باز</th><th>معوق</th><th>بیشترین تأخیر</th><th>سهم به‌موقع</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.userId} className={r.verdict}>
                <td><Users size={12} aria-hidden /> {name(r.userId)}</td>
                <td>{r.issues.closed.toLocaleString('fa-IR')}</td><td>{r.issues.open.toLocaleString('fa-IR')}</td>
                <td>{r.tasks.done.toLocaleString('fa-IR')}</td><td>{r.tasks.open.toLocaleString('fa-IR')}</td>
                <td className={r.count.openLate ? 'bad' : ''}>{r.count.openLate.toLocaleString('fa-IR')}</td>
                <td>{r.maxLate ? `${r.maxLate.toLocaleString('fa-IR')} روز` : '—'}</td>
                <td><b>{r.onTimePct.toLocaleString('fa-IR')}٪</b>{r.verdict === 'few' && <span className="lf-mute"> (کمتر از {MIN_ITEMS.toLocaleString('fa-IR')} مورد)</span>}</td>
              </tr>))}</tbody>
          </table>
        </div>
        <p className="lf-src">معیار: خوب = دست‌کم ۸۰٪ کارها به‌موقع و هیچ مورد معوق · ضعیف = کمتر از ۵۰٪ به‌موقع یا ۳ مورد معوق و بیشتر · فقط کارهای ثبت‌شده به نام فرد (مسئول انجام مسئله، مجری اقدام) شمرده می‌شود؛ پیش از قضاوت، سختی و حجم کار را هم در نظر بگیرید.</p>
      </>}
    </section>
  )
}
