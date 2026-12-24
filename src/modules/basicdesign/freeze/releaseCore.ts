/** «تحویل مدارک مهرشده»: the packages of stamped copies that leave the system (execution/090) */
export type ReleaseKind = 'contract' | 'supervision' | 'builder' | 'operator' | 'archive' | 'other'
export type CopyState = 'ok' | 'review' | 'old' | 'void'
export interface ReleaseDoc { doc: string; no: string; title: string; rev: string; state: CopyState; /** its newer revision went out in a package that follows this one */ sent: boolean }
export interface Release { id: string; no: number; code: string; check_code: string; kind: ReleaseKind; recipient: string; subject: string; letter_no: string; letter_date: string | null; note: string; replaces: string | null; status: 'issued' | 'void'; reason: string; created_name: string; created_at: string; freeze: string; freeze_id: string; size: number; log: { at: string; name: string; act: string; note: string }[]; docs: ReleaseDoc[] }
/** the stamped copy of a document of the certificate in force */
export interface Copy { doc: string; size: number; stamp: string | null; on: string | null; cr: string | null }
export interface ReleaseFile { doc: string; no: string; title: string; disc: string; rev: string; approved_on: string | null; stamp: string | null; path: string; size: number; sha: string }

export const KIND_FA: Record<ReleaseKind, { name: string; ask: string }> = {
  contract: { name: 'پیوست قرارداد', ask: 'نام قرارداد یا طرف قرارداد' }, supervision: { name: 'مشاور نظارت', ask: 'نام شرکت مشاور نظارت' }, builder: { name: 'پیمانکار', ask: 'نام شرکت پیمانکار' },
  operator: { name: 'بهره‌بردار', ask: 'نام واحد بهره‌بردار' }, archive: { name: 'بایگانی', ask: 'محل بایگانی' }, other: { name: 'گیرندهٔ دیگر', ask: 'نام گیرنده' },
}
export const COPY_FA: Record<CopyState, string> = { ok: 'جاری', review: 'ویرایش تازه در راه است', old: 'قدیمی شده', void: 'باطل' }
export const COPY_COLOR: Record<CopyState, string> = { ok: '#16a34a', review: '#d97706', old: '#dc2626', void: '#dc2626' }
/** what its receiver must no longer use and has not been sent anew */
export const staleOf = (r: Pick<Release, 'status' | 'docs'>) => (r.status === 'void' ? [] : r.docs.filter((d) => (d.state === 'old' || d.state === 'void') && !d.sent))

const safe = (t: string) => t.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^[-.]+|[-.]+$/g, '')
/** the place of each file in the package; two files never share a name */
export function namesOf(docs: Pick<ReleaseFile, 'no' | 'rev' | 'disc'>[], mark: string): string[] {
  const seen = new Set<string>()
  return docs.map((d) => { const base = `Documents/${safe(d.disc) || 'General'}/${safe(d.no)}_Rev${safe(d.rev)}_${mark}`; let n = `${base}.pdf`, i = 2; while (seen.has(n.toLowerCase())) n = `${base}_${i++}.pdf`; seen.add(n.toLowerCase()); return n })
}
/** a package too large for one file goes out in parts, in the order of its list */
export function partsOf<X extends { size: number }>(docs: X[], limit: number): X[][] {
  const out: X[][] = []; let cur: X[] = [], sum = 0
  for (const d of docs) { if (cur.length && sum + d.size > limit) { out.push(cur); cur = []; sum = 0 } cur.push(d); sum += d.size }
  if (cur.length) out.push(cur)
  return out
}
/** the day of a moment, as the office counts it */
export const tehranDay = (at: string) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' })
export const sizeFa = (n: number) => (n >= 1048576 ? `${(n / 1048576).toLocaleString('fa-IR', { maximumFractionDigits: 1 })} مگابایت` : `${Math.max(1, Math.round(n / 1024)).toLocaleString('fa-IR')} کیلوبایت`)
