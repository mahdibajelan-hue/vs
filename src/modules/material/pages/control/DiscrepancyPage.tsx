import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { useMaterialModel } from '../../lib/control/useMaterialModel'
import { writeXlsx } from '../../lib/control/xlsx'
import { Chip, DataTable, KpiCard, Section, fmtD, type Col } from '../../../finance/components/fn'
import { FormModal } from '../../../finance/components/FormModal'
import { LinkedRecords, RaiseButton, fa } from '../../components/control/common'
import { ItemDrawer } from '../../components/control/ItemDrawer'
import { ChangesPanel } from '../../components/control/ChangesPanel'
import { DECISION_LABEL_FA, contractMove, decisionOptions, decisionState, movesContract, needsReason } from '../../lib/control/decisions'
import { INQUIRY_STAGE_FA, type InquiryRow } from '../../lib/control/inquiry'
import { DISCREPANCY_KIND_LABEL_FA, DISCREPANCY_STATUS_LABEL_FA, type DiscrepancyKind, type Material, type MtlDiscrepancy } from '../../types'

const KIND_ORDER: DiscrepancyKind[] = ['not_in_contract', 'qty_diff', 'employer_open', 'no_order', 'under_ordered', 'delay_risk', 'unallocated', 'spec_mismatch', 'unit_mismatch', 'code_mismatch', 'location_mismatch', 'manual']

