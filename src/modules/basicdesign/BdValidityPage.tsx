import { useMemo, useState } from 'react'
import { Ban, CheckCircle2, GitCompareArrows, Link2, Loader2, Plus, RotateCcw, X } from 'lucide-react'
import { fa } from '../execution/components/common'
import { useEpcStore } from '../execution/store/useEpcStore'
import { officialDocs, type EngDocRow } from '../execution/epcTypes'
import { jalaliText } from '../execution/lib/periods'
import { Section } from '../finance/components/fn'
import { BasisDialog } from './BasisDialog'
import { discOf } from './BdWorkList'
import { FrozenMark } from './ValidityBits'
import { useBdStore } from './useBdStore'
import { approvedCycle, CAUSE_FA, coming, KIND_FA, OUTCOME_FA, stateOf, V_COLOR, V_FA, V_ORDER, type Cause, type ExtSource, type LogLine, type Outcome, type Reval, type SrcKind, type VState } from './validityCore'
import './basicdesign.css'
import { W, streamDocs } from './words'

const ACT: Record<string, string> = { open: 'باز شدن مورد', again: 'تغییر دوبارهٔ مرجع', 'assess-none': 'ارزیابی: بی‌اثر', 'assess-next_rev': 'ارزیابی: اصلاح در ویرایش بعدی', 'assess-revise': 'ارزیابی: نیازمند ویرایش', return: 'برگشت برای ارزیابی دوباره', confirm: 'تأیید نتیجه', reapproved: 'بسته شد با تأیید ویرایش تازه', basis: 'ثبت مراجع', stop: 'توقف کاربرد', release: 'آزادسازی کاربرد' }
const Chip = ({ s }: { s: VState }) => <span className="bd-status" style={{ ['--c' as string]: V_COLOR[s] }}>{V_FA[s]}</span>
const day = (iso: string) => jalaliText(iso.slice(0, 10))

