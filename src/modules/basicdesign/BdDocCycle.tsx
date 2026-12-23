import { Paperclip, ScanEye } from 'lucide-react'
import { PURPOSE_FA, RESULT_COLOR, RESULT_FA, type EngDocRow } from '../execution/epcTypes'
import { jalaliText } from '../execution/lib/periods'
import { useBdStore } from './useBdStore'
import { W } from './words'

export function useOpenFile() {
  const url = useBdStore((s) => s.fileUrl)
  return async (path: string) => { const u = await url(path); if (u) window.open(u, '_blank', 'noopener'); else window.alert('پیوند فایل ساخته نشد.') }
}
/** a document's history in basic design: each submission with its transmittal, receipt and the employer's answer (read only — the steps are taken in «ترانسمیتال») */
export function BdDocCycle({ doc }: { doc: EngDocRow }) {
  const trs = useBdStore((s) => s.transmittals), openReview = useBdStore((s) => s.openReview)
  const open = useOpenFile()
  const rows = [...doc.cycles].sort((a, b) => a.seq - b.seq)
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <b style={{ fontSize: 12 }}>گردش مدرک</b>
      {!rows.length ? <span className="sub">هنوز با ترانسمیتالی ارسال نشده است.</span> : (
        <div className="fn-tbl-wrap" style={{ maxHeight: 'none' }}><table className="ex-lines">
          <thead><tr><th>Rev</th><th>هدف صدور</th><th>ترانسمیتال</th><th>صدور</th><th>{W('دریافت کارفرما')}</th><th>وضعیت</th><th>تاریخ پاسخ</th><th /></tr></thead>
          <tbody>{rows.map((c) => (
            <tr key={c.id} style={c.result === 'withdrawn' ? { opacity: 0.55 } : undefined}>
              <td dir="ltr"><b>{c.rev || '—'}</b></td><td>{PURPOSE_FA[c.purpose]}</td><td dir="ltr" className="fn-code">{trs.find((t) => t.id === c.transmittalId)?.code ?? '—'}</td><td>{jalaliText(c.submittedOn)}</td><td>{c.receivedOn ? jalaliText(c.receivedOn) : '—'}</td>
              <td><b style={{ color: RESULT_COLOR[c.result] }}>{c.result === 'pending' ? W('نزد کارفرما') : RESULT_FA[c.result]}</b></td><td>{c.resultOn && c.result !== 'withdrawn' ? jalaliText(c.resultOn) : '—'}</td>
              <td style={{ whiteSpace: 'nowrap' }}>{c.filePath && c.result !== 'withdrawn' && <button type="button" className="im-btn im-btn-sm" onClick={() => openReview({ cycleId: c.id })}><ScanEye size={12} /> بازبینی</button>}{c.filePath && <button type="button" className="im-btn im-btn-sm" onClick={() => void open(c.filePath!)}><Paperclip size={12} /> فایل</button>}{c.nativePath && <button type="button" className="im-btn im-btn-sm" title={c.nativeName ?? ''} onClick={() => void open(c.nativePath!)}>Native</button>}</td>
            </tr>))}</tbody></table></div>)}
    </div>
  )
}
