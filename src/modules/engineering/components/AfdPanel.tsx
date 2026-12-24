import { useRef, useState } from 'react'
import { Ban, BadgeCheck, ExternalLink, FileUp, Loader2, Lock, ShieldAlert, Stamp } from 'lucide-react'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { useAuthStore } from '../../../store/useAuthStore'
import { useEpcStore } from '../../execution/store/useEpcStore'
import { afdTurn, currentAfd, type EngDocRow } from '../../execution/epcTypes'
import { jalaliText } from '../../execution/lib/periods'
import { fa } from '../../execution/components/common'
import { W } from '../../basicdesign/words'
import { useBdStore } from '../../basicdesign/useBdStore'
import { afdBehind } from '../../basicdesign/validityCore'
import { useStamps } from '../../basicdesign/stamp/stampStore'

const size = (b: number) => (b >= 1048576 ? `${fa(b / 1048576, 1)} مگابایت` : `${fa(Math.max(1, Math.round(b / 1024)))} کیلوبایت`)
const when = (iso: string) => jalaliText(iso.slice(0, 10))

/**
 * The AFD (Approved For Design) copy of a basic-design document: once the consultant gives the final Approved, the
 * electronic copy carrying the AFD stamp is uploaded here; only then does the document earn its full weight. Copies are
 * kept for the life of the project as the basis of detailed design — a new upload becomes the copy in force, earlier ones
 * stay in the history, and only an admin can void one (with a reason); nothing is deleted. In detailed design the same copy
 * is AFC (Approved For Construction). Normally the approving side stamps the approved PDF electronically (stamp/).
 */
