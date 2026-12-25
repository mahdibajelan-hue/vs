import { useMemo, useState } from 'react'
import { useMaterialStore } from '../../store/useMaterialStore'
import type { MaterialModel } from '../../lib/control/useMaterialModel'
import { stockByLocation } from '../../lib/control/locations'
import { DataTable, KpiCard } from '../../../finance/components/fn'
import { bn, fa, qtyText } from '../../components/control/common'
import type { Material } from '../../types'

type P = { model: MaterialModel; byId: Map<string, Material>; projectId: string }
export const usePlaces = (m: MaterialModel, projectId: string) => {
  const receipts = useMaterialStore((s) => s.warehouseReceipts)
  return useMemo(() => stockByLocation({ receipts: receipts.filter((r) => r.masterProjectId === projectId), lines: m.data.warehouseLines, txns: m.data.txns }), [receipts, m.data.warehouseLines, m.data.txns, projectId])
}

export function StockByStore({ model: m, byId, projectId }: P) {
  const rows = usePlaces(m, projectId)
  const places = [...new Set(rows.map((r) => r.location))].sort()
  const [loc, setLoc] = useState('')
  const shown = rows.filter((r) => !loc || r.location === loc).sort((a, b) => a.location.localeCompare(b.location, 'fa'))
  const valueOf = (l: string) => rows.filter((r) => r.location === l).reduce((a, r) => a + r.qty * (byId.get(r.materialId)?.unitPrice ?? 0) * (byId.get(r.materialId)?.fxRate ?? 1), 0)
  return (
    <>
      <div className="fn-kpis">{places.slice(0, 4).map((p, i) => <KpiCard key={p} i={i} label={p} value={bn(valueOf(p))} unit="میلیارد ریال" sub={`${fa(rows.filter((r) => r.location === p).length)} قلم`} />)}</div>
      <div className="mt-filters"><select value={loc} onChange={(e) => setLoc(e.target.value)} aria-label="انبار"><option value="">همهٔ انبارها</option>{places.map((p) => <option key={p}>{p}</option>)}</select></div>
      <DataTable rows={shown} rowKey={(r) => `${r.location}|${r.materialId}`} empty="موجودی پذیرفته‌شده‌ای در انبارها نیست." cols={[
        { key: 'l', label: 'انبار / محل', render: (r) => <span className="strong">{r.location}</span>, sort: (r) => r.location },
        { key: 'm', label: 'قلم', render: (r) => byId.get(r.materialId)?.description ?? '—' }, { key: 'q', label: 'موجودی', num: true, render: (r) => <span style={{ color: r.qty < 0 ? 'var(--im-coral)' : undefined }}>{qtyText(r.qty, byId.get(r.materialId)?.unit ?? '')}</span>, sort: (r) => r.qty }]} />
      <p className="im-helper" style={{ margin: 0 }}>حواله‌ای که مبدأ ندارد از انباری کم می‌شود که بیشترین موجودی همان قلم را دارد.</p>
    </>
  )
}
