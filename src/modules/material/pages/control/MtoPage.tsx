import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { useMaterialStore } from '../../store/useMaterialStore'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { useMaterialModel } from '../../lib/control/useMaterialModel'
import { Chip, DataTable, KpiCard, type Col } from '../../../finance/components/fn'
import { bn, fa } from '../../components/control/common'
import { ItemDrawer } from '../../components/control/ItemDrawer'
import { MtoStepBar } from '../../components/control/MtoStepBar'
import type { MatTab } from '../../MaterialApp'
import { useDesign } from '../../lib/control/useDesign'
import { missingPlace, perStation } from '../../lib/control/places'
import type { Position } from '../../lib/control/model'
import { buildRegister } from '../../lib/control/register'
import { mtoSteps, undecided } from '../../lib/control/mtoSteps'
import { EmployerPage, EmployerTestsPage } from './EmployerPage'
import { DesignMatchPage } from './DesignMatchPage'
import { DiscrepancyPage } from './DiscrepancyPage'
import { InquiryPage } from './InquiryPage'
import { inquiryRows } from '../../lib/control/inquiry'
import { RegisterPage } from './RegisterPage'
import { DETAIL_STATUS_LABEL_FA, type Material } from '../../types'

type Flt = 'all' | 'diff' | 'employer' | 'outside' | 'absent' | 'nodesign' | 'unlinked'
const FLT: [Flt, string][] = [['all', 'همه'], ['diff', 'اختلاف مقدار'], ['employer', 'دارای تعهد کارفرما'], ['outside', 'خارج از پیمان'], ['absent', 'در طراحی نیست'], ['nodesign', 'بدون طراحی تفصیلی'], ['unlinked', 'محل مصرف ناقص']]
/** in one of the two lists that say who supplies it */
const listed = (p: Position) => p.contractQty + p.employerQty > 0
/** the one-word result of comparing the three lists */
const verdict = (p: Position): { label: string; tone: 'good' | 'warn' | 'bad' | 'neutral' } => {
  if (p.detailQty == null) return { label: 'طراحی ندارد', tone: 'neutral' }
  if (!listed(p)) return p.detailQty > 0 ? { label: 'خارج از پیمان', tone: 'warn' } : { label: 'بدون مقدار', tone: 'neutral' }
  if (p.detailQty === 0) return { label: 'در طراحی نیست', tone: 'bad' }
  return !p.diffQty ? { label: 'برابر', tone: 'good' } : p.diffQty > 0 ? { label: 'افزایش', tone: 'bad' } : { label: 'کاهش', tone: 'warn' }
}

