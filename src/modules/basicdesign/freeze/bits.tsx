import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, X } from 'lucide-react'
import { fa } from '../../execution/components/common'
import type { EngDocRow } from '../../execution/epcTypes'
import { discOf } from '../BdWorkList'

/** a dialog of this section; its own error line, and one primary button that waits */
export function Dlg({ title, sub, children, onClose, onSubmit, action, disabled, danger, wide, note }: { title: string; sub?: ReactNode; children: ReactNode; onClose: () => void; /** returns the reason when refused; closes when null */ onSubmit?: () => Promise<string | null>; action?: ReactNode; disabled?: boolean; danger?: boolean; wide?: boolean; note?: ReactNode }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose, busy])
  const go = async () => { if (!onSubmit) return; setBusy(true); setErr(''); const e = await onSubmit(); setBusy(false); if (e) setErr(e); else onClose() }
  return createPortal(
    <div className="im-root bd-dlg" dir="rtl" style={{ ['--im-accent' as string]: '#0d9488' }}>
      <form className={`im-card bd-form${wide ? ' is-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} onSubmit={(e) => { e.preventDefault(); void go() }}>
        <div className="bd-head"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div><button type="button" className="im-btn im-btn-sm" onClick={onClose} disabled={busy} aria-label="بستن"><X size={14} /></button></div>
        {children}
        {err && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{err}</p>}
        {onSubmit && <div className="bd-row"><button type="submit" className={`im-btn im-btn-sm ${danger ? 'im-btn-danger' : 'im-btn-primary'}`} disabled={busy || disabled}>{busy && <Loader2 size={13} className="animate-spin" />}{action}</button>{note && <span className="im-helper" style={{ margin: 0 }}>{note}</span>}</div>}
      </form>
    </div>, document.body)
}
/** the documents of the register to choose from; `fixed` ones are in and stay in */
export function DocPick({ docs, sel, setSel, tag, fixed }: { docs: EngDocRow[]; sel: Set<string>; setSel: (s: Set<string>) => void; tag?: (d: EngDocRow) => ReactNode; fixed?: Set<string> }) {
  const [q, setQ] = useState(''), [disc, setDisc] = useState(''), qn = q.trim().toLowerCase()
  const shown = docs.filter((d) => (!disc || discOf(d) === disc) && (!qn || `${d.docNo} ${d.title}`.toLowerCase().includes(qn))), free = shown.filter((d) => !fixed?.has(d.id)), all = free.length > 0 && free.every((d) => sel.has(d.id))
  const flip = (ids: string[], on: boolean) => { const n = new Set(sel); for (const i of ids) if (on) n.add(i); else n.delete(i); setSel(n) }
  return (
    <div className="bd-wl fz-pick">
      <div className="bd-wl-bar"><b>{fa(sel.size)} مدرک از {fa(docs.length)}</b><div className="bd-wl-f"><select value={disc} onChange={(e) => setDisc(e.target.value)} aria-label="رشته"><option value="">همهٔ رشته‌ها</option>{[...new Set(docs.map(discOf))].sort().map((x) => <option key={x}>{x}</option>)}</select><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="شماره یا عنوان" aria-label="جست‌وجوی مدرک" dir="auto" /></div></div>
      <div className="bd-wl-wrap"><table className="bd-wl-t"><thead><tr><th className="k"><input type="checkbox" aria-label="انتخاب همه" checked={all} onChange={(e) => flip(free.map((d) => d.id), e.target.checked)} /></th><th>شماره</th><th className="w">عنوان</th><th>Rev</th><th>وضعیت</th></tr></thead>
        <tbody>{shown.map((d) => <tr key={d.id}><td className="k"><input type="checkbox" checked={sel.has(d.id)} disabled={fixed?.has(d.id)} onChange={(e) => flip([d.id], e.target.checked)} aria-label={`انتخاب ${d.docNo}`} /></td><td className="code" dir="ltr">{d.docNo}</td><td className="w" title={d.title}>{d.title}</td><td>{d.cycles.filter((c) => c.result !== 'withdrawn').pop()?.rev ?? '—'}</td><td>{tag?.(d)}</td></tr>)}</tbody></table>
        {!shown.length && <p className="bd-wl-none">مدرکی با این فیلتر نیست.</p>}</div>
    </div>)
}
export const Dot = ({ c, children }: { c: string; children: ReactNode }) => <span className="bd-st" style={{ ['--c' as string]: c }}>{children}</span>
export const refuse = (r: { error: string } | { data: unknown }): string | null => ('error' in r ? r.error : null)
