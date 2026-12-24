import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { useMaterialModel, type MaterialModel } from '../../lib/control/useMaterialModel'
import { writeXlsx } from '../../lib/control/xlsx'
import { DataTable, KpiCard, Section, type Col } from '../../../finance/components/fn'
import { bn, fa } from '../../components/control/common'
import { ItemDrawer } from '../../components/control/ItemDrawer'
import type { Material } from '../../types'
import { Term } from '../../components/control/Term'
import { StockByStore, StockCount } from './StoreStock'

type Dim = 'item' | 'facility' | 'pipeline' | 'area' | 'front'
const DIMS: [Dim, string][] = [['item', 'قلم'], ['facility', 'ایستگاه'], ['pipeline', 'خط'], ['area', 'بخش اجرایی'], ['front', 'جبهه کاری']]
const keyOf = (x: Material, d: Dim) => (d === 'item' ? x.id : d === 'facility' ? x.facility : d === 'pipeline' ? x.pipelineNo : d === 'area' ? x.area : x.front) || '—'

/** What is in the stores (whole project, per store, counting a store) and what is short. Receiving, allocation and vouchers are their own pages. */
export function StockPage({ projectId, sub }: { projectId: string; sub: string }) {
  const m = useMaterialModel(projectId)
  const byId = useMemo(() => new Map(m.materials.map((x) => [x.id, x])), [m.materials])
  if (sub === 'shortage') return <Shortage model={m} byId={byId} projectId={projectId} />
  return <StockViews model={m} byId={byId} projectId={projectId} />
}

type View = 'all' | 'store' | 'count'
const VIEWS: [View, string][] = [['all', 'کل پروژه'], ['store', 'به‌تفکیک انبار'], ['count', 'شمارش انبار']]
function StockViews({ model, byId, projectId }: { model: MaterialModel; byId: Map<string, Material>; projectId: string }) {
  const [view, setView] = useState<View>('all')
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="mt-pills no-print" role="tablist" aria-label="نمای موجودی">{VIEWS.map(([k, l]) => <button key={k} role="tab" aria-selected={view === k} className={`mt-pill${view === k ? ' on' : ''}`} onClick={() => setView(k)}>{l}</button>)}</div>
      {view === 'store' ? <StockByStore model={model} byId={byId} projectId={projectId} /> : view === 'count' ? <StockCount model={model} byId={byId} projectId={projectId} /> : <StockTable model={model} byId={byId} />}
    </div>
  )
}

function StockTable({ model: m, byId }: { model: MaterialModel; byId: Map<string, Material> }) {
  const [open, setOpen] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const rows = m.materials.filter((x) => !q.trim() || [x.materialCode, x.description, x.facility].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
  const tot = m.materials.reduce((a, x) => { const p = m.positions.get(x.id)!; const pr = x.unitPrice * (x.fxRate || 1); a.onHand += p.onHand * pr; a.inbound += p.inbound * pr; a.quar += p.quarantine * pr; a.rej += p.rejected * pr; return a }, { onHand: 0, inbound: 0, quar: 0, rej: 0 })
  const cols: Col<Material>[] = [
    { key: 'n', label: 'قلم', render: (x) => <><span className="strong">{x.description || x.materialCode}</span><span className="sub fn-code">{x.materialCode}{x.facility ? ` · ${x.facility}` : ''}</span></>, sort: (x) => x.description },
    ...(['onHand', 'reserved', 'available', 'inbound', 'inTransit', 'quarantine', 'rejected'] as const).map((k): Col<Material> => ({ key: k, label: <Term k={({ onHand: 'onhand', reserved: 'reserved', available: 'available', inbound: 'inbound', inTransit: 'intransit', quarantine: 'quarantine', rejected: 'rejected' } as const)[k]}>{{ onHand: 'موجودی قابل‌مصرف', reserved: 'رزرو', available: 'آزاد', inbound: 'تأمین در جریان', inTransit: 'در راه (حمل‌شده)', quarantine: 'قرنطینه / بازرسی', rejected: 'مردودی' }[k]}</Term>, num: true, render: (x) => { const v = m.positions.get(x.id)![k]; return v ? <span style={{ color: k === 'rejected' ? 'var(--im-coral)' : k === 'quarantine' ? 'var(--im-amber)' : undefined }}>{fa(v, 1)}</span> : <span style={{ opacity: .35 }}>—</span> }, sort: (x) => m.positions.get(x.id)![k] })),
    { key: 'u', label: 'واحد', render: (x) => x.unit },
  ]
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="fn-kpis">
        <KpiCard i={0} label="موجودی قابل‌مصرف" value={bn(tot.onHand)} unit="میلیارد ریال" tone="good" />
        <KpiCard i={1} label="تأمین در جریان" value={bn(tot.inbound)} unit="میلیارد ریال" hint="سفارش‌شده و نرسیده؛ موجودی فیزیکی نیست" />
        <KpiCard i={2} label="در قرنطینه یا انتظار بازرسی" value={bn(tot.quar)} unit="میلیارد ریال" tone={tot.quar ? 'warn' : 'good'} />
        <KpiCard i={3} label="مردودی" value={bn(tot.rej)} unit="میلیارد ریال" tone={tot.rej ? 'bad' : 'good'} />
      </div>
      <div className="mt-filters no-print"><input type="search" placeholder="جست‌وجو…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="جست‌وجو" /></div>
      <DataTable cols={cols} rows={rows} rowKey={(x) => x.id} onRow={(x) => setOpen(x.id)} empty="قلمی نیست." />
      <p className="im-helper" style={{ margin: 0 }}>موجودی فیزیکی فقط کالای رسیده، بازرسی‌شده و پذیرفته‌شده منهای مصرف و ضایعات است. کالای سفارش‌شده و نرسیده در «تأمین در جریان» می‌آید.</p>
      {open && <ItemDrawer model={m} materialId={open} onClose={() => setOpen(null)} />}
      {void byId}
    </div>
  )
}

