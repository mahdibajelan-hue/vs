import { useMemo, useState } from 'react'
import { useMaterialModel, type MaterialModel } from '../../lib/control/useMaterialModel'
import { DataTable, KpiCard, type Col } from '../../../finance/components/fn'
import { bn, fa } from '../../components/control/common'
import { ItemDrawer } from '../../components/control/ItemDrawer'
import type { Material } from '../../types'
import { Term } from '../../components/control/Term'
import { FrontReadinessReport } from '../../components/control/FrontReadiness'
import { StockByStore, StockCount } from './StoreStock'

/** What is in the stores (whole project, per store, counting a store) and what is short. Receiving, allocation and vouchers are their own pages. */
export function StockPage({ projectId, sub }: { projectId: string; sub: string }) {
  const m = useMaterialModel(projectId)
  const byId = useMemo(() => new Map(m.materials.map((x) => [x.id, x])), [m.materials])
  if (sub === 'shortage') return <FrontReadinessReport model={m} projectId={projectId} />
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
