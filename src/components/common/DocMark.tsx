import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Loader2, ShieldCheck } from 'lucide-react'
import { lightMark, markOf, sealedPdf, verifyUrl, type MarkOf } from '../../lib/esign'

const kept = new Map<string, Promise<MarkOf | null>>()
/** the light mark of an approved paper, asked once however many pages show it */
export function useLightMark(table: string, id: string, on: boolean): MarkOf | null {
  const [m, setM] = useState<MarkOf | null>(null)
  useEffect(() => {
    if (!on) { setM(null); return }
    const k = `${table}/${id}`; let live = true
    if (!kept.has(k)) { const p = lightMark(table, id).catch(() => null); kept.set(k, p); void p.then((x) => { if (!x) kept.delete(k) }); if (kept.size > 300) kept.delete(kept.keys().next().value!) }
    void kept.get(k)!.then((x) => { if (live) setM(x) })
    return () => { live = false }
  }, [table, id, on])
  return m
}
/** its QR code, for the corner of a paper's head */
export const MarkQr = ({ m, size = 54 }: { m: MarkOf; size?: number }) => <QRCodeSVG value={verifyUrl(m.code, m)} size={size} level="M" marginSize={0} aria-label={`QR راستی‌آزمایی ${m.code}`} />

/** «PDF رسمی»: the server's sealed file of a strict document; nothing is shown for a record that has none */
export function SealedButton({ table, id, className, when }: { table: string; id: string; className?: string; /** changes when the record does, to ask again */ when?: string }) {
  const [m, setM] = useState<MarkOf | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => { let live = true; void markOf(table, id).then((x) => { if (live) setM(x) }, () => undefined); return () => { live = false } }, [table, id, when])
  if (!m || m.status !== 'signed' || !m.document_id) return null
  const open = async () => {
    const w = window.open('', '_blank'); setBusy(true); setErr('')
    try { const u = await sealedPdf(m.document_id!); if (w) w.location.href = u; else setErr('مرورگر پنجره را بست؛ اجازهٔ باز شدن پنجره را بدهید.') } catch (e) { w?.close(); setErr(e instanceof Error ? e.message : String(e)) }
    setBusy(false)
  }
  return <><button type="button" className={className} disabled={busy} onClick={() => void open()} title="فایل مهرشدهٔ سرور، با نشان اصالت و QR امضاشده">{busy ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} aria-hidden />} PDF رسمی مهرشده</button>{err && <small role="alert" style={{ color: '#dc2626' }}>{err}</small>}</>
}
