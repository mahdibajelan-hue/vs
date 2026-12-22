import { useMemo, useState } from 'react'
import { BookLock, ExternalLink, Search } from 'lucide-react'
import { useEpcStore } from '../../execution/store/useEpcStore'
import { currentAfd } from '../../execution/epcTypes'
import { jalaliText } from '../../execution/lib/periods'
import { fa } from '../../execution/components/common'
import { canonDiscipline } from '../lib/disciplines'

/**
 * In detailed engineering: the basic-design documents approved for design (AFD) of the same project, kept for the life
 * of the project as the basis of detailed design. Read-only here; they are managed in «مدیریت طراحی پایه».
 */
export function AfdLibrary({ projectId }: { projectId: string }) {
  const basic = useEpcStore((s) => s.basicDocs)
  const afdUrl = useEpcStore((s) => s.afdUrl)
  const [q, setQ] = useState('')
  const rows = useMemo(() => basic.filter((d) => d.projectId === projectId).map((d) => ({ d, a: currentAfd(d) })).filter((x) => x.a), [basic, projectId])
  if (!rows.length) return null
  const qn = q.trim().toLowerCase()
  const shown = rows.filter(({ d }) => !qn || `${d.docNo} ${d.title}`.toLowerCase().includes(qn))
  const open = async (path: string) => { const u = await afdUrl(path); if (u) window.open(u, '_blank', 'noopener') }
  return (
    <details className="im-card" style={{ padding: '10px 14px' }}>
      <summary style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
        <BookLock size={16} color="#0d9488" /> مدارک مبنای طراحی پایه (AFD) <small className="sub" style={{ fontWeight: 500 }}>{fa(rows.length)} مدرک — مبنای ادامهٔ طراحی تفصیلی، فقط خواندنی</small>
      </summary>
      <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, maxWidth: 320 }}><Search size={14} /><input className="im-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجو در شماره و عنوان" aria-label="جستجو در مدارک AFD" /></label>
        <div className="im-table-wrap"><table className="im-table">
          <thead><tr><th>شماره</th><th>عنوان</th><th>رشته</th><th>Rev</th><th>تاریخ مهر</th><th>بارگذاری</th><th /></tr></thead>
          <tbody>{shown.map(({ d, a }) => (
            <tr key={d.id}>
              <td className="fn-code" dir="ltr">{d.docNo}</td><td style={{ whiteSpace: 'normal' }}>{d.title}</td><td>{canonDiscipline(d.discipline, d.docNo) || '—'}</td>
              <td>{a!.rev || d.rev || '—'}</td><td>{a!.stampedOn ? jalaliText(a!.stampedOn) : '—'}</td><td>{jalaliText(a!.uploadedAt.slice(0, 10))}</td>
              <td><button type="button" className="im-btn im-btn-sm" onClick={() => void open(a!.filePath)}><ExternalLink size={12} /> باز کردن</button></td>
            </tr>))}</tbody>
        </table></div>
      </div>
    </details>
  )
}
