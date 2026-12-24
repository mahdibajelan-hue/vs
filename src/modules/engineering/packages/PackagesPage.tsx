import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronLeft, Loader2, PackagePlus, Plus, RotateCcw, Save, Sparkles, Trash2 } from 'lucide-react'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { supabase } from '../../../lib/supabaseClient'
import type { EpcModel } from '../../execution/lib/useEpcModel'
import type { PackView } from '../../execution/lib/engine/packages'
import { useEpcStore } from '../../execution/store/useEpcStore'
import { useExecutionStore } from '../../execution/store/useExecutionStore'
import { ENG_STATUS_LABEL_FA, type EngDocRow } from '../../execution/epcTypes'
import { jalaliText } from '../../execution/lib/periods'
import { Empty, fa } from '../../execution/components/common'
import { canonDiscipline } from '../lib/disciplines'
import { useStreamDocs } from '../lib/stream'
import { PACKS, NO_LEARNED, planPackages, type ActIn, type DocIn, type Learned } from './catalog'
import './packages.css'

const SRC_FA = { rule: 'پیشنهاد سامانه', learned: 'از پروژه‌های قبلی', link: 'از ارتباط‌های قبلی', hand: 'افزودهٔ کاربر' } as const
const disc = (d: EngDocRow) => canonDiscipline(d.discipline, d.docNo) || 'بدون رشته'

/** what the suggestions are made of: the rows of the project, its documents, and what earlier projects taught */
function useSuggest(m: EpcModel, projectId: string, can: boolean) {
  const all = useStreamDocs(), books = useExecutionStore((s) => s.books)
  const docs = useMemo(() => all.filter((d) => d.projectId === projectId && d.status !== 'superseded'), [all, projectId])
  const acts = useMemo(() => m.ex.activities.filter((a) => a.active && a.approval === 'approved'), [m.ex.activities])
  const actIn = useMemo(() => { const t = new Map(books.map((b) => [b.id, b.title])); return acts.map((a): ActIn => ({ id: a.id, itemNo: a.itemNo, title: a.title, chapter: a.chapter, book: `${a.weightGroup} ${a.bookId ? t.get(a.bookId) ?? '' : ''}`, parentId: a.parentActivityId })) }, [acts, books])
  const docIn = useMemo(() => docs.map((d): DocIn => ({ id: d.id, docNo: d.docNo, title: d.title, discipline: disc(d), category: d.category })), [docs])
  const [learned, setLearned] = useState<Learned>(NO_LEARNED), [from, setFrom] = useState('')
  useEffect(() => { if (can) void supabase.rpc('ex_pkg_learned', { p_project: projectId }).then(({ data }) => { if (data) setLearned(data as Learned) }) }, [projectId, can])
  return { docs, acts, actIn, docIn, learned, from, setFrom, basis: from === '' ? null : from }
}