/** MTO control, in the order of the work: load the lists of the contract, the employer and the design, compare them, settle the differences, and announce what was added, deducted or newly bought. */
export function MtoPage({ projectId, sub, onGo }: { projectId: string; sub: string; onGo: (t: MatTab, sub?: string) => void }) {
  const m = useMaterialModel(projectId)
  const cs = useMaterialControlStore()
  const updateMaterial = useMaterialStore((s) => s.updateMaterial)
  const [flt, setFlt] = useState<Flt>('all')
  const [open, setOpen] = useState<string | null>(null)
  const design = useDesign(projectId, null)
  const uses = m.uses
  const missingLinks = useCallback((x: Material) => { const u = uses.get(x.id); return missingPlace(u?.length ? u.map((k) => k.line) : [x]) }, [uses])
  const draft = design.revisions.find((x) => x.status === 'draft')

  const stat = useMemo(() => {
    let withDesign = 0, outside = 0, absent = 0, diff = 0, unlinked = 0, delta = 0, final = 0
    for (const x of m.materials) {
      const p = m.positions.get(x.id)!
      if (p.detailQty != null) withDesign++
      if (!listed(p) && p.detailQty) outside++
      if (listed(p) && p.detailQty === 0) absent++
      if (p.diffQty) { diff++; delta += p.diffQty * x.unitPrice * (x.fxRate || 1) }
      if (x.detailStatus === 'final') final++
      if (missingLinks(x).length) unlinked++
    }
    return { withDesign, outside, absent, diff, unlinked, delta, final }
  }, [m.materials, m.positions, missingLinks])
  const rows = useMemo(() => m.materials.filter((x) => {
    const p = m.positions.get(x.id)!
    return flt === 'all' || (flt === 'diff' && !!p.diffQty) || (flt === 'employer' && p.employerQty > 0) || (flt === 'outside' && !listed(p) && !!p.detailQty) || (flt === 'absent' && listed(p) && p.detailQty === 0) || (flt === 'nodesign' && p.detailQty == null) || (flt === 'unlinked' && missingLinks(x).length > 0)
  }), [m.materials, m.positions, flt, missingLinks])
  const canEdit = cs.can(projectId, 'edit_items')

  const cols: Col<Material>[] = [
    { key: 'n', label: 'قلم', render: (x) => <><span className="strong">{x.description || x.materialCode}</span><span className="sub fn-code">{x.materialCode}</span></>, sort: (x) => x.description },
    { key: 'c', label: 'MTO پیمان', num: true, render: (x) => <>{fa(m.positions.get(x.id)!.contractQty, 2)}<span className="sub">{x.unit}</span></> },
    { key: 'e', label: 'تعهد کارفرما', num: true, render: (x) => { const p = m.positions.get(x.id)!; return p.employerQty > 0 ? <>{fa(p.employerQty, 2)}{p.employerWaiting > 0 && <span className="sub" style={{ color: 'var(--im-coral)' }}>{fa(p.employerWaiting, 2)} ارسال نشده</span>}</> : <span style={{ opacity: .4 }}>—</span> }, sort: (x) => m.positions.get(x.id)!.employerQty },
    { key: 'd', label: 'MTO طراحی', num: true, render: (x) => { const p = m.positions.get(x.id)!; return p.detailQty == null ? <span style={{ opacity: .4 }}>—</span> : fa(p.detailQty, 2) } },
    { key: 'f', label: 'اختلاف', hint: 'طراحی منهای جمع پیمان و تعهد کارفرما', num: true, render: (x) => { const p = m.positions.get(x.id)!; if (p.diffQty == null) return '—'; const base = p.contractQty + p.employerQty, pc = base ? (p.diffQty / base) * 100 : null; return <span style={{ color: p.diffQty > 0 ? 'var(--im-coral)' : p.diffQty < 0 ? 'var(--im-amber)' : undefined }}>{p.diffQty > 0 ? '+' : ''}{fa(p.diffQty, 2)}{pc != null && Math.abs(pc) >= 0.5 ? <span className="sub">{fa(pc)}٪</span> : null}</span> }, sort: (x) => m.positions.get(x.id)!.diffQty ?? 0 },
    { key: 'g', label: 'کسری محل مصرف', hint: 'نیازی که نه در انبار است، نه مصرف شده', num: true, render: (x) => { const p = m.positions.get(x.id)!; return p.siteGap > 0 ? <>{fa(p.siteGap, 2)}{p.uncoveredGap > 0 && <span className="sub" style={{ color: 'var(--im-coral)' }}>{fa(p.uncoveredGap, 2)} بدون پوشش</span>}</> : <span style={{ opacity: .4 }}>—</span> }, sort: (x) => m.positions.get(x.id)!.uncoveredGap },
    { key: 'v', label: 'اثر ارزشی (میلیارد)', num: true, render: (x) => { const p = m.positions.get(x.id)!; return p.diffQty ? bn(p.diffQty * x.unitPrice * (x.fxRate || 1), 2) : '—' } },
    { key: 'r', label: 'نتیجه', render: (x) => { const v = verdict(m.positions.get(x.id)!); return <Chip tone={v.tone}>{v.label}</Chip> }, sort: (x) => verdict(m.positions.get(x.id)!).label },
    { key: 'l', label: 'محل مصرف', render: (x) => { const mis = missingLinks(x), at = perStation(uses.get(x.id) ?? []); return <>{at.slice(0, 3).map((s) => <span key={s.station} style={{ display: 'block' }}>{s.station}: {fa(s.qty, 2)}</span>)}{at.length > 3 && <span className="sub">و {fa(at.length - 3)} ایستگاه دیگر</span>}{!at.length && x.facility && <span style={{ display: 'block' }}>{x.facility}</span>}<Chip tone={mis.length ? 'warn' : 'good'}>{mis.length ? `${mis.join('، ')} ناقص` : 'کامل'}</Chip></> }, sort: (x) => x.facility },
    { key: 's', label: 'وضعیت طراحی', render: (x) => <Chip tone={x.detailStatus === 'final' ? 'good' : x.detailStatus === 'none' ? 'neutral' : 'warn'}>{DETAIL_STATUS_LABEL_FA[x.detailStatus]}</Chip> },
    ...(canEdit ? [{ key: 'a', label: '', render: (x: Material) => x.detailQty != null && x.detailStatus !== 'final' ? <button className="im-btn im-btn-sm" disabled={missingLinks(x).length > 0} title={missingLinks(x).length ? 'اول محل مصرف را کامل کنید' : 'نهایی‌کردن مقدار طراحی'} onClick={(e) => { e.stopPropagation(); void updateMaterial(x.id, { detailStatus: 'final' }) }}><Check size={13} /> نهایی</button> : null } as Col<Material>] : []),
  ]
  const pending = cs.changes.filter((c) => c.masterProjectId === projectId && c.status === 'requested').length
  const register = useMemo(() => buildRegister({ materials: m.materials, changes: cs.changes, discrepancies: m.discrepancies, quotes: cs.quotes, letters: cs.letters, employerItems: m.data.employerItems }), [m.materials, m.discrepancies, m.data.employerItems, cs.changes, cs.quotes, cs.letters])
  const inquiries = useMemo(() => cs.inquiries.filter((i) => i.masterProjectId === projectId), [cs.inquiries, projectId])
  const inquiry = useMemo(() => inquiryRows({ materials: m.materials, detected: m.detected, discrepancies: m.discrepancies, inquiries, lines: cs.inquiryLines, register }), [m.materials, m.detected, m.discrepancies, inquiries, cs.inquiryLines, register])
  const steps = useMemo(() => mtoSteps({ toAsk: inquiry.filter((r) => r.stage === 'ask').length, asked: inquiry.filter((r) => r.stage === 'wait').length, contractItems: m.materials.filter((x) => (x.contractQty ?? 0) > 0).length, employerItems: m.employer.length, employerOpen: m.employer.filter((r) => r.waiting > 0).length, revisions: design.revisions, undecided: undecided(m.detected, m.discrepancies), pendingChanges: pending, register }), [m.materials, m.employer, m.detected, m.discrepancies, design.revisions, pending, inquiry, register])
  const page = (body: ReactNode) => <div style={{ display: 'grid', gap: 12 }}>{(!design.loading || design.revisions.length > 0) && <MtoStepBar steps={steps} onGo={(s) => onGo('mto', s)} />}{body}</div>

  if (sub === 'match') return page(<DesignMatchPage projectId={projectId} hasContract={steps[0].state === 'done'} onChanged={() => void design.reload()} onCompare={() => { void design.reload(); onGo('mto', 'compare') }} />)
  if (sub === 'employer') return page(<EmployerPage projectId={projectId} model={m} onGo={onGo} />)
  if (sub === 'tests') return page(<EmployerTestsPage projectId={projectId} model={m} />)
  if (sub === 'inquiry') return page(<InquiryPage projectId={projectId} model={m} rows={inquiry} inquiries={inquiries} draftDesign={!!draft} onGo={onGo} />)
  if (sub === 'discrepancy') return page(<DiscrepancyPage projectId={projectId} inquiry={inquiry} />)
  if (sub === 'register') return page(<RegisterPage projectId={projectId} model={m} rows={register} />)
  return page(
    <>
      <div className="fn-kpis" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}>
        <KpiCard i={0} label="دارای مقدار طراحی" value={`${fa(stat.withDesign)} از ${fa(m.materials.length)}`} sub={`${fa(stat.final)} نهایی`} />
        <KpiCard i={1} label="خارج از MTO پیمان" value={fa(stat.outside)} tone={stat.outside ? 'warn' : 'good'} sub={stat.absent ? `${fa(stat.absent)} قلم پیمان در طراحی نیست` : undefined} hint="تصمیم دربارهٔ مسئولیت و نحوهٔ تأمین با کارفرما و مشاور است." />
        <KpiCard i={2} label="اختلاف مقدار" value={fa(stat.diff)} tone={stat.diff ? 'warn' : 'good'} sub={stat.diff ? `اثر ارزشی ${bn(stat.delta, 1)} میلیارد` : undefined} />
        <KpiCard i={3} label="محل مصرف ناقص" value={fa(stat.unlinked)} tone={stat.unlinked ? 'warn' : 'good'} hint="قلمی که ایستگاه، خط/ایزو/تگ یا نقشهٔ یکی از محل‌هایش خالی است نهایی نمی‌شود. روی قلم بزنید و محل را کامل کنید." />
        <KpiCard i={4} label="تغییر در انتظار تأیید" value={fa(pending)} tone={pending ? 'warn' : 'good'} onClick={() => onGo('mto', 'discrepancy')} />
      </div>
      {draft && <div className="mt-warn no-print" style={{ alignItems: 'center' }}><div style={{ flex: 1 }}>ویرایش طراحی Rev {draft.rev} هنوز نهایی نشده و مقدارهای آن در این جدول نیست.</div><button className="im-btn im-btn-sm" onClick={() => onGo('mto', 'match')}>ادامهٔ تطبیق</button></div>}
      <div className="mt-filters no-print">
        <div className="mt-pills">{FLT.map(([k, l]) => <button key={k} className={`mt-pill${flt === k ? ' on' : ''}`} onClick={() => setFlt(k)}>{l}</button>)}</div>
      </div>
      <DataTable cols={cols} rows={rows} rowKey={(x) => x.id} onRow={(x) => setOpen(x.id)} empty={m.materials.length ? 'قلمی با این فیلتر نیست.' : 'هنوز فهرستی وارد نشده است؛ از گام ۱ بالای صفحه آغاز کنید.'} />
      <p className="im-helper" style={{ margin: 0 }}>مقدار نیاز پروژه همان مقدار طراحی تفصیلی است؛ پیمانکار باید نیاز منهای «تعهد کارفرما» را بخرد. مبنای ارزش و پیشرفت، مقدار پیمان است. قلم خارج از پیمان فقط علامت می‌خورد؛ هیچ تصمیم قراردادی خودکار گرفته نمی‌شود.</p>
      {open && <ItemDrawer model={m} materialId={open} onClose={() => setOpen(null)} />}
    </>,
  )
}