/** «اعتبار فنی»: does each approved document still agree with what it was made from, and who has to say so */
export function BdValidityPage({ projectId, today }: { projectId: string; today: string }) {
  const { validity: v, canWrite, canApprove, routing } = useBdStore(), all = useEpcStore(streamDocs)
  const docs = useMemo(() => officialDocs(all).filter((d) => d.projectId === projectId && d.status !== 'superseded'), [all, projectId]), byId = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs])
  const rows = useMemo(() => docs.flatMap((d) => { const s = stateOf(d, v); return s ? [{ d, s }] : [] }).sort((a, b) => V_ORDER.indexOf(a.s) - V_ORDER.indexOf(b.s) || a.d.docNo.localeCompare(b.d.docNo)), [docs, v])
  const [on, setOn] = useState<VState | ''>(''), [disc, setDisc] = useState(''), [q, setQ] = useState(''), [open, setOpen] = useState<string | null>(null)
  const may = canWrite || canApprove, soon = useMemo(() => coming(byId, v), [byId, v]), qn = q.trim().toLowerCase()
  const shown = rows.filter((r) => (!on || r.s === on) && (!disc || discOf(r.d) === disc) && (!qn || `${r.d.docNo} ${r.d.title}`.toLowerCase().includes(qn)))
  const live = v.revals.filter((r) => (r.status === 'open' || r.status === 'assessed') && byId.has(r.docId)), cur = open ? byId.get(open) : null
  const nameOf = (r: { sourceDoc: string | null; sourceId: string | null }) => (r.sourceDoc ? byId.get(r.sourceDoc)?.docNo : v.sources.find((s) => s.id === r.sourceId)?.title) ?? '—'
  return (
    <div className="bd-compose" style={{ display: 'grid', gap: 12 }}>
      <Cases title="ارزیابی اثر تغییر" hint="برای هر مدرک بگویید تغییر مرجع بر آن اثر دارد یا نه. موارد مشابه را می‌توان با یک دلیل، گروهی ثبت کرد." list={live.filter((r) => r.status === 'open')} mode="assess" can={may} byId={byId} nameOf={nameOf} today={today} onOpen={setOpen} />
      <Cases title="تأیید نتیجهٔ ارزیابی" hint={W('«نیازمند ویرایش» و موارد مدارک بحرانی را رئیس مهندسی تأیید می‌کند و بقیه را سرگروه رشته نیز.')} list={live.filter((r) => r.status === 'assessed')} mode="confirm" can={live.some((r) => r.mayConfirm)} byId={byId} nameOf={nameOf} today={today} onOpen={setOpen} />
      {soon.length > 0 && <p className="bd-note">{W('اطلاع غیررسمی؛ ویرایش تازهٔ این مراجع هنوز نزد کارفرماست و با تأیید آن مدارک وابسته ارزیابی می‌شوند: ')}{soon.map((x) => `${x.source.docNo} Rev ${x.rev} (${fa(x.docs.length)} مدرک)`).join('، ')}</p>}
      <section className="im-card bd-wl" aria-label="اعتبار فنی مدارک تأییدشده">
        <div className="bd-wl-bar"><div className="mt-pills" role="group" aria-label="اعتبار فنی"><button type="button" aria-pressed={!on} className={`mt-pill${on ? '' : ' on'}`} onClick={() => setOn('')}>همهٔ تأییدشده‌ها<em>{fa(rows.length)}</em></button>{V_ORDER.map((s) => { const n = rows.filter((r) => r.s === s).length; return n > 0 && <button key={s} type="button" aria-pressed={on === s} className={`mt-pill${on === s ? ' on' : ''}`} onClick={() => setOn(s)}>{V_FA[s]}<em>{fa(n)}</em></button> })}</div>
          <div className="bd-wl-f"><select value={disc} onChange={(e) => setDisc(e.target.value)} aria-label="رشته"><option value="">همهٔ رشته‌ها</option>{[...new Set(rows.map((r) => discOf(r.d)))].sort().map((x) => <option key={x}>{x}</option>)}</select><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="شماره یا عنوان" aria-label="جست‌وجوی مدرک" dir="auto" /></div></div>
        {!shown.length ? <p className="bd-wl-none">{rows.length ? 'مدرکی با این فیلتر نیست.' : 'هنوز مدرکی تأیید نهایی نشده است.'}</p> : <div className="bd-wl-wrap"><table className="bd-wl-t">
          <thead><tr><th>شماره</th><th className="w">عنوان</th><th title="Technical Validity Status">اعتبار فنی</th><th className="h" title="Document Approval Status">تأیید نهایی</th><th className="h">رشته</th><th title="مدارک و منابعی که این مدرک از آن‌ها گرفته شده">مراجع</th><th title="مدارکی که از این مدرک گرفته شده‌اند">وابسته‌ها</th><th /></tr></thead>
          <tbody>{shown.map(({ d, s }) => { const ok = approvedCycle(d); return (
            <tr key={d.id} data-rec={d.id}><td className="code" dir="ltr">{d.docNo}</td><td className="w" title={d.title}><FrozenMark docId={d.id} />{d.critical && <b className="crit" title="بحرانی">●</b>}{d.title}</td>
              <td><span className="bd-st" style={{ ['--c' as string]: V_COLOR[s] }}>{V_FA[s]}</span></td><td className="h">{ok ? <>Rev {ok.rev} · {jalaliText(ok.resultOn!)}</> : 'Approved'}</td><td className="h">{discOf(d)}</td>
              <td>{v.basis.has(d.id) ? fa(v.links.filter((l) => l.docId === d.id).length) : '؟'}</td><td>{fa(v.links.filter((l) => l.sourceDoc === d.id).length)}</td>
              <td className="a"><button type="button" title="مراجع، وابسته‌ها و سوابق" aria-label={`جزئیات ${d.docNo}`} onClick={() => setOpen(d.id)}><Link2 size={14} /></button></td></tr>) })}</tbody></table></div>}
        <p className="bd-wl-note">تأیید مدرک با تغییر مرجع از بین نمی‌رود؛ فقط اعتبار فنی آن دوباره سنجیده می‌شود. «ارزیابی‌نشده» یعنی مراجع مدرک هنوز ثبت نشده است.</p>
      </section>
      <Sources projectId={projectId} can={may} />
      {cur && <DocPanel doc={cur} docs={docs} byId={byId} nameOf={nameOf} can={may} mayStop={routing.mayReceive} onOpen={setOpen} onClose={() => setOpen(null)} />}
    </div>
  )
}

