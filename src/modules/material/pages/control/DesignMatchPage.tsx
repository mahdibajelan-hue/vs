import { useEffect, useMemo, useState } from 'react'
import { Check, FileUp, Trash2 } from 'lucide-react'
import { useMaterialStore } from '../../store/useMaterialStore'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { useMaterialModel } from '../../lib/control/useMaterialModel'
import { Chip, DataTable, KpiCard, Section, parseNum, type Col } from '../../../finance/components/fn'
import { ModalPortal } from '../../../../components/common/ModalPortal'
import { fa } from '../../components/control/common'
import { compareRevisions, matchDesign, splitAcross, type Candidate, type RevisionDiff } from '../../lib/control/mto'
import { unitFactor } from '../../lib/control/specs'
import { REV_STATUS_FA, fetchLines, partLabel, useDesign, type DesignLine } from '../../lib/control/useDesign'
import { placeText } from '../../lib/control/places'
import { MtoImport } from '../../components/control/MtoImport'
import type { Material } from '../../types'

type View = 'open' | 'linked' | 'outside' | 'diff'
/** the same goods in the same state (and, when joined, joined to the same items) */
interface Group { key: string; state: DesignLine['state']; lines: DesignLine[]; qty: number; candidates: Candidate[] }
const titleOf = (x: Pick<DesignLine, 'description' | 'materialCode'>) => x.description || x.materialCode || '—'
const subOf = (x: { materialCode: string; size: string; rating: string; spec: string }) => [x.materialCode, x.size, x.rating, x.spec].filter(Boolean).join(' · ')

