import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { useRemembered } from '../../../lib/navMemory'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { useLookupOptions } from '../../material/lib/control/lookups'
import { DataTable, Section, fmtD, type Col } from '../../finance/components/fn'
import { ReportEditor } from '../components/ReportEditor'
import { Empty, ReportStatusChip, fa } from '../components/common'
import { ROWS_FORM } from '../lib/formCatalog'
import { projectParties } from '../lib/projectParties'
import { useExecutionModel } from '../lib/useExecutionModel'
import { useExecutionStore } from '../store/useExecutionStore'
import { useFormSlots } from '../components/useFormSlots'
import type { Report } from '../types'
import type { ExTab } from '../ExecutionApp'

/** «صورتجلسه از روی فهرست‌بها»: work no other minute counts, recorded straight on the rows of the contract and signed like every minute */
export function PriceRowsPage({ projectId, onGo }: { projectId: string; onGo: (t: ExTab, s?: string) => void }) {
  const m = useExecutionModel(projectId), ex = useExecutionStore(), orgs = useMasterDataStore((s) => s.organizations), project = useMasterDataStore((s) => s.projects.find((p) => p.id === projectId))
  const [open, setOpen] = useRemembered<string | null>('r@rows', null, (v) => v === null || typeof v === 'string', 'r')
  const [day, setDay] = useState(m.today), [picked, setFront] = useState(''), [busy, setBusy] = useState(false), fronts = useLookupOptions(projectId, 'front'), front = picked || m.settings.expectedFronts[0] || fronts[0]?.value || '', slots = useFormSlots(projectId, ROWS_FORM)
  const rows = useMemo(() => m.reports.filter((r) => r.formKey === ROWS_FORM).sort((a, b) => b.reportDate.localeCompare(a.reportDate) || b.reportNo.localeCompare(a.reportNo)), [m.reports])
  if (open && m.reports.some((r) => r.id === open)) return <ReportEditor reportId={open} model={m} onClose={() => setOpen(null)} />
  const make = async () => {
    // the same day and front goes on in its open minute
    const same = rows.find((r) => r.reportDate === day && (r.front ?? '') === front && ['draft', 'returned', 'incomplete'].includes(r.status)); if (same) { setOpen(same.id); return }
    setBusy(true); const id = await ex.createReport({ projectId, formKey: ROWS_FORM, reportDate: day, front, contractorOrgId: projectParties(project, orgs).contractor?.id ?? [...m.reports].sort((a, b) => b.reportDate.localeCompare(a.reportDate)).find((r) => r.contractorOrgId)?.contractorOrgId ?? null }); setBusy(false); if (id) setOpen(id)
  }
  const cols: Col<Report>[] = [
    { key: 'n', label: 'شماره', render: (r) => <span className="strong fn-code">{r.reportNo}</span>, sort: (r) => r.reportNo }, { key: 'd', label: 'تاریخ', render: (r) => fmtD(r.reportDate), sort: (r) => r.reportDate }, { key: 'f', label: 'جبهه', render: (r) => r.front || '—' },
    { key: 'l', label: 'ردیف‌ها', render: (r) => { const ls = m.linesByReport.get(r.id) ?? [], first = ls[0]?.activityId ? m.actById.get(ls[0].activityId) : undefined; return ls.length ? <>{first?.title ?? '—'}{ls.length > 1 && <span className="sub">و {fa(ls.length - 1)} ردیف دیگر</span>}</> : '—' } },
    { key: 's', label: 'وضعیت', render: (r) => <ReportStatusChip status={r.status} /> },
  ]
  return (
    <Section title="صورتجلسه از روی فهرست‌بها" hint="برای کارهایی که در صورتجلسه‌های دیگر شمرده نمی‌شوند: نام کار را انتخاب کنید، ردیف را از فهرست کوتاه آن بردارید و مقدار را بنویسید. امضا و بررسی همان گردش همیشگی است و مقدار تأییدشده در پیشرفت و صورت‌وضعیت می‌آید.">
      {ex.can(projectId, 'record') && <div className="mt-filters no-print" style={{ alignItems: 'end' }}>
        <label className="im-helper">تاریخ<JalaliDateInput value={day} onChange={(v) => v && setDay(v)} /></label>
        <label className="im-helper">جبهه<select value={front} onChange={(e) => setFront(e.target.value)}>{!front && <option value="">—</option>}{fronts.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}</select></label>
        <button className="im-btn im-btn-primary" disabled={busy || !front} onClick={() => void make()}><Plus size={14} /> صورتجلسهٔ تازه</button>
        <button className="im-btn" onClick={() => onGo('settings', 'links')}>مرتب کردن ردیف‌ها زیر نام کار</button>
      </div>}
      {slots.length === 0 && <p className="ex-warn" role="status" style={{ lineHeight: 1.9 }}>امضاکنندگان این صورتجلسه هنوز تعیین نشده‌اند و ارسال آن ممکن نیست. در «تنظیمات ← افراد، نقش‌ها و تنظیمات پایه» نقش‌های امضا را یک بار ذخیره کنید.</p>}
      {rows.length === 0 ? <Empty>هنوز صورتجلسه‌ای از روی فهرست‌بها ثبت نشده است.</Empty> : <DataTable cols={cols} rows={rows} rowKey={(r) => r.id} onRow={(r) => setOpen(r.id)} />}
    </Section>
  )
}
