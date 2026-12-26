import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2 } from 'lucide-react'
import type { ItpPoint } from '../../lib/itp/parse'
import { planErrors } from '../../lib/itp/model'
import { Codes, fa } from './bits'

const CODES = ['', 'H', 'W', 'SW', 'A', 'R', 'A/R', 'W/R', 'H/R', 'H/W', 'M']
const CODE_FA: Record<string, string> = { '': '—', H: 'H توقف', W: 'W نظارت حضوری', SW: 'SW بازدید نمونه‌ای', A: 'A تأیید', R: 'R مرور', M: 'M پایش' }
export const emptyPoint = (stage = '1', stageTitle = '', no = ''): ItpPoint => ({ stage, stageTitle, no, title: '', procedure: '', reference: '', criteria: '', frequency: '', remarks: '', m: 'H', c: 'R', t: 'R', papers: [], release: false })

/** The table of a plan: every station on a line, its longer words under it. Read-only without `onChange`. */
export function PlanEditor({ points, onChange }: { points: ItpPoint[]; onChange?: (p: ItpPoint[]) => void }) {
  const [open, setOpen] = useState<number | null>(null)
  const bad = new Map(planErrors(points))
  const set = (i: number, p: Partial<ItpPoint>) => onChange?.(points.map((x, k) => (k === i ? { ...x, ...p } : x)))
  const move = (i: number, by: 1 | -1) => { const n = [...points]; const [x] = n.splice(i, 1); n.splice(i + by, 0, x); onChange?.(n); setOpen(null) }
  const add = (i: number) => { const p = points[i], m = p?.no.match(/^(.*?)(\d+)$/); const no = m ? `${m[1]}${Number(m[2]) + 1}` : ''; onChange?.([...points.slice(0, i + 1), emptyPoint(p?.stage, p?.stageTitle, points.some((x) => x.no === no) ? '' : no), ...points.slice(i + 1)]); setOpen(i + 1) }
  const code = (i: number, k: 'm' | 'c' | 't', who: string) => {
    const v = points[i][k]
    return <select dir="ltr" title={CODE_FA[v] ?? v} aria-label={`کد ${who}، ایستگاه ${points[i].no}`} value={v} onChange={(e) => set(i, { [k]: e.target.value })}>{[...new Set([...CODES, v])].map((x) => <option key={x} value={x}>{x || '–'}</option>)}</select>
  }
  return (
    <div className="qd-plan">
      <div className="fn-tbl-wrap">
        <table className="fn-tbl qd-plan-tbl">
          <thead><tr><th>مرحله</th><th>شماره</th><th>فعالیت یا آزمون</th><th title="سازنده">M</th><th title="مشاور یا کارفرما">C</th><th title="بازرس شخص ثالث">T</th><th aria-label="بیشتر" /></tr></thead>
          <tbody>
            {points.map((p, i) => {
              const isOpen = open === i, err = bad.get(i)
              return [
                <tr key={i} className={err ? 'bad' : ''}>
                  <td className="c-st">{onChange ? <><input aria-label="شمارهٔ مرحله" dir="ltr" value={p.stage} onChange={(e) => set(i, { stage: e.target.value })} /></> : p.stage}</td>
                  <td className="c-no">{onChange ? <input aria-label="شمارهٔ ایستگاه" dir="ltr" value={p.no} onChange={(e) => set(i, { no: e.target.value })} /> : <b dir="ltr">{p.no}</b>}</td>
                  <td dir="auto">{(i === 0 || points[i - 1].stage !== p.stage) && p.stageTitle && p.stageTitle !== p.title && <span className="sub" dir="auto">{p.stageTitle}</span>}{onChange ? <input aria-label="عنوان" dir="auto" value={p.title} onChange={(e) => set(i, { title: e.target.value })} /> : <span className="strong" dir="auto">{p.title}</span>}{!isOpen && p.criteria && <span className="sub" dir="auto">{p.criteria}</span>}{err && <span className="im-err">{err}</span>}</td>
                  {onChange ? <><td className="c-cd">{code(i, 'm', 'سازنده')}</td><td className="c-cd">{code(i, 'c', 'مشاور')}</td><td className="c-cd">{code(i, 't', 'بازرس')}</td></> : <td colSpan={3}><Codes m={p.m} c={p.c} t={p.t} /></td>}
                  <td className="c-act"><button type="button" className="mt-linkbtn" aria-expanded={isOpen} aria-label={`جزئیات ایستگاه ${p.no}`} onClick={() => setOpen(isOpen ? null : i)}><ChevronDown size={15} style={{ transform: isOpen ? 'rotate(180deg)' : undefined }} /></button></td>
                </tr>,
                isOpen && <tr key={`${i}d`} className="qd-plan-more"><td colSpan={7}>
                  <div className="qd-plan-grid">
                    {([['stageTitle', 'عنوان مرحلهٔ ساخت'], ['procedure', 'دستورالعمل'], ['reference', 'مدرک مرجع'], ['criteria', 'معیار پذیرش'], ['frequency', 'میزان بازرسی'], ['remarks', 'ملاحظات']] as [keyof ItpPoint, string][]).map(([k, l]) => <div key={k}><span>{l}</span>{onChange ? <textarea rows={2} dir="auto" aria-label={l} value={String(p[k])} onChange={(e) => { const v = e.target.value; if (k === 'stageTitle') onChange(points.map((x) => (x.stage === p.stage ? { ...x, stageTitle: v } : x))); else set(i, { [k]: v }) }} /> : <b dir="auto">{String(p[k]) || '—'}</b>}</div>)}
                    <div className="wide"><span>مدارکی که پیمانکار باید همراه درخواست این ایستگاه بفرستد</span>{onChange ? <textarea rows={2} dir="auto" aria-label="مدارک لازم" placeholder="هر مدرک در یک سطر، مثلاً: گواهی مواد" value={p.papers.join('\n')} onChange={(e) => set(i, { papers: e.target.value.split('\n') })} onBlur={(e) => set(i, { papers: [...new Set(e.target.value.split('\n').map((x) => x.trim()).filter(Boolean))] })} /> : <b>{p.papers.join('، ') || '—'}</b>}</div>
                  </div>
                  {onChange && <div className="qd-plan-act"><label className="qd-check"><input type="checkbox" checked={p.release} onChange={(e) => set(i, { release: e.target.checked })} /> این ردیف خودِ Release Note است و با صدور آن بسته می‌شود</label>
                    <button type="button" className="im-btn im-btn-sm" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={13} /> بالا</button><button type="button" className="im-btn im-btn-sm" disabled={i === points.length - 1} onClick={() => move(i, 1)}><ArrowDown size={13} /> پایین</button>
                    <button type="button" className="im-btn im-btn-sm" onClick={() => add(i)}><Plus size={13} /> ایستگاه پس از این</button><button type="button" className="im-btn im-btn-sm qd-danger-ghost" onClick={() => { onChange(points.filter((_, k) => k !== i)); setOpen(null) }}><Trash2 size={13} /> حذف</button></div>}
                </td></tr>,
              ]
            })}
          </tbody>
        </table>
      </div>
      {onChange && <button type="button" className="im-btn im-btn-sm" onClick={() => add(points.length - 1)}><Plus size={13} /> ایستگاه تازه در انتها</button>}
      <p className="im-helper">{fa(points.length)} ایستگاه در {fa(new Set(points.map((p) => p.stage)).size)} مرحله. ایستگاه‌هایی که شمارهٔ مرحلهٔ یکسان دارند هم‌زمان پیش می‌روند؛ مرحلهٔ بعد وقتی باز می‌شود که همهٔ ایستگاه‌های H، W، A و R مرحله‌های قبل گذشته باشند.</p>
    </div>
  )
}