function Cases({ title, hint, list, mode, can, byId, nameOf, today, onOpen }: { title: string; hint: string; list: Reval[]; mode: 'assess' | 'confirm'; can: boolean; byId: Map<string, EngDocRow>; nameOf: (r: Reval) => string; today: string; onOpen: (id: string) => void }) {
  const { rstep, openReview } = useBdStore()
  const [sel, setSel] = useState<Set<string>>(new Set()), [out, setOut] = useState<Outcome | ''>(''), [cause, setCause] = useState<Cause | ''>(''), [why, setWhy] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  if (!list.length) return null
  const free = list.filter((r) => mode === 'assess' || r.mayConfirm), picked = free.filter((r) => sel.has(r.id)), flip = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const run = async (act: string, p: Record<string, unknown>) => { setBusy(true); setErr(''); const e = await rstep('ex_bd_reval_act', { p_ids: picked.map((r) => r.id), p_act: act, p }); setBusy(false); if (e) setErr(e); else { setSel(new Set()); setWhy(''); setOut(''); setCause('') } }
  return (
    <Section title={`${title} (${fa(list.length)})`} hint={hint} flush>
      <div className="bd-wl-wrap"><table className="bd-wl-t">
        <thead><tr>{can && <th className="k"><input type="checkbox" aria-label="انتخاب همه" checked={free.length > 0 && picked.length === free.length} onChange={(e) => setSel(new Set(e.target.checked ? free.map((r) => r.id) : []))} /></th>}<th>مدرک</th><th className="w">عنوان</th><th>مرجع تغییرکرده</th><th>چه چیزی تغییر کرده</th>{mode === 'assess' ? <th>مهلت</th> : <th>نتیجهٔ ارزیابی</th>}<th /></tr></thead>
        <tbody>{list.map((r) => { const d = byId.get(r.docId)!, s = r.sourceDoc ? byId.get(r.sourceDoc) : null; return (
          <tr key={r.id} data-rec={r.id}>{can && <td className="k">{(mode === 'assess' || r.mayConfirm) && <input type="checkbox" checked={sel.has(r.id)} onChange={() => flip(r.id)} aria-label={`انتخاب ${d.docNo}`} />}</td>}
            <td className="code" dir="ltr">{d.docNo}</td><td className="w" title={d.title}>{d.title}</td><td><bdi>{nameOf(r)}</bdi> <small>{r.fromRev || '—'} ← {r.toRev || '—'}</small></td><td className="bd-long" title={r.changed}>{r.changed || 'اعلام نشده'}{r.note && r.status === 'open' && <em> برگشت: {r.note}</em>}</td>
            {mode === 'assess' ? <td>{r.dueOn ? <span className={`bd-left${r.dueOn < today ? ' is-late' : ''}`}>{jalaliText(r.dueOn)}</span> : '—'}</td> : <td className="bd-long" title={r.reason}><b>{OUTCOME_FA[r.outcome!]}</b>{r.cause && ` · ${CAUSE_FA[r.cause]}`}<br />{r.reason} <small>({r.assessedName})</small></td>}
            <td className="a">{s && r.toCycle && s.cycles.find((c) => c.id === r.toCycle)?.filePath && <button type="button" title="مقایسهٔ دو ویرایش مرجع" aria-label={`مقایسهٔ ویرایش‌های ${nameOf(r)}`} onClick={() => openReview({ cycleId: r.toCycle!, compare: true })}><GitCompareArrows size={14} /></button>}<button type="button" title="مراجع و سوابق مدرک" aria-label={`جزئیات ${d.docNo}`} onClick={() => onOpen(d.id)}><Link2 size={14} /></button></td></tr>) })}</tbody></table></div>
      {can && picked.length > 0 && <div className="bd-bar">
        <b>{fa(picked.length)} مورد</b>
        {mode === 'assess' && <><select value={out} aria-label="نتیجهٔ ارزیابی" onChange={(e) => setOut(e.target.value as Outcome)}><option value="">نتیجه…</option>{(Object.keys(OUTCOME_FA) as Outcome[]).map((k) => <option key={k} value={k}>{OUTCOME_FA[k]}</option>)}</select>
          {out && out !== 'none' && <select value={cause} aria-label="منشأ تغییر" onChange={(e) => setCause(e.target.value as Cause)}><option value="">منشأ تغییر…</option>{(Object.keys(CAUSE_FA) as Cause[]).map((k) => <option key={k} value={k}>{CAUSE_FA[k]}</option>)}</select>}</>}
        <input dir="auto" value={why} aria-label="دلیل" placeholder={mode === 'assess' ? 'دلیل فنی (لازم)' : 'توضیح؛ برای برگشت لازم است'} onChange={(e) => setWhy(e.target.value)} />
        {err && <span className="ex-bad" role="alert">{err}</span>}{busy && <Loader2 size={15} className="animate-spin" aria-label="در حال ثبت" />}
        {mode === 'assess' ? <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={busy || !out || why.trim().length < 10 || (out !== 'none' && !cause)} onClick={() => void run('assess', { outcome: out, reason: why, cause: cause || null })}><CheckCircle2 size={13} /> ثبت ارزیابی</button>
          : <span style={{ display: 'inline-flex', gap: 6 }}><button type="button" className="im-btn im-btn-sm" disabled={busy || !why.trim()} onClick={() => void run('return', { reason: why })}><RotateCcw size={13} /> برگشت</button><button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={busy} onClick={() => void run('confirm', { reason: why })}><CheckCircle2 size={13} /> تأیید نتیجه</button></span>}
      </div>}
    </Section>
  )
}