/** «بسته‌های کاری»: which documents each piece of real work cannot start without — suggested by the system, reviewed by a person package by package */
export function PackagesPage({ m, projectId, can, before }: { m: EpcModel; projectId: string; can: boolean; /** the links typed row by row, kept as they were */ before: ReactNode }) {
  const epc = useEpcStore(), s = useSuggest(m, projectId, can)
  const [open, setOpen] = useState<string | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [make, setMake] = useState(false)
  const packs = m.packs, mine = useMemo(() => epc.packages.filter((p) => p.projectId === projectId), [epc.packages, projectId])
  const placed = useMemo(() => new Map(epc.packageActs.filter((x) => x.projectId === projectId).map((x) => [x.id, x.packageId])), [epc.packageActs, projectId])
  const links = useMemo(() => epc.docLinks.filter((l) => l.projectId === projectId), [epc.docLinks, projectId])
  const have = useMemo(() => packs.map((v) => ({ key: v.pack.key, title: v.pack.title, lead: v.pack.lead })), [packs])
  const plan = useMemo(() => planPackages(s.actIn, s.docIn, s.learned, s.basis, have), [s.actIn, s.docIn, s.learned, s.basis, have])
  const save = async (input: Record<string, unknown>) => { setBusy(true); setErr(''); const e = await epc.savePackages(projectId, input); setBusy(false); if (e) setErr(e); return !e }
  const alert = err && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{err}</p>
  const basis = s.learned.projects.length > 0 && <label className="ex-lab">مبنای پیشنهاد<select value={s.from} onChange={(e) => s.setFrom(e.target.value)}><option value="">قواعد سامانه و همهٔ پروژه‌های مرورشده</option><option value="none">فقط قواعد سامانه</option>{s.learned.projects.filter((p) => p.name).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
  const old = links.length > 0 && <details><summary>ارتباط‌های قبلی، ردیف به ردیف ({fa(links.length)})</summary>{before}</details>

  if (!mine.length) {
    if (!s.acts.length) return <Empty>این پروژه هنوز فعالیت اجرایی ندارد. پس از ورود ردیف‌های پیمان در «اجرا»، بسته‌های کاری از روی آن‌ها ساخته می‌شود.</Empty>
    const build = () => {
      const place = new Map(plan.acts.map((x) => [x.id, x.key])), key = (d: string, k: string) => `${k}|${d}`
      const moved = new Map(links.flatMap((l) => { const k = place.get(l.activityId); return k ? [[key(l.docId, k), { key: k, id: l.docId, state: 'confirmed', src: 'link' }] as const] : [] }))
      void save({ soft: true, packs: plan.packs, acts: plan.acts, docs: [...moved.values(), ...plan.docs.filter((x) => !moved.has(key(x.id, x.key)))] })
    }
    return (
      <div className="pk">
        <section className="im-card pk-start">
          <h2>ساخت بسته‌های کاری پروژه</h2>
          <p>به‌جای وصل کردن تک‌تک مدارک به ردیف‌های فهرست‌بها، سامانه {fa(plan.acts.filter((x) => x.key).length)} ردیف این پروژه را در {fa(plan.packs.length)} بستهٔ کاری می‌گذارد و مدارک لازم هر بسته را پیشنهاد می‌دهد. سپس هر بسته را یک بار مرور می‌کنید و مدارک اضافه را برمی‌دارید.{links.length > 0 && ` ${fa(links.length)} ارتباط ثبت‌شدهٔ قبلی حفظ و به بسته‌ها منتقل می‌شود.`}</p>
          <ul className="pk-prev">{plan.packs.map((p) => <li key={p.key}>{p.title}<em>{fa(plan.docs.filter((d) => d.key === p.key).length)} مدرک</em></li>)}</ul>
          <div className="pk-f">{can && basis}{can ? <button className="im-btn im-btn-primary" disabled={busy || !plan.packs.length} onClick={build}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} ساخت {fa(plan.packs.length)} بسته</button> : <small className="im-helper">ساخت بسته‌ها با کسانی است که اجازهٔ ویرایش فعالیت‌های پروژه را دارند.</small>}</div>
          {alert}
        </section>
        {old || (can && <details><summary>ثبت ارتباط ردیف به ردیف (روش قبلی)</summary>{before}</details>)}
      </div>)
  }

  // what has arrived since: rows without a place, documents nobody has judged for a package
  const known = new Set(epc.packageDocs.filter((x) => x.projectId === projectId).map((x) => `${x.packageId}|${x.docId}`)), idOf = new Map(packs.map((v) => [v.pack.key, v.pack.id])), gone = new Set(mine.filter((p) => !p.active).map((p) => p.key))
  const newActs = plan.acts.filter((x) => !placed.has(x.id) && !(x.key && gone.has(x.key))), newKeys = new Set(newActs.flatMap((x) => (x.key && !idOf.has(x.key) ? [x.key] : [])))
  const newDocs = plan.docs.filter((x) => (idOf.has(x.key) ? !known.has(`${idOf.get(x.key)}|${x.id}`) : newKeys.has(x.key)))
  const loose = s.acts.filter((a) => !placed.get(a.id) || !packs.some((v) => v.pack.id === placed.get(a.id))), done = packs.filter((v) => v.pack.reviewedAt).length
  return (
    <div className="pk">
      <div className="im-card pk-bar">
        <span>{done === packs.length ? 'همهٔ بسته‌ها مرور شده‌اند.' : <><b>{fa(done)} از {fa(packs.length)}</b> بسته مرور شده است. هشدار و اولویت کارتابل فقط از بسته‌های مرورشده می‌آید.</>}{done < packs.length && <span className="pk-m" aria-hidden><i style={{ width: `${(done / packs.length) * 100}%` }} /></span>}</span>
        {can && newActs.length + newDocs.length > 0 && <button className="im-btn im-btn-sm" disabled={busy} title="ردیف‌ها و مدارکی که پس از ساخت بسته‌ها اضافه شده‌اند" onClick={() => void save({ soft: true, packs: plan.packs.filter((p) => newKeys.has(p.key)), acts: newActs, docs: newDocs, reopen: [...new Set(newDocs.map((x) => x.key))] })}><Sparkles size={13} /> افزودن پیشنهادهای تازه ({fa(newActs.length + newDocs.length)})</button>}
        {can && <button className="im-btn im-btn-sm" aria-expanded={make} onClick={() => setMake(!make)}><PackagePlus size={13} /> بستهٔ تازه</button>}
      </div>
      {make && <NewPack taken={new Set(packs.map((v) => v.pack.key))} busy={busy} onMake={async (p) => {
        const more = planPackages(s.actIn, s.docIn, s.learned, s.basis, [...have, p]).docs.filter((x) => x.key === p.key)
        if (await save({ soft: true, packs: [{ ...p, sort: PACKS.findIndex((x) => x.key === p.key) + 1 || 90, active: true }], docs: more })) { setMake(false); setOpen(p.key) }
      }} />}
      {alert}
      <div className="im-card pk-list">{packs.map((v) => { const on = open === v.pack.key, sug = v.needs.filter((n) => n.mark === 'suggested').length; return (
        <div key={v.pack.id} className={`pk-item${on ? ' on' : ''}`}>
          <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : v.pack.key)}>
            <b>{v.pack.title}</b><small>{v.start ? `شروع ${jalaliText(v.start)}` : 'بدون تاریخ شروع'}</small>
            <small>{fa(v.needs.length)} مدرک{sug ? `، ${fa(sug)} پیشنهاد` : ''} · {fa(v.rows.length)} ردیف</small>
            <span className="pk-tag" style={{ ['--c' as string]: v.pack.reviewedAt ? '#22c55e' : '#f59e0b' }}>{v.pack.reviewedAt ? 'مرور شده' : 'منتظر مرور'}</span><ChevronLeft size={15} aria-hidden />
          </button>
          {on && <PackForm key={`${v.pack.id}:${v.pack.reviewedAt}`} v={v} m={m} docs={s.docs} packs={packs} can={can} busy={busy} save={save} />}
        </div>) })}</div>
      {loose.length > 0 && <details><summary>ردیف‌های بدون بسته ({fa(loose.length)})</summary><p className="im-helper" style={{ margin: '0 0 8px' }}>حمل و بارگیری به بسته‌ای نیاز ندارد. اگر ردیفی کار مستقلی است، بستهٔ آن را انتخاب کنید.</p>
        <div className="pk-t"><table><thead><tr><th>ردیف</th><th>شرح</th><th>بسته</th></tr></thead><tbody>{loose.map((a) => <tr key={a.id}><td className="code">{a.itemNo || '—'}</td><td className="w">{a.title}</td><td><PackSelect packs={packs} value="" disabled={!can || busy} label={a.title} onChange={(k) => void save({ acts: [{ id: a.id, key: k, hand: true }] })} /></td></tr>)}</tbody></table></div></details>}
      {old}
    </div>
  )
}