export function AfdPanel({ doc, can }: { doc: EngDocRow; can: boolean }) {
  const epc = useEpcStore()
  const isAdmin = useAuthStore((s) => !!s.profile?.isAdmin)
  const cur = currentAfd(doc)
  const [file, setFile] = useState<File | null>(null)
  const [stamped, setStamped] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const approved = doc.status === 'approved', basic = doc.stream === 'basic'

  const open = async (path: string) => { const u = await epc.afdUrl(path); if (u) window.open(u, '_blank', 'noopener'); else setMsg({ ok: false, t: 'پیوند فایل ساخته نشد.' }) }
  const upload = async () => {
    if (!file) return
    setBusy(true); setMsg(null)
    const err = await epc.uploadAfd(doc, file, stamped || null, note.trim())
    setBusy(false)
    if (err) { setMsg({ ok: false, t: err }); return }
    setFile(null); setNote(''); if (input.current) input.current.value = ''
    setMsg({ ok: true, t: W('نسخهٔ AFD ثبت شد؛ مدرک اکنون وزن کامل می‌گیرد.') })
  }
  const voidIt = async (id: string) => {
    const reason = window.prompt('دلیل ابطال این نسخه (فایل حذف نمی‌شود و در تاریخچه می‌ماند):')
    if (!reason?.trim()) return
    const err = await epc.voidAfd(id, reason.trim())
    setMsg(err ? { ok: false, t: err } : { ok: true, t: 'نسخه باطل شد.' })
  }

  const mayStamp = useBdStore((b) => b.routing.mayReceive), mark = afdTurn(doc) === 'reviewer' && (!cur || afdBehind(doc)) // the approved PDF is here: it is stamped, not sent again
  const tone = cur ? '#16a34a' : approved ? '#dc2626' : '#94a3b8'
  return (
    <section className="afd" style={{ ['--t' as string]: tone }} aria-label={W('نسخهٔ AFD')}>
      <style>{CSS}</style>
      <header className="afd-h">
        {cur ? <BadgeCheck size={16} /> : approved ? <ShieldAlert size={16} /> : <Lock size={16} />}
        <b>{W('نسخهٔ مهرشدهٔ AFD')}</b>
        <span className="afd-state">{cur ? 'ثبت شده — وزن کامل' : approved ? (basic ? 'لازم است؛ تا آن زمان اعتبار در حد «تأیید با ملاحظات» است' : 'لازم است؛ تا آن زمان وزن کامل مدرک در پیشرفت نمی‌نشیند') : 'پس از تأیید نهایی (Approved) بارگذاری می‌شود'}</span>
      </header>

      {cur && (
        <div className="afd-cur">
          <button type="button" className="im-btn im-btn-sm" onClick={() => void open(cur.filePath)}><ExternalLink size={13} /> باز کردن</button>
          <span dir="auto" className="afd-name">{cur.fileName}</span>
          <small className="sub">Rev {cur.rev || '—'} · {size(cur.sizeBytes)} · بارگذاری {when(cur.uploadedAt)}{cur.stampedOn ? ` · تاریخ مهر ${jalaliText(cur.stampedOn)}` : ''}</small>
          {cur.sha256 && <small className="sub afd-hash" dir="ltr" title={`SHA-256: ${cur.sha256}`}>SHA-256 {cur.sha256.slice(0, 12)}…</small>}
        </div>
      )}

      {approved && mark && mayStamp && <div><button type="button" className="im-btn im-btn-primary im-btn-sm" onClick={() => useStamps.getState().show([doc.id])}><Stamp size={13} aria-hidden /> {W('درج الکترونیک مهر AFD')}</button></div>}
      {approved && mark && !mayStamp && <p className="afd-msg">{W('مهر را رئیس مهندسی به‌صورت الکترونیکی روی همین ویرایش درج می‌کند؛ ارسال دوباره لازم نیست.')}</p>}
      {can && approved && (
        <details open={!mark && !cur}><summary style={{ cursor: 'pointer', fontSize: 12 }}>بارگذاری نسخهٔ مهرشدهٔ دستی</summary><div className="afd-up" style={{ marginTop: 8 }}>
          <label className="ex-lab">فایل (PDF مهرشده)
            <input ref={input} type="file" accept="application/pdf,.pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <label className="ex-lab">{W('تاریخ مهر AFD')}<JalaliDateInput value={stamped} onChange={setStamped} /></label>
          <label className="ex-lab" style={{ flex: 1, minWidth: 160 }}>توضیح<input value={note} dir="auto" onChange={(e) => setNote(e.target.value)} placeholder="اختیاری" /></label>
          <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={!file || busy} onClick={() => void upload()}>
            {busy ? <Loader2 size={13} className="animate-spin" /> : <FileUp size={13} />} {cur ? 'بارگذاری نسخهٔ تازه' : W('بارگذاری AFD')}
          </button>
        </div></details>
      )}
      {msg && <p className="afd-msg" style={{ color: msg.ok ? '#16a34a' : '#dc2626' }}>{msg.t}</p>}

      {doc.afd.length > 0 && (
        <details className="afd-hist" open={doc.afd.length > 1}>
          <summary>تاریخچهٔ نسخه‌ها ({fa(doc.afd.length)}) — {basic ? 'نگهداری دائمی برای ادامهٔ طراحی تفصیلی' : 'نگهداری دائمی'}</summary>
          <ol>
            {[...doc.afd].reverse().map((a) => (
              <li key={a.id} className={a.voidedAt ? 'is-void' : a.id === cur?.id ? 'is-cur' : ''}>
                <button type="button" className="im-btn im-btn-sm" onClick={() => void open(a.filePath)} aria-label={`باز کردن ${a.fileName}`}><ExternalLink size={12} /></button>
                <span dir="auto" className="afd-name">{a.fileName}</span>
                <small className="sub">Rev {a.rev || '—'} · {when(a.uploadedAt)}{a.note ? ` · ${a.note}` : ''}</small>
                {a.stamps.length > 0 && <em className="afd-tag">{a.stamps.includes('op') ? 'مهر الکترونیکی + بهره‌بردار' : 'مهر الکترونیکی'}</em>}
                {a.id === cur?.id && <em className="afd-tag">در حال اجرا</em>}
                {a.voidedAt && <em className="afd-tag is-void">باطل: {a.voidReason}</em>}
                {isAdmin && !a.voidedAt && <button type="button" className="im-btn im-btn-sm im-btn-danger" onClick={() => void voidIt(a.id)}><Ban size={12} /> ابطال</button>}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  )
}

const CSS = `.afd{border:1px solid color-mix(in srgb,var(--t) 40%,transparent);border-radius:12px;padding:10px 12px;display:grid;gap:8px;background:color-mix(in srgb,var(--t) 6%,transparent)}
.afd-h{display:flex;align-items:center;gap:7px;color:var(--t);flex-wrap:wrap}.afd-h b{color:inherit;font-size:13px}.afd-state{font-size:11.5px;font-weight:600}
.afd-cur{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px}.afd-name{font-weight:600;max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.afd-hash{font-family:ui-monospace,monospace}.afd-up{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end}.afd-msg{margin:0;font-size:12px}
.afd-hist summary{cursor:pointer;font-size:12px;color:var(--im-muted,#94a3b8)}.afd-hist ol{margin:6px 0 0;padding:0;list-style:none;display:grid;gap:4px}
.afd-hist li{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px}.afd-hist li.is-void .afd-name{text-decoration:line-through;opacity:.6}
.afd-tag{font-style:normal;font-size:10.5px;padding:1px 7px;border-radius:99px;background:color-mix(in srgb,#16a34a 16%,transparent);color:#16a34a}.afd-tag.is-void{background:color-mix(in srgb,#dc2626 14%,transparent);color:#dc2626}`