function Sources({ projectId, can }: { projectId: string; can: boolean }) {
  const { validity: v, rstep } = useBdStore(), [f, setF] = useState<{ id: string | null; title: string; kind: SrcKind; rev: string; was: string; changed: string } | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const save = async () => { if (!f) return; setBusy(true); const e = await rstep('ex_bd_source_save', { p_project: projectId, p_id: f.id, p_title: f.title, p_kind: f.kind, p_rev: f.rev, p_changed: f.changed }); setBusy(false); setErr(e ?? ''); if (!e) setF(null) }
  const used = (s: ExtSource) => v.links.filter((l) => l.sourceId === s.id).length
  return (
    <Section title="مراجع بیرونی" hint={W('نامهٔ کارفرما، مدرک سازنده، استاندارد یا هر منبعی که در فهرست مدارک نیست. با ثبت ویرایش تازه، مدارک وابسته برای ارزیابی باز می‌شوند.')} flush>
      {v.sources.length > 0 && <div className="bd-wl-wrap"><table className="bd-wl-t"><thead><tr><th className="w">عنوان</th><th>نوع</th><th>ویرایش یا شماره</th><th>آخرین تغییر</th><th>مدارک وابسته</th><th /></tr></thead><tbody>{v.sources.map((s) => <tr key={s.id}><td className="w" title={s.title}>{s.title}</td><td>{KIND_FA[s.kind]}</td><td><bdi>{s.rev || '—'}</bdi></td><td className="bd-long" title={s.changed}>{s.changed || '—'}</td><td>{fa(used(s))}</td><td className="a">{can && <button type="button" className="im-btn im-btn-sm" onClick={() => setF({ id: s.id, title: s.title, kind: s.kind, rev: s.rev, was: s.rev, changed: '' })}>ثبت تغییر</button>}</td></tr>)}</tbody></table></div>}
      {can && <div className="bd-row" style={{ padding: '10px 14px' }}>{!f ? <button type="button" className="im-btn im-btn-sm" onClick={() => setF({ id: null, title: '', kind: 'letter', rev: '', was: '', changed: '' })}><Plus size={13} /> مرجع بیرونی</button> : <>
        <label className="ex-lab" style={{ flex: '2 1 200px' }}>عنوان<input dir="auto" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label><label className="ex-lab">نوع<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as SrcKind })}>{(Object.keys(KIND_FA) as SrcKind[]).map((k) => <option key={k} value={k}>{KIND_FA[k]}</option>)}</select></label>
        <label className="ex-lab">ویرایش، شماره یا تاریخ<input dir="auto" style={{ width: 130 }} value={f.rev} onChange={(e) => setF({ ...f, rev: e.target.value })} /></label>{f.id && f.rev.trim() !== f.was && <label className="ex-lab" style={{ flex: '2 1 220px' }}>چه چیزی تغییر کرده است؟<input dir="auto" value={f.changed} onChange={(e) => setF({ ...f, changed: e.target.value })} /></label>}
        <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={busy || !f.title.trim() || (!!f.id && f.rev.trim() !== f.was && !f.changed.trim())} onClick={() => void save()}>ثبت</button><button type="button" className="im-btn im-btn-sm" onClick={() => setF(null)}>انصراف</button></>}
        {err && <span className="ex-bad" role="alert">{err}</span>}</div>}
    </Section>
  )
}

