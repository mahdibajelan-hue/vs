import { Check, CircleAlert, Info, Loader2, ScanLine, Type, X } from 'lucide-react'
import type { ScanReport } from '../film/scan'
import type { Letters } from '../film/fields'
import { fa } from '../lib/useQc'

const ICON = { ok: Check, warn: CircleAlert, bad: X, info: Info }, WORD = { ok: 'اسکن خوب است', warn: 'قابل استفاده، با چند نکته', bad: 'اسکن برای تشخیص کافی نیست', info: '' }
export const fieldRows = (l: Letters): [string, string][] => ([['سرجوش', l.fields.joint], ['تاریخ', l.fields.day || l.fields.date], ['قطر', l.fields.od], ['ضخامت', l.fields.thk], ['مهر جوشکاران', l.fields.stamps.join('، ')], ['نوشتهٔ پروژه', l.fields.project]] as [string, string][]).filter(([, v]) => v)

/** what the program found about a scan by itself, before it is stored */
export function ScanChecks({ report, waiting, letters, right, onRight }: { report: ScanReport | null; waiting: boolean; letters: Letters | null; right: boolean; onRight: (b: boolean) => void }) {
  return <>
    <div className="wq-panel wq-scan" data-mark={report?.mark}><b><ScanLine size={15} aria-hidden /> کنترل اسکن{report ? `: ${WORD[report.mark]}` : ''}</b>
      {waiting && <p className="ps-meta"><Loader2 size={13} className="animate-spin" aria-hidden /> سنجش دقت، نور و جهت فیلم…</p>}
      {report && <ul>{report.checks.map((c) => { const I = ICON[c.mark]; return <li key={c.k} data-mark={c.mark}><I size={14} aria-hidden /><span><b>{c.label}</b> {c.value}{c.tip && <small>{c.tip}</small>}</span></li> })}</ul>}
      {report?.turned && <label className="wq-check"><input type="checkbox" checked={right} onChange={(e) => onRight(e.target.checked)} /> نسخهٔ نمایش درست‌شده ذخیره شود</label>}</div>
    {letters && letters.lines.length > 0 && <div className="wq-panel"><b><Type size={15} aria-hidden /> حروف سربی روی فیلم</b>
      {fieldRows(letters).length > 0 && <ul className="wq-mini">{fieldRows(letters).map(([k, v]) => <li key={k}>{k}: <bdi dir="ltr">{v}</bdi></li>)}</ul>}
      <p className="ps-meta">خوانده‌شده با اطمینان {fa(letters.sure * 100)}٪. روی میز نور می‌توانید آن را اصلاح کنید.</p></div>}
  </>
}