/** Joins the rows of a design revision to the items of the bank: what is certain is already joined, the rest is decided here once per kind of goods. */
export function DesignMatchPage({ projectId, hasContract, onChanged, onCompare }: { projectId: string; hasContract: boolean; /** a file was loaded or a revision changed */ onChanged: () => void; onCompare: () => void }) {
  const m = useMaterialModel(projectId)
  const cs = useMaterialControlStore()
  // matching reads the items as the contract wrote them, without the places that came from the design
  const all = useMaterialStore((s) => s.materials)
  const bank = useMemo(() => all.filter((x) => x.masterProjectId === projectId), [all, projectId])
  const [picked, setPicked] = useState<string | null>(null)
  const head = useDesign(projectId, null)
  // a draft waits for work: it comes first, otherwise the current revision
  const revId = picked && head.revisions.some((r) => r.id === picked) ? picked : (head.revisions.find((r) => r.status === 'draft') ?? head.revisions.find((r) => r.status === 'current'))?.id ?? null
  const d = useDesign(projectId, revId ?? '-')
  const rev = head.revisions.find((r) => r.id === revId)
  const [view, setView] = useState<View>('open')
  const [open, setOpen] = useState<Group | null>(null)
  const [busy, setBusy] = useState(false)
  const [imp, setImp] = useState<'contract' | 'employer' | 'detail' | null>(null)
  const [diff, setDiff] = useState<RevisionDiff[] | null>(null)
  const byId = useMemo(() => new Map(m.materials.map((x) => [x.id, x])), [m.materials])
  const prev = rev ? head.revisions.find((r) => r.part === rev.part && r.id !== rev.id && (rev.status === 'draft' ? r.status === 'current' : r.status === 'superseded' && r.createdAt < rev.createdAt)) : undefined
  // the whole design and one of its parts at the same time would count the same goods twice
  const overlap = rev ? head.revisions.filter((r) => r.status === 'current' && r.part !== rev.part && (r.part === '' || rev.part === '')) : []
  useEffect(() => { setDiff(null) }, [revId])
  useEffect(() => { let on = true; if (view === 'diff' && prev && diff == null) void fetchLines([prev.id]).then((old) => { if (on) setDiff(compareRevisions(old, d.lines)) }, () => { if (on) setDiff([]) }); return () => { on = false } }, [view, prev, diff, d.lines])

  const groups = useMemo(() => {
    const waiting = d.lines.filter((l) => l.state === 'open'), match = matchDesign(waiting, bank)
    const out = new Map<string, Group>()
    for (const l of d.lines) {
      const c = match.get(l.id)?.candidates ?? []
      // the same goods on several contract lines: each station is its own question
      const several = c.filter((x) => x.score === 1).length > 1
      const key = `${l.state}|${l.sig}|${l.state === 'linked' ? l.links.map((k) => k.materialId).sort().join(',') : several ? l.facility : ''}`
      const g = out.get(key) ?? { key, state: l.state, lines: [], qty: 0, candidates: c }
      g.lines.push(l); g.qty += l.qty; out.set(key, g)
    }
    return [...out.values()].sort((a, b) => (b.candidates[0]?.score ?? 0) - (a.candidates[0]?.score ?? 0))
  }, [d.lines, bank])
  const count = (s: Group['state']) => d.lines.filter((l) => l.state === s).length
  const orphans = groups.filter((g) => g.state === 'open' && g.candidates.length === 0)
  const canEmployer = cs.can(projectId, 'decide_discrepancy') || cs.can(projectId, 'sync')
  const canEdit = cs.can(projectId, 'edit_items') && !!rev && rev.status !== 'superseded'
  const refresh = async () => { await Promise.all([head.reload(), d.reload()]); onChanged() }
  const run = async (f: () => Promise<boolean>) => { setBusy(true); try { const ok = await f(); if (ok) await refresh(); return ok } finally { setBusy(false) } }
  const outside = (gs: Group[]) => run(() => cs.designDecide(revId!, gs.flatMap((g) => g.lines.map((l) => ({ line_id: l.id, state: 'outside' as const })))))

  const cols: Col<Group>[] = [
    { key: 'n', label: 'کالا در طراحی', render: (g) => <><span className="strong">{titleOf(g.lines[0])}</span><span className="sub fn-code">{subOf(g.lines[0])}</span></>, sort: (g) => titleOf(g.lines[0]) },
    { key: 'q', label: 'جمع مقدار', num: true, render: (g) => <>{fa(g.qty, 2)}<span className="sub">{g.lines[0].unit || 'بدون واحد'}</span></>, sort: (g) => g.qty },
    { key: 'l', label: 'محل مصرف', render: (g) => { const p = [...new Set(g.lines.map(placeText).filter(Boolean))]; return <>{fa(g.lines.length)} ردیف<span className="sub">{p.slice(0, 2).join(' ، ')}{p.length > 2 ? ` و ${fa(p.length - 2)} محل دیگر` : ''}</span></> }, sort: (g) => g.lines.length },
    view === 'open'
      ? { key: 'c', label: 'نزدیک‌ترین قلم بانک', render: (g) => { const c = g.candidates[0]; return c ? <><span className="strong">{titleOf(byId.get(c.materialId)!)}</span><span className="sub">{c.notes.slice(0, 2).join(' · ')}</span></> : <Chip tone="warn">قلم مشابهی نیست</Chip> } }
      : { key: 'c', label: 'قلم بانک', render: (g) => { const ids = [...new Set(g.lines.flatMap((l) => l.links.map((k) => k.materialId)))]; return ids.length ? ids.map((id) => <span key={id} style={{ display: 'block' }}>{byId.get(id) ? titleOf(byId.get(id)!) : '—'} <span className="fn-code sub">{byId.get(id)?.itemUid}</span></span>) : 'پس از نهایی شدن ساخته می‌شود' } },
    ...(view === 'linked' ? [{ key: 'h', label: 'چگونه وصل شد', render: (g: Group) => <Chip tone={g.lines[0].how === 'manual' ? 'neutral' : 'good'}>{g.lines[0].how === 'manual' ? 'انتخاب کاربر' : g.lines[0].how === 'memory' ? 'تصمیم ویرایش قبلی' : 'خودکار'}</Chip> } as Col<Group>] : []),
  ]
  if (head.error) return <div className="im-card im-empty" role="alert">{head.error}</div>
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="mt-filters no-print">
        {head.revisions.length > 0 && <label>ویرایش طراحی <select value={revId ?? ''} onChange={(e) => setPicked(e.target.value)}>{head.revisions.map((r) => <option key={r.id} value={r.id}>{partLabel(r.part)} · Rev {r.rev} · {REV_STATUS_FA[r.status]}</option>)}</select></label>}
        {cs.can(projectId, 'edit_items') && <>
          <button className={`im-btn im-btn-sm${hasContract ? '' : ' im-btn-primary'}`} onClick={() => setImp('contract')}><FileUp size={14} /> ۱. بارگذاری MTO پیمان</button>
          {canEmployer && <button className="im-btn im-btn-sm" title="اگر پیمان کالایی را بر عهدهٔ کارفرما گذاشته است" onClick={() => setImp('employer')}><FileUp size={14} /> ۲. بارگذاری کالای کارفرما</button>}
          <button className={`im-btn im-btn-sm${hasContract && !head.revisions.length ? ' im-btn-primary' : ''}`} disabled={!hasContract} title={hasContract ? undefined : 'اول MTO پیمان را بارگذاری کنید'} onClick={() => setImp('detail')}><FileUp size={14} /> ۳. بارگذاری MTO طراحی تفصیلی</button>
        </>}
        <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
          {canEdit && rev.status === 'draft' && <button className="im-btn im-btn-danger im-btn-sm" disabled={busy} onClick={() => { if (window.confirm(`پیش‌نویس ${partLabel(rev.part)} Rev ${rev.rev} و تصمیم‌های آن حذف شود؟`)) void run(() => cs.designDiscard(rev.id)) }}><Trash2 size={13} /> حذف پیش‌نویس</button>}
          {canEdit && rev.status === 'draft' && <button className="im-btn im-btn-primary im-btn-sm" disabled={busy || d.loading || count('open') > 0} title={count('open') ? 'اول همهٔ ردیف‌ها را تعیین تکلیف کنید' : undefined} onClick={() => { if (window.confirm(`مقدارهای این ویرایش در بانک متریال بنشیند؟${prev ? ` ویرایش ${prev.rev} جایگزین می‌شود.` : ''}${overlap.length ? `\n\nتوجه: ویرایش جاری «${overlap.map((r) => partLabel(r.part)).join('، ')}» هم سر جایش می‌ماند و مقدارها با هم جمع می‌شوند؛ اگر کالای یکسان در هر دو هست، دو بار شمرده می‌شود.` : ''}`)) void run(() => cs.designActivate(rev.id)).then((ok) => { if (ok) onCompare() }) }}><Check size={14} /> نهایی کردن ویرایش</button>}
        </span>
      </div>
      {!rev ? (head.loading ? <div className="im-skeleton" style={{ height: 160 }} /> : <div className="im-card im-empty">{hasContract ? 'MTO پیمان وارد شده است. گام بعد: MTO طراحی تفصیلی را بارگذاری کنید تا تطبیق آغاز شود.' : 'از اینجا شروع کنید: اول MTO پیمان و بعد MTO طراحی تفصیلی را بارگذاری کنید.'}</div>) : <>
        <div className="fn-kpis">
          <KpiCard i={0} label="ردیف‌های طراحی" value={fa(d.lines.length)} sub={rev.coversAll ? 'طراحی کامل پروژه' : partLabel(rev.part)} />
          <KpiCard i={1} label="وصل‌شده به بانک" value={fa(count('linked'))} tone="good" onClick={() => setView('linked')} />
          <KpiCard i={2} label="نیازمند تصمیم" value={fa(count('open'))} tone={count('open') ? 'warn' : 'good'} sub={`${fa(groups.filter((g) => g.state === 'open').length)} نوع کالا`} onClick={() => setView('open')} />
          <KpiCard i={3} label="خارج از پیمان" value={fa(count('outside'))} tone={count('outside') ? 'warn' : 'neutral'} onClick={() => setView('outside')} />
        </div>
        <div className="mt-pills no-print">{([['open', 'نیازمند تصمیم'], ['linked', 'وصل‌شده'], ['outside', 'خارج از پیمان'], ...(prev ? [['diff', `تغییر نسبت به Rev ${prev.rev}`]] : [])] as [View, string][]).map(([k, l]) => <button key={k} className={`mt-pill${view === k ? ' on' : ''}`} onClick={() => setView(k)}>{l}</button>)}
          {view === 'open' && canEdit && orphans.length > 0 && <button className="im-btn im-btn-sm" style={{ marginInlineStart: 'auto' }} disabled={busy} onClick={() => { if (window.confirm(`${fa(orphans.length)} نوع کالا که در بانک مشابهی ندارند «خارج از پیمان» ثبت شوند؟`)) void outside(orphans) }}>{fa(orphans.length)} کالای بی‌مشابه خارج از پیمان است</button>}</div>
        {d.loading ? <div className="im-skeleton" style={{ height: 200 }} /> : view === 'diff' && prev
          ? <Section title={`تفاوت Rev ${rev.rev} با Rev ${prev.rev}`} flush><DataTable rows={diff ?? []} rowKey={(x) => x.sig} empty={diff ? 'مقدار هیچ کالایی تغییر نکرده است.' : 'در حال مقایسه…'} cols={[
            { key: 'n', label: 'کالا', render: (x) => x.title, sort: (x) => x.title }, { key: 'a', label: `Rev ${prev.rev}`, num: true, render: (x) => fa(x.from, 2) }, { key: 'b', label: `Rev ${rev.rev}`, num: true, render: (x) => fa(x.to, 2) },
            { key: 'd', label: 'تغییر', num: true, render: (x) => `${x.to > x.from ? '+' : ''}${fa(x.to - x.from, 2)} ${x.unit}`, sort: (x) => x.to - x.from }, { key: 's', label: '', render: (x) => (x.from === 0 ? <Chip tone="warn">تازه</Chip> : x.to === 0 ? <Chip tone="bad">حذف‌شده</Chip> : null) }]} /></Section>
          : <DataTable cols={cols} rows={groups.filter((g) => g.state === view)} rowKey={(g) => g.key} onRow={canEdit ? setOpen : undefined} empty={view === 'open' ? 'همهٔ ردیف‌ها تعیین تکلیف شده‌اند.' : 'ردیفی نیست.'} />}
        <p className="im-helper" style={{ margin: 0 }}>فقط کالایی خودکار وصل می‌شود که همهٔ مشخصاتش یکی باشد یا کد یکسان داشته باشد و مشخصاتش با هم تناقض نداشته باشد. سایز، کلاس یا ضخامت متفاوت هیچ‌وقت خودکار وصل نمی‌شود.</p>
      </>}
      {imp && <MtoImport projectId={projectId} mode={imp} onClose={() => { setImp(null); setPicked(null); void refresh() }} onMatch={() => { setImp(null); setPicked(null); void refresh() }} />}
      {open && revId && <Decide group={open} materials={bank} byId={byId} busy={busy} onClose={() => setOpen(null)} onOutside={() => void outside([open]).then((ok) => { if (ok) setOpen(null) })}
        onLink={(targets) => { const links = splitAcross(open.lines, targets); void run(() => cs.designDecide(revId, open.lines.map((l) => ({ line_id: l.id, state: 'linked' as const, links: links.get(l.id)!.map((k) => ({ material_id: k.materialId, qty: k.qty, factor: k.factor })) })))).then((ok) => { if (ok) setOpen(null) }) }} />}
    </div>
  )
}