/** one document: what it stands on, what stands on it, and everything that was judged about it */
function DocPanel({ doc, docs, byId, nameOf, can, mayStop, onOpen, onClose }: { doc: EngDocRow; docs: EngDocRow[]; byId: Map<string, EngDocRow>; nameOf: (r: { sourceDoc: string | null; sourceId: string | null }) => string; can: boolean; mayStop: boolean; onOpen: (id: string) => void; onClose: () => void }) {
  const { validity: v, rstep } = useBdStore(), [edit, setEdit] = useState(false), [why, setWhy] = useState<string | null>(null), [err, setErr] = useState('')
  const s = stateOf(doc, v), up = v.links.filter((l) => l.docId === doc.id), down = v.links.filter((l) => l.sourceDoc === doc.id && byId.has(l.docId)), ok = approvedCycle(doc), stop = v.stops.get(doc.id)
  const log: (LogLine & { on?: string })[] = [...(v.basis.get(doc.id)?.log ?? []), ...v.stopLog.filter((g) => g.docId === doc.id), ...v.revals.filter((r) => r.docId === doc.id).flatMap((r) => r.log.map((g) => ({ ...g, on: `${nameOf(r)} ${r.fromRev || '—'}←${r.toRev}` })))].sort((a, b) => (a.at < b.at ? 1 : -1))
  if (edit) return <BasisDialog doc={doc} docs={docs} onClose={() => setEdit(false)} />
  return (
    <div className="im-root bd-dlg" dir="rtl" style={{ ['--im-accent' as string]: '#0d9488' }} onClick={onClose} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <div className="im-card bd-form is-wide" role="dialog" aria-modal="true" aria-label="اعتبار فنی مدرک" onClick={(e) => e.stopPropagation()}>
        <div className="bd-head"><div><h2><bdi>{doc.docNo}</bdi></h2><p>{doc.title}</p></div>{s && <Chip s={s} />}<button type="button" autoFocus className="im-btn im-btn-sm" onClick={onClose} aria-label="بستن"><X size={14} /></button></div>
        <p className="im-helper" style={{ margin: 0 }}>وضعیت تأیید: {ok ? `Approved، Rev ${ok.rev}، ${jalaliText(ok.resultOn!)}` : 'Approved'}{stop && ` · کاربرد متوقف: ${stop.reason} (${stop.name}، ${day(stop.at)})`}</p>
        <div className="bd-two"><div><h3>این مدرک از این‌ها گرفته شده است</h3>{!v.basis.has(doc.id) ? <p className="bd-note">مراجع این مدرک ثبت نشده است.</p> : !up.length ? <p className="sub">مرجع ندارد؛ خود مدرک مبناست.</p> : <ul>{up.map((l) => <li key={l.id}><button type="button" disabled={!l.sourceDoc || !byId.has(l.sourceDoc)} onClick={() => onOpen(l.sourceDoc!)}><bdi>{nameOf(l)}</bdi></button> Rev {l.rev || '—'}{l.topic && ` · ${l.topic}`}</li>)}</ul>}</div>
          <div><h3>این مدارک از آن گرفته شده‌اند</h3>{!down.length ? <p className="sub">وابسته‌ای ثبت نشده است.</p> : <ul>{down.map((l) => <li key={l.id}><button type="button" onClick={() => onOpen(l.docId)}><bdi>{byId.get(l.docId)!.docNo}</bdi></button> با Rev {l.rev || '—'}{l.topic && ` · ${l.topic}`}</li>)}</ul>}</div></div>
        <div className="bd-row">{can && <button type="button" className="im-btn im-btn-sm im-btn-primary" onClick={() => setEdit(true)}><Link2 size={13} /> {v.basis.has(doc.id) ? 'ویرایش مراجع' : 'ثبت مراجع'}</button>}{mayStop && why === null && <button type="button" className={`im-btn im-btn-sm${stop ? '' : ' im-btn-danger'}`} onClick={() => setWhy('')}><Ban size={13} /> {stop ? 'آزادسازی کاربرد' : 'توقف کاربرد'}</button>}</div>
        {why !== null && <div className="bd-row"><label className="ex-lab" style={{ flex: '1 1 260px' }}>دلیل {stop ? 'آزادسازی' : 'توقف'}<input autoFocus dir="auto" value={why} onChange={(e) => setWhy(e.target.value)} /></label><button type="button" className="im-btn im-btn-sm im-btn-primary" disabled={why.trim().length < 10} onClick={() => void rstep('ex_bd_stop_set', { p_doc: doc.id, p_reason: why }).then((e) => { setErr(e ?? ''); if (!e) setWhy(null) })}>ثبت</button><button type="button" className="im-btn im-btn-sm" onClick={() => setWhy(null)}>انصراف</button></div>}
        {err && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{err}</p>}
        {log.length > 0 && <details className="bd-more" open><summary>سوابق</summary><ul>{log.map((g, i) => <li key={i}><b>{ACT[g.act] ?? g.act}</b>{g.on && <> · <bdi>{g.on}</bdi></>} — {g.name || 'سامانه'}، {day(g.at)}{g.note && `: ${g.note}`}</li>)}</ul></details>}
      </div>
    </div>
  )
}
