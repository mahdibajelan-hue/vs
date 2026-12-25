import { waitReason } from '../../lib/control/employer'
import { useMemo, useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import type { MaterialModel } from '../../lib/control/useMaterialModel'
import { shortageByFront, FRONT_BY_LABEL_FA, LINE_STATUS_LABEL_FA, VERDICT_LABEL_FA, type FrontBy, type FrontReadiness, type ShortageLine } from '../../lib/control/shortage'
import { writeXlsx } from '../../lib/control/xlsx'
import { Chip, DataTable, KpiCard, fmtD, type Col } from '../../../finance/components/fn'
import { ProgressBar, bn, fa, pct, qtyText } from './common'
import { ItemDrawer } from './ItemDrawer'
import { DISCREPANCY_KIND_LABEL_FA } from '../../types'

const VTONE = { ready: 'good', in_transit: 'warn', blocked: 'bad' } as const
const LTONE = { ready: 'good', inspection: 'warn', inbound: 'warn', late: 'bad', partial: 'bad', replace: 'bad', employer: 'bad', not_ordered: 'bad' } as const

/**
 * «Can this work front start?» For each station / executing section / front / place of use: are all its items in the store, on the way in time, or short — and what is the latest standing of every shortage
 * (order placed and when it arrives, nothing ordered, an open discrepancy or linked risk). The project manager reads the verdict, then opens the front for the item list.
 */
export function FrontReadinessReport({ model: m, projectId }: { model: MaterialModel; projectId: string }) {
  const cs = useMaterialControlStore()
  const [by, setBy] = useState<FrontBy>('facility')
  const [sel, setSel] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const poNo = useMemo(() => new Map(m.data.purchaseOrders.map((p) => [p.id, p.poNumber])), [m.data.purchaseOrders])
  const urgent = (id: string) => { const pr = m.priorityById.get(id); return !!pr && (pr.stopRisk || (pr.slackDays != null && pr.slackDays <= 30)) }
  const fronts = useMemo(() => shortageByFront({ materials: m.materials, positions: m.positions, cells: m.cells, arrival: m.arrival, by, urgent }), [m.materials, m.positions, m.cells, m.arrival, m.priorityById, by]) // eslint-disable-line react-hooks/exhaustive-deps
  const progress = new Map(m.byStation.map((r) => [r.key, r]))
  const cur: FrontReadiness | undefined = fronts.find((f) => f.key === sel) ?? fronts[0]
  const standing = (l: ShortageLine): string => {
    const ords = m.data.poLines.filter((x) => x.materialId === l.materialId).map((x) => poNo.get(x.poId)).filter(Boolean)
    const d = m.discrepancies.find((x) => x.materialId === l.materialId && (x.status === 'open' || x.status === 'in_review'))
    const risks = m.openLinkCount.get(l.materialId) ?? 0
    const parts: string[] = []
    if (l.status === 'not_ordered') parts.push('هنوز سفارشی ثبت نشده')
    else if (l.status === 'employer') parts.push([...new Set(m.employer.filter((r) => r.item.materialId === l.materialId && r.waiting > 0).map((r) => waitReason(r, m.today)))].join(' '))
    else if (l.status === 'partial') parts.push(`سفارش ${[...new Set(ords)].join('، ')} کمتر از نیاز است (${qtyText(l.uncovered, l.unit)} بدون پوشش)`)
    else if (l.status === 'replace') parts.push(`همهٔ نیاز سفارش شده بود، ولی ${qtyText(l.uncovered, l.unit)} مردود، ضایع، کسر رسید یا در محل دیگری مصرف شده است`)
    else if (l.status === 'inspection') parts.push('به کارگاه رسیده و منتظر بازرسی ورودی است')
    else if (l.status === 'inbound' || l.status === 'late') parts.push(`${ords.length ? `سفارش ${[...new Set(ords)].join('، ')}` : 'کالای کارفرما در راه'}${l.eta ? `؛ تحویل برنامه‌ای ${fmtD(l.eta)}` : ''}`)
    if (l.status === 'late' && l.needDate) parts.push(`دیرتر از نیاز (${fmtD(l.needDate)})`)
    if (l.contested) parts.push('موجودی آزاد به همهٔ محل‌ها نمی‌رسد؛ سهم این محل را با «تخصیص» قطعی کنید')
    if (d) parts.push(`مغایرت باز: ${DISCREPANCY_KIND_LABEL_FA[d.kind]}`)
    if (risks) parts.push(`${fa(risks)} ریسک/مسئلهٔ باز`)
    return parts.join(' · ') || '—'
  }
  const cols: Col<ShortageLine>[] = [
    { key: 'i', label: 'قلم', render: (l) => <><span className="strong">{l.description || l.code}</span><span className="sub fn-code">{l.itemUid} · ردیف {l.lineNo || '—'} · {l.code}</span></>, sort: (l) => l.description },
    { key: 's', label: 'وضعیت', render: (l) => <Chip tone={LTONE[l.status]}>{LINE_STATUS_LABEL_FA[l.status]}</Chip>, sort: (l) => l.status },
    { key: 'r', label: 'نیاز', num: true, render: (l) => qtyText(l.required, l.unit, 1) },
    { key: 'c', label: 'مصرف‌شده', num: true, render: (l) => fa(l.consumed, 1) },
    { key: 'h', label: 'موجودی سهم این محل', num: true, render: (l) => fa(l.onHand, 1) },
    { key: 'q', label: 'منتظر بازرسی', num: true, render: (l) => (l.checking ? fa(l.checking, 1) : '—') },
    { key: 'o', label: 'در راه', num: true, render: (l) => (l.inbound ? fa(l.inbound, 1) : '—') },
    { key: 'g', label: 'کسری', num: true, render: (l) => (l.gap > 0 ? <b style={{ color: 'var(--im-coral)' }}>{fa(l.gap, 1)}</b> : <span style={{ opacity: .4 }}>—</span>), sort: (l) => l.gap },
    { key: 'n', label: 'تاریخ نیاز', render: (l) => fmtD(l.needDate), sort: (l) => l.needDate ?? '' },
    { key: 'w', label: 'آخرین وضعیت', render: (l) => <span style={{ whiteSpace: 'normal', display: 'block', minWidth: 220 }}>{standing(l)}</span> },
  ]
  const sum = (f: (x: FrontReadiness) => number) => fronts.reduce((a, x) => a + f(x), 0)
  const tot = { fronts: fronts.length, ready: fronts.filter((f) => f.verdict === 'ready').length, blocked: fronts.filter((f) => f.verdict === 'blocked').length, short: new Set(fronts.flatMap((f) => f.lines.filter((l) => l.gap > 0 && LTONE[l.status] === 'bad').map((l) => l.materialId))).size, needV: sum((f) => f.needV), arrivedV: sum((f) => f.arrivedV), urgentV: sum((f) => f.urgentV), laterV: sum((f) => f.laterV) }
  const noPrice = m.materials.filter((x) => (m.positions.get(x.id)?.requiredQty ?? 0) > 0 && !(x.unitPrice > 0)).length, noDate = m.materials.filter((x) => (m.positions.get(x.id)?.siteGap ?? 0) > 0 && !x.needDate).length
  const shareOf = (v: number, f: FrontReadiness) => (f.needV > 0 ? v / f.needV : 0)
  const placeCols: Col<FrontReadiness>[] = [
    { key: 'k', label: FRONT_BY_LABEL_FA[by], render: (f) => <span className="strong">{f.label}</span>, sort: (f) => f.label },
    { key: 'v', label: 'نتیجه', render: (f) => <Chip tone={VTONE[f.verdict]}>{VERDICT_LABEL_FA[f.verdict]}</Chip>, sort: (f) => f.short },
    { key: 'n', label: 'اقلام بدون پوشش', num: true, render: (f) => `${fa(f.short)} از ${fa(f.items)}`, sort: (f) => f.short },
    { key: 'w', label: 'ارزش نیاز (میلیارد)', num: true, render: (f) => bn(f.needV), sort: (f) => f.needV, foot: <b>{bn(tot.needV)}</b> },
    { key: 'o', label: 'سفارش‌شده یا موجود', num: true, render: (f) => pct(shareOf(f.coveredV, f)), sort: (f) => shareOf(f.coveredV, f) },
    { key: 'a', label: 'رسیده به کارگاه', render: (f) => <div style={{ minWidth: 110 }}><ProgressBar actual={shareOf(f.arrivedV, f)} /><small>{pct(shareOf(f.arrivedV, f))}</small></div>, sort: (f) => shareOf(f.arrivedV, f) },
    { key: 'r', label: 'آماده یا مصرف‌شده', num: true, render: (f) => pct(shareOf(f.readyV, f)), sort: (f) => shareOf(f.readyV, f) },
    ...(by === 'facility' ? [{ key: 'p', label: 'پیشرفت وزنی تأییدشده', num: true, render: (f: FrontReadiness) => (progress.has(f.key) ? pct(progress.get(f.key)!.actual) : '—') } as Col<FrontReadiness>] : []),
    { key: 'u', label: 'کسری فوری (میلیارد)', num: true, render: (f) => <b style={{ color: f.urgentV ? 'var(--im-coral)' : undefined }}>{bn(f.urgentV, 2)}</b>, sort: (f) => f.urgentV, foot: <b>{bn(tot.urgentV, 2)}</b> },
    { key: 'l', label: 'کسری آتی (میلیارد)', num: true, render: (f) => bn(f.laterV, 2), sort: (f) => f.laterV, foot: <b>{bn(tot.laterV, 2)}</b> },
    { key: 'x', label: 'بدون پوشش (میلیارد)', num: true, render: (f) => bn(f.uncoveredV, 2), sort: (f) => f.uncoveredV },
  ]
  const exportRows = () => fronts.flatMap((f) => f.lines.map((l) => ({ f, l }))).map(({ f, l }) => ({ 'محل': f.label, 'کد یکتا': l.itemUid, 'ردیف پیمان': l.lineNo, 'کد': l.code, 'شرح': l.description, 'وضعیت': LINE_STATUS_LABEL_FA[l.status], 'نیاز': l.required, 'مصرف‌شده': l.consumed, 'موجودی سهم محل': l.onHand, 'منتظر بازرسی': l.checking, 'در راه': l.inbound, 'کسری': l.gap, 'تاریخ نیاز': l.needDate ?? '', 'آخرین وضعیت': standing(l) }))
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="fn-kpis">
        <KpiCard i={0} label="جبهه / محل بررسی‌شده" value={fa(tot.fronts)} sub={FRONT_BY_LABEL_FA[by]} />
        <KpiCard i={1} label="رسیده به کارگاه" value={pct(tot.needV > 0 ? tot.arrivedV / tot.needV : 0, 1)} sub={`از ارزش کل نیاز · ${fa(tot.ready)} محل آمادهٔ شروع`} tone="good" />
        <KpiCard i={2} label="محل با قلم بدون پوشش" value={fa(tot.blocked)} tone={tot.blocked ? 'bad' : 'good'} />
        <KpiCard i={3} label="اقلام بدون پوشش" sub="نه رسیده، نه در راه" value={fa(tot.short)} tone={tot.short ? 'bad' : 'good'} />
      </div>
      <div className="mt-filters no-print">
        <div className="mt-pills">{(Object.keys(FRONT_BY_LABEL_FA) as FrontBy[]).map((k) => <button key={k} type="button" aria-pressed={by === k} className={`mt-pill${by === k ? ' on' : ''}`} onClick={() => { setBy(k); setSel(null) }}>{FRONT_BY_LABEL_FA[k]}</button>)}</div>
        <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: 6 }}>
          <button className="im-btn im-btn-sm" onClick={() => void writeXlsx(exportRows(), 'کسری-جبهه-کاری.xlsx', 'کسری')}><Download size={13} /> اکسل</button>
          <button className="im-btn im-btn-sm" onClick={() => window.print()}><Printer size={13} /> چاپ</button>
        </span>
      </div>
      {(noPrice > 0 || noDate > 0) && <p className="mt-allow shortage">{[noPrice > 0 && `${fa(noPrice)} قلم قیمت ندارد و در ستون‌های ارزشی و درصدها دیده نمی‌شود`, noDate > 0 && `${fa(noDate)} قلم کسری‌دار تاریخ نیاز ندارد و هیچ‌وقت «فوری» شمرده نمی‌شود`].filter(Boolean).join('؛ ')}. این دو را در بانک متریال کامل کنید.</p>}
      {fronts.length === 0 ? <div className="im-card im-empty" style={{ padding: 24 }}>قلمی با نیاز ثبت‌شده نیست.</div> : (
        <DataTable cols={placeCols} rows={fronts} rowKey={(f) => f.key} onRow={(f) => setSel(f.key)} foot />
      )}
      {cur && (
        <div className="mt-sheet mt-printable">
          <div className="mt-sheet-head"><div><h2 style={{ margin: 0, fontSize: 16 }}>آمادگی شروع کار — {cur.label}</h2><p className="im-helper" style={{ margin: '2px 0 0' }}>{FRONT_BY_LABEL_FA[by]} · {VERDICT_LABEL_FA[cur.verdict]}</p></div><Chip tone={VTONE[cur.verdict]}>{VERDICT_LABEL_FA[cur.verdict]}</Chip></div>
          <DataTable cols={cols} rows={cur.lines} rowKey={(l) => l.materialId} onRow={(l) => setOpen(l.materialId)} empty="قلمی نیست." />
        </div>
      )}
      <p className="im-helper no-print" style={{ margin: 0 }}>نیاز هر محل از ردیف‌های MTO طراحی همان محل می‌آید و کالای مشترک بین چند محل به‌اندازهٔ سهم هرکدام تقسیم می‌شود. مصرف به محلی می‌رسد که در حواله نوشته شده، موجودی رزروشده به محل تخصیص، و موجودی آزاد اول به محلی که با آن کامل می‌شود. کسری = نیاز − مصرف‌شده − موجودی سهم محل. «فوری» یعنی تاریخ نیاز از زمان لازم برای تأمین نزدیک‌تر است یا حداکثر ۳۰ روز فرصت دارد. «بدون پوشش» یعنی نه رسیده و نه در راه است. {cs.can(projectId, 'raise') ? 'برای هر قلم می‌توانید از پروندهٔ آن ریسک یا مسئله ثبت کنید.' : ''}</p>
      {open && <ItemDrawer model={m} materialId={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