function Decide({ group, materials, byId, busy, onClose, onLink, onOutside }: { group: Group; materials: Material[]; byId: Map<string, Material>; busy: boolean; onClose: () => void; onOutside: () => void; onLink: (t: { id: string; contractQty: number; factor: number }[]) => void }) {
  const line = group.lines[0]
  const linked = [...new Set(group.lines.flatMap((l) => l.links.map((k) => k.materialId)))]
  const oldFactor = new Map(group.lines.flatMap((l) => l.links.map((k) => [k.materialId, k.factor] as const)))
  const [sel, setSel] = useState<string[]>(linked)
  const [q, setQ] = useState('')
  const [factors, setFactors] = useState<Record<string, string>>({})
  // the nearest items, also when the row is already joined and someone wants to correct it
  const cand = useMemo(() => (group.candidates.length ? group.candidates : matchDesign([line], materials).get(line.id)!.candidates), [group, line, materials])
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const found = t.length ? materials.filter((x) => { const s = [x.itemUid, x.lineNo, x.materialCode, x.description, x.size, x.rating, x.spec].join(' ').toLowerCase(); return t.every((w) => s.includes(w)) }).slice(0, 30).map((x) => x.id) : cand.map((c) => c.materialId)
    return [...new Set([...sel, ...found])].filter((id) => byId.has(id))
  }, [q, materials, cand, sel, byId])
  const factorOf = (id: string): number | null => { const x = byId.get(id)!; if (factors[id] !== undefined) { const v = parseNum(factors[id]); return v > 0 ? v : null } return unitFactor(line.unit, x.unit) ?? oldFactor.get(id) ?? null }
  const ready = sel.length > 0 && sel.every((id) => factorOf(id) != null)
  return (
    <ModalPortal>
      <div className="im-overlay">
        <div className="im-modal fn-form" style={{ maxWidth: 860 }} role="dialog" aria-modal="true" aria-label="تعیین تکلیف کالای طراحی">
          <div className="im-modal-head"><div><div className="im-modal-title">{titleOf(line)}</div><p className="im-helper" style={{ margin: 0 }}><span className="fn-code">{subOf(line)}</span></p></div><button className="im-modal-close" onClick={onClose} aria-label="بستن">✕</button></div>
          <p style={{ margin: '0 0 6px', fontSize: 13 }}>جمع طراحی: <b>{fa(group.qty, 2)} {line.unit || '(بدون واحد)'}</b> در {fa(group.lines.length)} ردیف</p>
          <details style={{ marginBottom: 10 }}><summary style={{ cursor: 'pointer', fontSize: 12.5 }}>محل‌های مصرف</summary><div style={{ maxHeight: 160, overflowY: 'auto' }}><DataTable rows={group.lines} rowKey={(l) => l.id} cols={[{ key: 'r', label: 'ردیف فایل', render: (l) => fa(l.rowNo) }, { key: 'p', label: 'محل', render: (l) => placeText(l) || '—' }, { key: 'q', label: 'مقدار', num: true, render: (l) => fa(l.qty, 2) }]} /></div></details>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجو در همهٔ قلم‌های بانک…" aria-label="جست‌وجوی قلم" style={{ width: '100%', marginBottom: 8 }} />
          <div className="mt-pick-list">
            {shown.length === 0 && <div className="im-card im-empty">قلم مشابهی پیدا نشد. جست‌وجو کنید یا «خارج از پیمان» را بزنید.</div>}
            {shown.map((id) => { const x = byId.get(id)!, on = sel.includes(id), c = cand.find((k) => k.materialId === id), fixed = unitFactor(line.unit, x.unit); return (
              <div key={id} className={`mt-pick${on ? ' on' : ''}`}>
                <label className="mt-pick-main"><input type="checkbox" checked={on} onChange={() => setSel((s) => (on ? s.filter((k) => k !== id) : [...s, id]))} style={{ width: 'auto' }} /><span style={{ flex: 1 }}><b>{titleOf(x)}</b><small><span className="fn-code">{x.itemUid}</span>{x.lineNo ? ` · ردیف ${x.lineNo}` : ''} · {subOf(x)}{x.facility ? ` · ${x.facility}` : ''}</small>{c && <small>{c.notes.join(' · ')}</small>}</span>
                  <span className="mt-pick-left">{x.contractQty ? <>پیمان: {fa(x.contractQty, 2)} {x.unit}</> : <Chip tone="warn">خارج از پیمان</Chip>}</span></label>
                {on && fixed == null && <div className="mt-pick-edit"><label>هر ۱ {line.unit || 'واحد طراحی'} چند {x.unit || 'واحد پیمان'} است؟<input inputMode="decimal" dir="ltr" value={factors[id] ?? (oldFactor.get(id) ? String(oldFactor.get(id)) : '')} onChange={(e) => setFactors((f) => ({ ...f, [id]: e.target.value }))} /></label>{factorOf(id) != null && sel.length === 1 && <span className="im-helper" style={{ margin: 0 }}>= {fa(group.qty * factorOf(id)!, 2)} {x.unit}</span>}</div>}
              </div>) })}
          </div>
          {sel.length > 1 && <p className="im-helper" style={{ margin: '8px 0 0' }}>مقدار به ترتیب انتخاب شما پخش می‌شود: هر قلم تا سقف مقدار پیمانش پر می‌شود و باقی‌مانده به آخرین قلم می‌رسد.</p>}
          <div className="fn-form-foot"><button className="im-btn" disabled={busy} onClick={onOutside}>خارج از پیمان است</button><button className="im-btn im-btn-ghost" style={{ marginInlineStart: 'auto' }} onClick={onClose}>بستن</button><button className="im-btn im-btn-primary" disabled={!ready || busy} onClick={() => onLink(sel.map((id) => ({ id, contractQty: byId.get(id)!.contractQty ?? 0, factor: factorOf(id)! })))}>{busy ? 'در حال ثبت…' : sel.length > 1 ? `پخش بین ${fa(sel.length)} قلم` : 'وصل کن'}</button></div>
        </div>
      </div>
    </ModalPortal>
  )
}