function Shortage({ model: m, byId, projectId }: { model: MaterialModel; byId: Map<string, Material>; projectId: string }) {
  const [dim, setDim] = useState<Dim>('facility')
  const [open, setOpen] = useState<string | null>(null)
  const urgent = (x: Material) => { const pr = m.priorityById.get(x.id); return !!pr && (pr.stopRisk || (pr.slackDays != null && pr.slackDays <= 30)) }
  const rows = useMemo(() => {
    const acc = new Map<string, { key: string; items: number; urgentItems: number; gapV: number; urgentV: number; futureV: number; uncoveredV: number; ids: string[] }>()
    for (const x of m.materials) {
      const p = m.positions.get(x.id)!; if (p.siteGap <= 0) continue
      const pr = x.unitPrice * (x.fxRate || 1), k = keyOf(x, dim)
      const e = acc.get(k) ?? { key: k, items: 0, urgentItems: 0, gapV: 0, urgentV: 0, futureV: 0, uncoveredV: 0, ids: [] }
      e.items++; e.gapV += p.siteGap * pr; e.uncoveredV += p.uncoveredGap * pr; e.ids.push(x.id)
      if (urgent(x)) { e.urgentItems++; e.urgentV += p.siteGap * pr } else e.futureV += p.siteGap * pr
      acc.set(k, e)
    }
    return [...acc.values()].sort((a, b) => b.urgentV - a.urgentV || b.gapV - a.gapV)
  }, [m.materials, m.positions, dim, m.priorityById]) // eslint-disable-line react-hooks/exhaustive-deps
  const itemRows = dim === 'item' ? rows.map((r) => ({ r, x: byId.get(r.key)! })) : []
  const toX = () => writeXlsx(rows.map((r) => ({ [DIMS.find((d) => d[0] === dim)![1]]: dim === 'item' ? byId.get(r.key)?.description ?? '' : r.key, 'قلم': r.items, 'فوری (قلم)': r.urgentItems, 'کسری فوری (میلیارد)': Math.round(r.urgentV / 1e7) / 100, 'کسری آتی (میلیارد)': Math.round(r.futureV / 1e7) / 100, 'پوشش‌داده‌نشده (میلیارد)': Math.round(r.uncoveredV / 1e7) / 100 })), 'کسری-متریال.xlsx', 'کسری')
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="mt-filters no-print"><div className="mt-pills">{DIMS.map(([k, l]) => <button key={k} className={`mt-pill${dim === k ? ' on' : ''}`} onClick={() => setDim(k)}>{l}</button>)}</div><button className="im-btn im-btn-sm" style={{ marginInlineStart: 'auto' }} onClick={() => void toX()}><Download size={13} /> اکسل</button></div>
      <Section title="کسری متریال" hint="کسری = نیاز طراحی − مصرف‌شده − موجودی. «فوری» یعنی تاریخ نیاز نزدیک‌تر از زمان لازم برای تأمین یا حداکثر ۳۰ روز مانده است. «پوشش‌داده‌نشده» بخشی است که سفارش در راه هم آن را نمی‌پوشاند." flush>
        <DataTable rows={rows} rowKey={(r) => r.key} empty="کسری شناسایی نشد." foot cols={[
          { key: 'k', label: DIMS.find((d) => d[0] === dim)![1], render: (r) => <span className="strong">{dim === 'item' ? byId.get(r.key)?.description : r.key}</span> },
          { key: 'i', label: 'قلم', num: true, render: (r) => fa(r.items) },
          { key: 'u', label: 'کسری فوری (میلیارد)', num: true, render: (r) => <b style={{ color: r.urgentV ? 'var(--im-coral)' : undefined }}>{bn(r.urgentV, 2)}</b>, sort: (r) => r.urgentV, foot: <b>{bn(rows.reduce((a, r) => a + r.urgentV, 0), 2)}</b> },
          { key: 'f', label: 'کسری آتی (میلیارد)', num: true, render: (r) => bn(r.futureV, 2), sort: (r) => r.futureV, foot: <b>{bn(rows.reduce((a, r) => a + r.futureV, 0), 2)}</b> },
          { key: 'c', label: 'پوشش‌داده‌نشده (میلیارد)', num: true, render: (r) => bn(r.uncoveredV, 2), sort: (r) => r.uncoveredV },
          ...(dim === 'item' ? [{ key: 'q', label: 'مقدار کسری', num: true, render: (r: (typeof rows)[number]) => `${fa(m.positions.get(r.key)!.siteGap, 1)} ${byId.get(r.key)!.unit}` } as Col<(typeof rows)[number]>] : []),
        ]} onRow={dim === 'item' ? (r) => setOpen(r.key) : undefined} />
      </Section>
      {open && <ItemDrawer model={m} materialId={open} onClose={() => setOpen(null)} />}
      {void itemRows}{void projectId}
    </div>
  )
}
