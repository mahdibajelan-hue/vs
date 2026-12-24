import { useEffect, useState } from 'react'
import { DataTable } from '../../../finance/components/fn'
import { designPlace, fetchUses, type DesignUse } from '../../lib/control/useDesign'
import { fa } from './common'

/** Where the current design uses an item, row by row, in the contract unit. Shows nothing when the item has no design rows. */
export function DesignUses({ materialId, unit }: { materialId: string; unit: string }) {
  const [rows, setRows] = useState<DesignUse[]>([])
  useEffect(() => { let on = true; setRows([]); void fetchUses(materialId).then((r) => { if (on) setRows(r) }, () => undefined); return () => { on = false } }, [materialId])
  if (!rows.length) return null
  return (
    <details open={rows.length <= 8}>
      <summary style={{ cursor: 'pointer', fontSize: 13 }}>محل‌های مصرف در طراحی ({fa(rows.length)} ردیف)</summary>
      <DataTable rows={rows} rowKey={(r) => r.line.id} cols={[
        { key: 'p', label: 'محل', render: (r) => designPlace(r.line) || '—' }, { key: 'd', label: 'ایزو / نقشه', render: (r) => <span className="fn-code">{[r.line.isometricNo, r.line.pidNumber].filter(Boolean).join(' · ') || '—'}</span> },
        { key: 'r', label: 'ویرایش', render: (r) => <span className="fn-code">Rev {r.rev}</span> }, { key: 'q', label: 'مقدار', num: true, render: (r) => <>{fa(r.qty, 2)}<span className="sub">{unit}</span></>, sort: (r) => r.qty }]} />
    </details>
  )
}