/** Where the contract MTO, the goods of the employer, the detail design and the real supply disagree. The list is found from the data; deciding what to do about each item is for people. */
export function DiscrepancyPage({ projectId, inquiry }: { projectId: string; inquiry: InquiryRow[] }) {
  const m = useMaterialModel(projectId)
  const cs = useMaterialControlStore()
  const [kind, setKind] = useState<DiscrepancyKind | 'deduct' | 'extra' | ''>('')
  const [showClosed, setShowClosed] = useState(false)
  const [decide, setDecide] = useState<MtlDiscrepancy | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const synced = useRef('')
  const byId = useMemo(() => new Map(m.materials.map((x) => [x.id, x])), [m.materials])
  const canSync = cs.can(projectId, 'sync') || cs.can(projectId, 'edit_items')
  const canDecide = cs.can(projectId, 'decide_discrepancy')

  // bring the stored list in line with what the data shows (new findings appear, vanished ones are marked cleared)
  const mark = (d: { fingerprint: string; diffQty: number | null; probableCause: string }) => `${d.fingerprint}=${d.diffQty == null ? '' : Math.round(d.diffQty * 1000)}~${d.probableCause}`
  const sig = useMemo(() => m.detected.map(mark).sort().join('|') + '#' + m.discrepancies.filter((d) => d.source === 'auto' && d.status !== 'cleared').map(mark).sort().join('|'), [m.detected, m.discrepancies])
  const payload = useMemo(() => m.detected.map((d) => ({ fingerprint: d.fingerprint, kind: d.kind, material_id: d.materialId, diff_qty: d.diffQty, probable_cause: d.probableCause, usage_location: d.usageLocation, impact: d.impact, due_date: d.dueDate })), [m.detected])
  const sync = async () => { setBusy(true); await cs.syncDiscrepancies(projectId, payload); setBusy(false) }
  useEffect(() => {
    if (!canSync || !cs.loaded || synced.current === sig) return
    // also when a known difference changed: a decided one opens again if it grew (the database decides that)
    const stored = new Set(m.discrepancies.filter((d) => d.status !== 'cleared').map(mark))
    const fresh = m.detected.some((d) => !stored.has(mark(d)))
    const stale = m.discrepancies.some((d) => d.source === 'auto' && (d.status === 'open' || d.status === 'in_review') && !m.detected.some((x) => x.fingerprint === d.fingerprint))
    synced.current = sig
    if (fresh || stale) void sync()
  }, [sig, canSync, cs.loaded]) // eslint-disable-line react-hooks/exhaustive-deps

  // the rows about goods to be bought beyond the contract say whether the employer's stores were asked first
  const askedOf = (d: MtlDiscrepancy) => (d.kind === 'not_in_contract' || (d.kind === 'qty_diff' && (d.diffQty ?? 0) > 0) ? inquiry.find((r) => r.material.id === d.materialId) : undefined)
  const live = m.discrepancies.filter((d) => showClosed || d.status !== 'cleared')
  const counts = useMemo(() => { const c = new Map<DiscrepancyKind, number>(); for (const d of m.discrepancies) if (d.status === 'open' || d.status === 'in_review') c.set(d.kind, (c.get(d.kind) ?? 0) + 1); return c }, [m.discrepancies])
  const changeById = useMemo(() => new Map(cs.changes.map((c) => [c.id, c])), [cs.changes])
  const stateOf = (d: MtlDiscrepancy) => decisionState(d, d.changeId ? changeById.get(d.changeId) : undefined, DISCREPANCY_STATUS_LABEL_FA[d.status])
  // what goes to the contractor: decided as a deduction or as extra work
  const settled = (d: MtlDiscrepancy, v: 'deduct' | 'extra') => d.decision === v && d.status === 'accepted'
  const rows = live.filter((d) => !kind || (kind === 'deduct' || kind === 'extra' ? settled(d, kind) : d.kind === kind)).sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
  const openN = m.discrepancies.filter((d) => d.status === 'open' || d.status === 'in_review').length
  const overdue = m.discrepancies.filter((d) => (d.status === 'open' || d.status === 'in_review') && d.dueDate && d.dueDate < m.today).length
  const unassigned = m.discrepancies.filter((d) => (d.status === 'open' || d.status === 'in_review') && !d.responsible).length

  const cols: Col<MtlDiscrepancy>[] = [
    { key: 'k', label: 'نوع', render: (d) => <b>{DISCREPANCY_KIND_LABEL_FA[d.kind]}</b>, sort: (d) => KIND_ORDER.indexOf(d.kind) },
    { key: 'm', label: 'قلم و محل مصرف', render: (d) => { const x = d.materialId ? byId.get(d.materialId) : undefined; return <><span className="strong">{x?.description ?? '—'}</span><span className="sub">{x?.materialCode} · {d.usageLocation || '—'}</span></> } },
    { key: 'q', label: 'مقدار اختلاف', num: true, render: (d) => (d.diffQty == null ? '—' : `${d.diffQty > 0 ? '' : ''}${fa(d.diffQty, 2)} ${(d.materialId && byId.get(d.materialId)?.unit) || ''}`) },
    { key: 'c', label: 'علت احتمالی', render: (d) => <><span style={{ fontSize: 12 }}>{d.probableCause || '—'}</span>{(d.status === 'open' || d.status === 'in_review') && (() => { const r = askedOf(d); return r && (r.stage === 'ask' || r.stage === 'wait' || r.stage === 'rest') ? <span className="sub">{r.stage === 'rest' ? 'از انبار کارفرما استعلام شد؛ تأمین نشد' : `انبار کارفرما: ${INQUIRY_STAGE_FA[r.stage].label}`}</span> : null })()}</> },
    { key: 'i', label: 'اثر بر اجرا', render: (d) => <span style={{ fontSize: 12 }}>{d.impact || '—'}</span> },
    { key: 'r', label: 'مسئول و مهلت', render: (d) => <>{d.responsible ? cs.people.get(d.responsible) ?? 'کاربر' : <span style={{ opacity: .5 }}>تعیین‌نشده</span>}<span className="sub" style={{ color: d.dueDate && d.dueDate < m.today && (d.status === 'open' || d.status === 'in_review') ? 'var(--im-coral)' : undefined }}>{fmtD(d.dueDate)}</span></> },
    { key: 's', label: 'وضعیت / تصمیم', render: (d) => { const x = stateOf(d); return <><Chip tone={x.tone}>{x.label}</Chip>{x.note && <span className="sub">{x.note}</span>}{d.resolution && <span className="sub">{d.status === 'open' ? 'تصمیم قبلی: ' : ''}{d.resolution}</span>}</> } },
    { key: 'a', label: 'اقدام', render: (d) => {
      if (d.status === 'cleared') return null
      const live = d.status === 'open' || d.status === 'in_review' || d.status === 'escalated'
      if (!live && d.changeId && changeById.get(d.changeId)?.status === 'approved') return null
      if (live ? !(canDecide || cs.can(projectId, 'edit_items')) : !canDecide) return live ? <span className="sub">در انتظار تصمیم کارفرما یا مشاور</span> : null
      return <button className="im-btn im-btn-sm no-print" style={{ border: '1px solid var(--im-line-2)' }} onClick={(e) => { e.stopPropagation(); setDecide(d) }}>{live ? 'تعیین تکلیف' : 'تغییر تصمیم'}</button>
    } },
  ]
  const toXlsx = () => writeXlsx(rows.map((d) => { const x = d.materialId ? byId.get(d.materialId) : undefined; const c = d.changeId ? changeById.get(d.changeId) : undefined; return { 'نوع': DISCREPANCY_KIND_LABEL_FA[d.kind], 'کد': x?.materialCode ?? '', 'قلم': x?.description ?? '', 'محل مصرف': d.usageLocation, 'واحد': x?.unit ?? '', 'مقدار اختلاف': d.diffQty ?? '', 'علت احتمالی': d.probableCause, 'اثر': d.impact, 'مسئول': d.responsible ? cs.people.get(d.responsible) ?? '' : '', 'مهلت': d.dueDate ?? '', 'تصمیم / وضعیت': stateOf(d).label, 'وضعیت تغییر پیمان': stateOf(d).note, 'مقدار پیمان پیش از تصمیم': c ? Number(c.oldValue) : '', 'مقدار جدید پیمان': c ? Number(c.newValue) : '', 'مقدار کسر یا اضافه': c ? Number(c.newValue) - Number(c.oldValue) : '', 'شمارهٔ نامه': c?.docRef ?? '', 'توضیح تصمیم': d.resolution } }), 'مغایرت-متریال.xlsx', 'مغایرت‌ها')

  const raised = (s: { sources: { id: string }[] }) => m.linksByMaterial.get(s.sources[0]?.id ?? '')?.length
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="fn-kpis">
        <KpiCard i={0} label="مغایرت‌های باز" value={fa(openN)} tone={openN ? 'warn' : 'good'} />
        <KpiCard i={1} label="مهلت‌گذشته" value={fa(overdue)} tone={overdue ? 'bad' : 'good'} />
        <KpiCard i={2} label="بدون مسئول" value={fa(unassigned)} tone={unassigned ? 'warn' : 'good'} />
        <KpiCard i={3} label="خارج از MTO پیمان" value={fa(counts.get('not_in_contract') ?? 0)} hint="اقلامی که در MTO پیمان نیستند؛ کارفرما یا مشاور باید آن‌ها را تأیید (پذیرش به‌عنوان تأمین خارج از پیمان) یا رد کند" tone={counts.get('not_in_contract') ? 'warn' : 'good'} />
      </div>
      <div className="mt-filters no-print">
        <div className="mt-pills"><button className={`mt-pill${kind === '' ? ' on' : ''}`} onClick={() => setKind('')}>همه<em>{fa(openN)}</em></button>{KIND_ORDER.filter((k) => counts.get(k)).map((k) => <button key={k} className={`mt-pill${kind === k ? ' on' : ''}`} onClick={() => setKind(k)}>{DISCREPANCY_KIND_LABEL_FA[k]}<em>{fa(counts.get(k) ?? 0)}</em></button>)}
          {(['deduct', 'extra'] as const).map((v) => { const n = m.discrepancies.filter((d) => settled(d, v)).length; return n > 0 && <button key={v} className={`mt-pill${kind === v ? ' on' : ''}`} title="تصمیم‌های ثبت‌شده؛ نامهٔ ابلاغ در «اضافه کار، کسر کار و خرید جدید» است" onClick={() => setKind(v)}>{DECISION_LABEL_FA[v]}<em>{fa(n)}</em></button> })}</div>
        <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 12 }}><input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} style={{ width: 'auto' }} /> نمایش خودکار برطرف‌شده‌ها</label>
          {canSync && <button className="im-btn im-btn-sm" disabled={busy} onClick={() => void sync()}><RefreshCw size={13} /> همگام‌سازی</button>}
          <button className="im-btn im-btn-sm" onClick={() => void toXlsx()}><Download size={13} /> اکسل</button>
        </span>
      </div>
      {(counts.get('not_in_contract') ?? 0) > 0 && (kind === '' || kind === 'not_in_contract') && (
        <div className="im-card" style={{ padding: '12px 16px', display: 'grid', gap: 4, borderInlineStart: '3px solid var(--im-amber)' }}>
          <b style={{ fontSize: 13 }}>«خارج از MTO پیمان» یعنی چه؟</b>
          <p className="im-helper" style={{ margin: 0 }}>این اقلام در طراحی تفصیلی یا سفارش آمده‌اند ولی در فهرست مقادیر (MTO) پیمان نیستند؛ پس تأمین و پرداخت آن‌ها پشتوانهٔ قراردادی ندارد. با «تعیین تکلیف» روشن کنید پیمانکار قیمت بگیرد و پس از تأیید کارفرما بخرد (<b>خرید جدید با کشف قیمت</b>)، کارفرما تأمین کند یا <b>تأمین نشود</b>. فقط <b>کارفرما یا مشاور</b> تصمیم می‌گیرد؛ دیگران می‌توانند مسئول و مهلت تعیین کنند.</p>
        </div>
      )}
      <ChangesPanel projectId={projectId} materials={byId} />
      <DataTable cols={cols} rows={rows} rowKey={(d) => d.id} onRow={(d) => d.materialId && setOpen(d.materialId)} empty={m.materials.length ? 'مغایرتی شناسایی نشده است.' : 'ابتدا اقلام MTO را وارد کنید.'} />

      <Section title="پیشنهاد ثبت ریسک و مسئله" hint="اقلام با علت یکسان در یک پیشنهاد جمع شده‌اند تا برای هر قلم رکورد جدا ساخته نشود. ریسک: ممکن است رخ دهد؛ مسئله: رخ داده است." flush>
        {m.suggestions.length === 0 ? <p className="im-helper" style={{ margin: 12 }}>پیشنهادی نیست.</p> : (
          <div style={{ display: 'grid', gap: 8, padding: 12 }}>
            {m.suggestions.map((s) => (
              <div key={s.key} className="mt-link-row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <Chip tone={s.target === 'issue' ? 'bad' : 'warn'}>{s.target === 'issue' ? 'مسئله' : 'ریسک'}</Chip>
                <div style={{ flex: 1, minWidth: 220 }}><b>{s.title}</b><div><small>{fa(s.sources.length)} قلم{raised(s) ? ' · قبلاً ثبت شده' : ''}</small></div></div>
                {raised(s) ? <LinkedRecords projectId={projectId} sourceType="material" sourceIds={[s.sources[0].id]} /> : <RaiseButton projectId={projectId} sources={s.sources.map((x) => ({ type: 'material' as const, id: x.id }))} defaults={s} />}
              </div>
            ))}
          </div>
        )}
      </Section>

      {decide && <DecideForm key={decide.id} asked={askedOf(decide)?.stage} employerQty={decide.materialId ? m.positions.get(decide.materialId)?.employerQty ?? 0 : 0} d={decide} material={decide.materialId ? byId.get(decide.materialId) : undefined} canDecide={canDecide} onClose={() => setDecide(null)} />}
      {open && <ItemDrawer model={m} materialId={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** One question — what is to be done about it — with only the answers that fit this discrepancy, and what each of them leads to. */
function DecideForm({ d, material, employerQty, asked, canDecide, onClose }: { d: MtlDiscrepancy; asked?: InquiryRow['stage']; employerQty: number; material?: Material; canDecide: boolean; onClose: () => void }) {
  const cs = useMaterialControlStore()
  const options = decisionOptions(d, material, canDecide)
  const from = material?.contractQty ?? 0, unit = material?.unit ?? ''
  const current = d.status !== 'open' && options.some((o) => o.value === d.decision) ? d.decision : ''
  const people = [...cs.people].map(([id, n]) => ({ value: id, label: n }))
  return (
    <FormModal title={`تعیین تکلیف: ${DISCREPANCY_KIND_LABEL_FA[d.kind]}`} subtitle={[material?.description, d.probableCause].filter(Boolean).join(' · ')} submitLabel="ثبت تصمیم" onClose={onClose}
      fields={[
        { key: 'decision', label: 'چه باید بشود؟', kind: 'select', required: true, span: 2, options },
        { key: 'newQty', label: `مقدار جدید پیمان${unit ? ` (${unit})` : ''}`, kind: 'num', show: (v) => movesContract(String(v.decision)), hint: `مقدار فعلی پیمان: ${fa(from, 2)}${employerQty > 0 ? `؛ ${fa(employerQty, 2)} هم در تعهد کارفرماست` : ''}؛ خالی یعنی صفر` },
        { key: 'doc', label: 'شمارهٔ نامه یا صورت‌جلسه', kind: 'letter', letters: { project: d.masterProjectId }, show: (v) => movesContract(String(v.decision)) },
        { key: 'note', label: 'دلیل تصمیم', kind: 'area', required: true, span: 2, show: (v) => needsReason(String(v.decision ?? '')) },
        { key: 'responsible', label: 'مسئول پیگیری', kind: 'select', options: people },
        { key: 'due', label: 'مهلت اقدام', kind: 'date' },
      ]}
      initial={{ decision: current, newQty: Math.max(0, (material?.detailQty ?? 0) - employerQty), doc: '', note: '', responsible: d.responsible ?? '', due: d.dueDate }}
      preview={(v) => {
        const o = options.find((x) => x.value === v.decision)
        if (!o) return <p className="im-helper" style={{ margin: 0 }}>یکی از تصمیم‌ها را انتخاب کنید تا اثر آن اینجا نوشته شود.</p>
        const move = movesContract(o.value) ? contractMove(o.value, from, Number(v.newQty ?? 0), unit) : null
        return <div style={{ display: 'grid', gap: 4, fontSize: 13 }}><b>{DECISION_LABEL_FA[o.value]}</b><span>{o.help}</span>{move && <span className={move.ok ? 'strong' : 'im-err'} style={{ margin: 0 }}>{move.text}</span>}{(o.value === 'extra' || o.value === 'quote') && (asked === 'ask' || asked === 'wait') && <span className="im-err" style={{ margin: 0 }}>{asked === 'ask' ? 'موجودی انبارهای کارفرما برای این قلم هنوز استعلام نشده است.' : 'نامهٔ استعلام این قلم هنوز منتظر پاسخ انبار کارفرماست.'}</span>}</div>
      }}
      onSubmit={(v) => {
        const decision = String(v.decision), moves = movesContract(decision)
        if (moves && !contractMove(decision, from, Number(v.newQty ?? 0), unit).ok) { document.getElementById('ff-newQty')?.focus(); return false }
        if (movesContract(d.decision) && d.status === 'accepted' && !window.confirm('درخواست تغییر پیمان تصمیم قبلی لغو می‌شود. ادامه می‌دهید؟')) return false
        return cs.settleDiscrepancy(d.id, { decision, note: needsReason(decision) ? String(v.note ?? '') : '', responsible: (v.responsible as string) || null, due: (v.due as string) || null, newQty: moves ? Number(v.newQty ?? 0) : null, doc: moves ? String(v.doc ?? '') : '' })
      }} />
  )
}
