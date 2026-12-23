import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, Save, X } from 'lucide-react'
import { fa } from '../execution/components/common'
import type { EngDocRow } from '../execution/epcTypes'
import { discOf } from './BdWorkList'
import { useBdStore } from './useBdStore'
import { approvedCycle, likelySeq, sourceNow, stateOf } from './validityCore'
import './basicdesign.css'

interface Row { sourceDoc: string | null; sourceId: string | null; seq: number | null; rev: string; topic: string; /** already recorded under an approved document: only a judged case moves it */ fixed: boolean }
/** the sources a document was made from, each in the revision it was taken; a document without sources says so */
export function BasisDialog({ doc, docs, change, onChange, onClose }: { doc: EngDocRow; docs: EngDocRow[]; /** what the new revision changes, asked of a document approved before */ change?: string; onChange?: (t: string) => void; onClose: () => void }) {
  const { validity: v, rstep } = useBdStore(), byId = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs])
  const st = stateOf(doc, v), frozen = st !== null && st !== 'revising' && st !== 'needs_revision' && !!approvedCycle(doc)
  const [rows, setRows] = useState<Row[]>(() => v.links.filter((l) => l.docId === doc.id).map((l) => ({ sourceDoc: l.sourceDoc, sourceId: l.sourceId, seq: l.seq, rev: l.rev, topic: l.topic, fixed: frozen })))
  const [none, setNone] = useState(v.basis.has(doc.id) && !rows.length), [q, setQ] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  // the whole register to tick from; the search and the discipline only shorten it
  const has = new Set(rows.map((r) => r.sourceDoc ?? r.sourceId)), qn = q.trim().toLowerCase(), pool = useMemo(() => docs.filter((d) => d.id !== doc.id && d.status !== 'superseded').sort((a, b) => a.docNo.localeCompare(b.docNo)), [docs, doc.id]), [disc, setDisc] = useState('')
  const found: (EngDocRow | (typeof v.sources)[number])[] = [...(disc ? [] : v.sources.filter((s) => !qn || s.title.toLowerCase().includes(qn))), ...pool.filter((d) => (!disc || discOf(d) === disc) && (!qn || `${d.docNo} ${d.title}`.toLowerCase().includes(qn)))]
  const add = (x: (typeof found)[number]) => {
    setNone(false)
    if (!('docNo' in x)) { setRows([...rows, { sourceDoc: null, sourceId: x.id, seq: x.ver, rev: x.rev, topic: '', fixed: false }]); return }
    const now = approvedCycle(x), seq = frozen ? likelySeq(doc, x) : now?.seq ?? likelySeq(doc, x)
    setRows([...rows, { sourceDoc: x.id, sourceId: null, seq, rev: x.cycles.find((c) => c.seq === seq)?.rev ?? '', topic: '', fixed: false }])
  }
  const name = (r: Row) => (r.sourceDoc ? byId.get(r.sourceDoc)?.docNo ?? '—' : v.sources.find((s) => s.id === r.sourceId)?.title ?? '—')
  const put = (i: number, p: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)))
  const unsent = rows.filter((r) => r.seq == null), old = rows.map((r, i) => ({ r, i, now: sourceNow(r, byId, v) })).filter((x) => x.now && x.r.seq != null && x.now.seq > x.r.seq)
  const refresh = () => setRows(rows.map((r) => { const n = sourceNow(r, byId, v); return n && r.seq != null && n.seq > r.seq ? { ...r, seq: n.seq, rev: n.rev } : r }))
  const save = async () => { setBusy(true); setErr(''); const e = await rstep('ex_bd_basis_set', { p_doc: doc.id, p_links: rows.map((r) => ({ source_doc: r.sourceDoc, source_id: r.sourceId, seq: r.seq, topic: r.topic })) }); setBusy(false); if (e) setErr(e); else onClose() }
  return createPortal(
    <div className="im-root bd-dlg" dir="rtl" style={{ ['--im-accent' as string]: '#0d9488' }} onClick={onClose}>
      <form className="im-card bd-form is-wide" role="dialog" aria-modal="true" aria-label="مراجع مدرک" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void save() }}>
        <div className="bd-head"><div><h2>مراجع مدرک</h2><p><bdi>{doc.docNo}</bdi> — {doc.title}</p></div><button type="button" className="im-btn im-btn-sm" onClick={onClose} aria-label="بستن"><X size={14} /></button></div>
        <p className="im-helper" style={{ margin: 0 }}>این مدرک از کدام مدارک یا منابع، چه چیزی گرفته است؟ اگر دو مدرک به هم وابسته‌اند، ارتباط برگشت را در مدرک مقابل ثبت کنید.</p>
        {rows.length > 0 && <div className="bd-wl-wrap"><table className="bd-wl-t bd-wl-in"><thead><tr><th>مرجع</th><th className="w">عنوان</th><th>ویرایش مبنا</th><th>موضوع</th><th /></tr></thead>
          <tbody>{rows.map((r, i) => { const s = r.sourceDoc ? byId.get(r.sourceDoc) : null, x = r.sourceId ? v.sources.find((y) => y.id === r.sourceId) : null; return (
            <tr key={r.sourceDoc ?? r.sourceId}><td className={s ? 'code' : undefined} dir={s ? 'ltr' : undefined}>{name(r)}</td><td className="w" title={s?.title}>{s?.title ?? 'مرجع بیرونی'}</td>
              <td>{r.fixed || x ? <b title={r.fixed ? 'مبنای مدرک تأییدشده فقط با ارزیابی اثر تغییر می‌کند' : undefined}>Rev {r.rev || '—'}</b> : <select value={r.seq ?? ''} aria-label={`ویرایش مبنای ${name(r)}`} onChange={(e) => { const c = s!.cycles.find((y) => y.seq === Number(e.target.value)); put(i, { seq: c?.seq ?? null, rev: c?.rev ?? '' }) }}>{!s!.cycles.some((c) => c.result !== 'withdrawn') && <option value="">ارسال نشده</option>}{s!.cycles.filter((c) => c.result !== 'withdrawn').map((c) => <option key={c.seq} value={c.seq}>Rev {c.rev}{c.result === 'approved' ? ' (تأییدشده)' : ''}</option>)}</select>}</td>
              <td><input dir="auto" className="bd-topic" maxLength={200} value={r.topic} placeholder="مثلاً فشار طراحی" aria-label={`موضوع ${name(r)}`} onChange={(e) => put(i, { topic: e.target.value })} /></td>
              <td className="a"><button type="button" aria-label={`حذف ${name(r)}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><X size={14} /></button></td></tr>) })}</tbody></table></div>}
        {old.length > 0 && !frozen && <p className="bd-note">{fa(old.length)} مرجع ویرایش تأییدشدهٔ تازه‌تری دارد: {old.map((x) => `${name(x.r)} Rev ${x.now!.rev}`).join('، ')}. <button type="button" className="im-btn im-btn-sm" onClick={refresh}>مدرک با ویرایش‌های تازه هماهنگ است</button></p>}
        {unsent.length > 0 && <p className="bd-note is-bad">{unsent.map(name).join('، ')} هنوز ارسال نشده است و نمی‌تواند مبنا باشد.</p>}
        <div className="bd-wl bd-pick">
          <div className="bd-wl-bar"><b>انتخاب از فهرست مدارک</b><div className="bd-wl-f"><select value={disc} aria-label="رشته" onChange={(e) => setDisc(e.target.value)}><option value="">همهٔ رشته‌ها</option>{[...new Set(pool.map(discOf))].sort().map((x) => <option key={x}>{x}</option>)}</select><input dir="auto" value={q} placeholder="جست‌وجو (اختیاری)" aria-label="جست‌وجوی مرجع" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }} /></div></div>
          <div className="bd-wl-wrap"><table className="bd-wl-t"><thead><tr><th className="k" /><th>شماره</th><th className="w">عنوان</th><th className="h">رشته</th><th>Rev</th></tr></thead><tbody>{found.map((x) => { const d = 'docNo' in x ? x : null, on = has.has(x.id), name = d ? d.docNo : 'مرجع بیرونی', title = 'docNo' in x ? x.title : x.title, sent = !d || d.cycles.some((c) => c.result !== 'withdrawn'); return (
            <tr key={x.id} className={on ? 'is-on' : undefined}><td className="k"><input type="checkbox" checked={on} disabled={!on && !sent} aria-label={`${on ? 'حذف' : 'افزودن'} ${d ? d.docNo : title}`} onChange={() => (on ? setRows(rows.filter((r) => (r.sourceDoc ?? r.sourceId) !== x.id)) : add(x))} /></td><td className={d ? 'code' : undefined} dir={d ? 'ltr' : undefined}>{name}</td><td className="w" title={title}>{title}</td><td className="h">{d ? discOf(d) : '—'}</td><td>{'docNo' in x ? approvedCycle(x)?.rev ?? [...x.cycles].reverse().find((c) => c.result !== 'withdrawn')?.rev ?? <small>ارسال نشده</small> : x.rev || '—'}</td></tr>) })}</tbody></table>
            {!found.length && <p className="bd-wl-none">موردی با این فیلتر نیست. مرجع بیرونی را در «اعتبار فنی» ثبت کنید.</p>}</div></div>
        {!rows.length && <label className="bd-check"><input type="checkbox" checked={none} onChange={(e) => setNone(e.target.checked)} /> این مدرک مرجع ندارد (خود مدرک مبناست)</label>}
        {onChange && <label className="ex-lab">در این ویرایش چه چیزی تغییر کرده است؟ (لازم)<input dir="auto" maxLength={1000} value={change ?? ''} placeholder="مثلاً ضخامت جدار از ۱۷٫۵ به ۱۹٫۱ میلی‌متر" onChange={(e) => onChange(e.target.value)} /></label>}
        {err && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{err}</p>}
        <div className="bd-row"><button type="submit" className="im-btn im-btn-primary im-btn-sm" disabled={busy || unsent.length > 0 || (!rows.length && !none)}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} ثبت مراجع</button></div>
      </form>
    </div>, document.body)
}
