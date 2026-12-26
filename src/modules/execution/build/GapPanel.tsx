import { useMemo } from 'react'
import { fa, pct } from '../components/common'
import { linkCoverage } from '../lib/linkCoverage'
import type { ExecutionModel } from '../lib/useExecutionModel'
import type { DeviationDriver } from '../lib/progress'
import type { ExTab } from '../ExecutionApp'

/** «عقب از برنامه» opened: every activity behind its plan with its share of the gap, and the recorded work that reaches no price-list row. */
export function GapPanel({ m, list, total, onGo }: { m: ExecutionModel; list: (DeviationDriver & { share: number })[]; total: number; onGo: (t: ExTab, s?: string) => void }) {
  const cov = useMemo(() => linkCoverage({ reports: m.reports, lines: m.lines, maps: m.maps, activities: m.activities }), [m.reports, m.lines, m.maps, m.activities])
  const top = list.slice(0, 40), rest = total - top.reduce((s, d) => s + d.points, 0)
  return (
    <div className="sup-file">
      <main>
        <div className="sup-head"><h2>{fa(list.length)} فعالیت عقب از برنامه</h2></div>
        <p>جبران از بالای این فهرست بیشترین اثر را دارد. فعالیت‌هایی که از برنامه جلوترند در این جمع نیستند.</p>
        <table className="sup-table bld-still">
          <thead><tr><th>فعالیت</th><th>برنامه تا امروز</th><th>تأییدشده</th><th>عقب‌ماندگی</th><th>سهم از کل</th><th>مانده</th></tr></thead>
          <tbody>
            {top.map((d) => <tr key={d.activity.id}><td>{d.activity.title}<small><bdi>{d.activity.itemNo}</bdi>{d.activity.front && ` · ${d.activity.front}`}</small></td><td>{pct(d.planned, 0)}</td><td>{pct(d.actual, 0)}</td><td data-bad>{fa(d.points * 100, 2)} واحد</td><td>{pct(d.share, 0)}</td><td>{fa(d.remaining, 0)} {d.activity.unit}</td></tr>)}
            {list.length > top.length && <tr><td>{fa(list.length - top.length)} فعالیت دیگر</td><td /><td /><td>{fa(rest * 100, 2)} واحد</td><td /><td /></tr>}
          </tbody>
        </table>
      </main>
      <aside>
        <h3>کار بعدی</h3>
        <div className="sup-do"><button type="button" className="sup-btn" data-first onClick={() => onGo('progress')}>پیشرفت فیزیکی</button><button type="button" className="sup-btn" onClick={() => onGo('plan', 'lookahead')}>برنامهٔ سه‌هفته‌ای</button><button type="button" className="sup-btn" onClick={() => onGo('outlook')}>پیش‌بینی اتمام</button></div>
        {cov.unlinked.length > 0 && <>
          <h3>کاری که در این عدد نیست</h3>
          <p>این کارها ثبت شده‌اند، ولی به فهرست‌بها وصل نیستند و در پیشرفت حساب نمی‌شوند:</p>
          <ul className="bld-loose">{cov.unlinked.map((u) => <li key={u.form.key}>{u.form.title}<b>{u.what}</b></li>)}</ul>
          <button type="button" className="sup-btn" onClick={() => onGo('settings', 'links')}>اتصال به فهرست‌بها</button>
        </>}
      </aside>
    </div>
  )
}