function PackSelect({ packs, value, disabled, label, onChange }: { packs: PackView[]; value: string; disabled: boolean; label: string; onChange: (key: string | null) => void }) {
  return <select value={value} disabled={disabled} aria-label={`بستهٔ ${label.slice(0, 40)}`} onChange={(e) => onChange(e.target.value || null)}><option value="">بدون بسته</option>{packs.map((p) => <option key={p.pack.key} value={p.pack.key}>{p.pack.title}</option>)}</select>
}

function NewPack({ taken, busy, onMake }: { taken: Set<string>; busy: boolean; onMake: (p: { key: string; title: string; lead: number }) => Promise<void> }) {
  const left = PACKS.filter((p) => !taken.has(p.key)), [key, setKey] = useState(left[0]?.key ?? ''), [title, setTitle] = useState('')
  const own = !key, ready = left.find((p) => p.key === key)
  return (
    <form className="im-card pk-start" onSubmit={(e) => { e.preventDefault(); void onMake(ready ?? { key: `x-${Date.now().toString(36)}`, title: title.trim(), lead: 14 }) }}>
      <div className="pk-f">
        <label className="ex-lab">بسته<select value={key} onChange={(e) => setKey(e.target.value)}>{left.map((p) => <option key={p.key} value={p.key}>{p.title}</option>)}<option value="">بستهٔ دلخواه…</option></select></label>
        {own && <label className="ex-lab">نام بسته<input value={title} maxLength={120} dir="auto" autoFocus onChange={(e) => setTitle(e.target.value)} /></label>}
        <button className="im-btn im-btn-primary im-btn-sm" disabled={busy || (own && !title.trim())}><Plus size={13} /> ساخت بسته</button>
        <small className="im-helper" style={{ margin: 0 }}>{own ? 'مدارک، ردیف‌ها و تاریخ شروع را پس از ساخت تعیین می‌کنید.' : 'مدارک مناسب خودکار پیشنهاد می‌شود. اگر ردیفی در آن نباشد، تاریخ شروع را خودتان وارد کنید.'}</small>
      </div>
    </form>
  )
}

/** one package: its date, its documents to tick, its rows; a single save that also says it has been reviewed */
function PackForm({ v, m, docs, packs, can, busy, save }: { v: PackView; m: EpcModel; docs: EngDocRow[]; packs: PackView[]; can: boolean; busy: boolean; save: (x: Record<string, unknown>) => Promise<boolean> }) {
  const all = useEpcStore((s) => s.packageDocs), rows = useMemo(() => all.filter((x) => x.packageId === v.pack.id), [all, v.pack.id]), byId = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs])
  const [title, setTitle] = useState(v.pack.title), [start, setStart] = useState(v.pack.startOn ?? ''), [lead, setLead] = useState(v.pack.lead)
  const [tick, setTick] = useState<Map<string, boolean>>(new Map()), [move, setMove] = useState<Map<string, string | null>>(new Map())
  const [pick, setPick] = useState(false), [q, setQ] = useState(''), [dq, setDq] = useState('')
  const on = (id: string) => tick.get(id) ?? rows.some((r) => r.docId === id && r.state !== 'removed')
  const flip = (id: string) => setTick(new Map(tick).set(id, !on(id)))
  // what was removed stays at the end of the list, to be taken back
  const list = [...rows.filter((r) => byId.has(r.docId)).sort((a, b) => Number(a.state === 'removed') - Number(b.state === 'removed') || byId.get(a.docId)!.docNo.localeCompare(byId.get(b.docId)!.docNo)).map((r) => ({ d: byId.get(r.docId)!, src: r.source, sure: r.state === 'confirmed' })), ...[...tick.keys()].filter((id) => !rows.some((r) => r.docId === id) && byId.has(id)).map((id) => ({ d: byId.get(id)!, src: 'hand' as const, sure: false }))]
  const qn = q.trim().toLowerCase(), pool = useMemo(() => docs.filter((d) => !rows.some((r) => r.docId === d.id)), [docs, rows]), found = pool.filter((d) => (!dq || disc(d) === dq) && (!qn || `${d.docNo} ${d.title}`.toLowerCase().includes(qn)))
  const submit = () => void save({
    packs: [{ key: v.pack.key, title: title.trim() || v.pack.title, lead, start }],
    docs: [...tick].filter(([id, yes]) => { const r = rows.find((x) => x.docId === id); return yes ? r?.state !== 'confirmed' : !!r }).map(([id, yes]) => ({ key: v.pack.key, id, state: yes ? 'confirmed' : 'removed', src: rows.find((r) => r.docId === id)?.source ?? 'hand' })),
    acts: [...move].map(([id, key]) => ({ id, key, hand: true })), review: [v.pack.key],
  })
  const drop = () => { if (window.confirm(`بستهٔ «${v.pack.title}» حذف شود؟ ردیف‌های آن بدون بسته می‌شوند.`)) void save({ packs: [{ key: v.pack.key, active: false }], acts: v.rows.map((a) => ({ id: a.id, key: null, hand: true })) }) }
  return (
    <div className="pk-body">
      <div className="pk-f">
        <label className="ex-lab">نام بسته<input value={title} maxLength={120} dir="auto" disabled={!can} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="ex-lab">تاریخ شروع{can ? <JalaliDateInput value={start || v.planned || ''} onChange={(x) => setStart(x === v.planned ? '' : x)} /> : <b>{v.start ? jalaliText(v.start) : '—'}</b>}</label>
        {can && start && v.planned && <button type="button" className="im-btn im-btn-sm" onClick={() => setStart('')}><RotateCcw size={12} /> تاریخ برنامه ({jalaliText(v.planned)})</button>}
        <label className="ex-lab">آماده‌شدن مدارک، چند روز پیش از شروع{can ? <input className="n" type="number" min={0} max={365} value={lead} onChange={(e) => setLead(Math.max(0, Math.min(365, Math.round(Number(e.target.value) || 0))))} /> : <b>{fa(lead)}</b>}</label>
        <small className="im-helper" style={{ margin: 0 }}>{start ? 'این تاریخ را کاربر وارد کرده و از برنامهٔ زمان‌بندی جداست.' : v.planned ? 'تاریخ از شروع برنامه‌ای ردیف‌های بسته خوانده می‌شود و با تغییر برنامه عوض می‌شود.' : 'ردیف‌های این بسته تاریخ برنامه‌ای ندارند؛ تاریخ شروع را وارد کنید.'}</small>
      </div>
      {list.length > 0 ? <div className="pk-t"><table><thead><tr><th aria-label="لازم" /><th className="h">شماره</th><th>عنوان</th><th className="h">رشته</th><th>وضعیت</th><th className="h">منشأ</th></tr></thead><tbody>{list.map(({ d, src, sure }) => <tr key={d.id} className={on(d.id) ? undefined : 'off'}>
        <td className="k"><label><input type="checkbox" checked={on(d.id)} disabled={!can} onChange={() => flip(d.id)} aria-label={`${d.docNo} برای این کار لازم است`} /></label></td><td className="code h">{d.docNo}</td><td className="w"><small className="c">{d.docNo}</small>{d.title}</td><td className="h">{disc(d)}</td><td style={{ whiteSpace: 'nowrap' }}>{ENG_STATUS_LABEL_FA[d.status]}</td><td className="h"><span className="pk-tag" style={{ ['--c' as string]: sure ? '#22c55e' : '#6366f1' }}>{sure ? 'مرورشده' : SRC_FA[src]}</span></td></tr>)}</tbody></table></div>
        : <p className="im-helper" style={{ margin: 0 }}>مدرکی برای این بسته پیشنهاد نشده است. مدارک لازم را از فهرست اضافه کنید.</p>}
      {can && pick && <div style={{ display: 'grid', gap: 8 }}>
        <div className="pk-f"><label className="ex-lab">رشته<select value={dq} onChange={(e) => setDq(e.target.value)}><option value="">همهٔ رشته‌ها</option>{[...new Set(pool.map(disc))].sort().map((x) => <option key={x}>{x}</option>)}</select></label><label className="ex-lab">جست‌وجو (اختیاری)<input value={q} dir="auto" onChange={(e) => setQ(e.target.value)} /></label></div>
        <div className="pk-t" style={{ maxHeight: 260 }}><table><tbody>{found.map((d) => <tr key={d.id}><td className="k"><label><input type="checkbox" checked={!!tick.get(d.id)} onChange={() => { const t = new Map(tick); if (t.get(d.id)) t.delete(d.id); else t.set(d.id, true); setTick(t) }} aria-label={`افزودن ${d.docNo}`} /></label></td><td className="code h">{d.docNo}</td><td className="w"><small className="c">{d.docNo}</small>{d.title}</td><td className="h">{disc(d)}</td></tr>)}{!found.length && <tr><td className="sub">مدرکی با این فیلتر نیست.</td></tr>}</tbody></table></div></div>}
      {v.rows.length > 0 && <details><summary>ردیف‌های فهرست‌بها در این بسته ({fa(v.rows.length)})</summary><div className="pk-t"><table><thead><tr><th>ردیف</th><th>شرح</th><th>شروع برنامه‌ای</th><th>بسته</th></tr></thead><tbody>{v.rows.map((a) => <tr key={a.id}><td className="code">{m.ex.actById.get(a.id)?.itemNo || '—'}</td><td className="w">{a.title}</td><td style={{ whiteSpace: 'nowrap' }}>{a.plannedStart ? jalaliText(a.plannedStart) : '—'}</td><td><PackSelect packs={packs} value={move.has(a.id) ? move.get(a.id) ?? '' : v.pack.key} disabled={!can} label={a.title} onChange={(k) => setMove(new Map(move).set(a.id, k))} /></td></tr>)}</tbody></table></div></details>}
      {can && <div className="pk-foot">
        <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={busy} onClick={submit}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} {v.pack.reviewedAt ? 'ثبت تغییرات' : 'تأیید مدارک و پایان مرور'}</button>
        <button type="button" className="im-btn im-btn-sm" aria-expanded={pick} onClick={() => setPick(!pick)}><Plus size={13} /> افزودن مدرک</button>
        <i /><button type="button" className="im-btn im-btn-sm im-btn-danger" disabled={busy} onClick={drop}><Trash2 size={13} /> حذف بسته</button>
      </div>}
    </div>
  )
}
