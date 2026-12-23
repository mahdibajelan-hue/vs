import { AlertTriangle, Lock, ShieldCheck } from 'lucide-react'
import type { EngDocRow } from '../execution/epcTypes'
import { useBdStore } from './useBdStore'
import { afdBehind, stateOf, V_COLOR, V_FA } from './validityCore'
import { W } from './words'

const heldText = (f: { code: string; signing: boolean; cr: string | null }) => (f.signing ? `در گواهی تثبیت ${f.code} (در گردش امضا)` : f.cr ? `تثبیت‌شده در ${f.code}؛ با ${f.cr} برای بازنگری باز شده است` : `تثبیت‌شده در ${f.code}؛ تغییر فقط با درخواست تغییر مصوب`)
/** a small lock on a document that a design freeze certificate holds */
export function FrozenMark({ docId }: { docId: string }) {
  const f = useBdStore((x) => x.frozen.get(docId)); if (!f) return null
  return <span role="img" aria-label={heldText(f)} title={heldText(f)} style={{ color: f.cr ? '#b45309' : '#0d9488', display: 'inline-flex', verticalAlign: -1, marginInlineEnd: 4 }}><Lock size={12} aria-hidden /></span>
}
/** the validity of an approved document, beside its approval */
export function ValidityChip({ doc }: { doc: EngDocRow }) {
  const s = stateOf(doc, useBdStore((x) => x.validity)); if (!s) return null
  return <><FrozenMark docId={doc.id} /><span className="dt-cyc" style={{ color: V_COLOR[s], fontWeight: 700 }} title="اعتبار فنی نسبت به ویرایش جاری مراجع">{V_FA[s]}</span></>
}
/** what to know before using an approved document */
export function ValidityNote({ doc }: { doc: EngDocRow }) {
  const v = useBdStore((x) => x.validity), held = useBdStore((x) => x.frozen.get(doc.id)), s = stateOf(doc, v); if (!s) return null
  const text = s === 'stopped' ? `کاربرد این مدرک متوقف شده است: ${v.stops.get(doc.id)!.reason} (${v.stops.get(doc.id)!.name})` : s === 'review' ? 'مرجع این مدرک تغییر کرده و اثر آن هنوز تعیین نشده است. تا نتیجهٔ ارزیابی با احتیاط استفاده شود.' : s === 'needs_revision' || s === 'revising' ? 'بر اثر تغییر مرجع، ویرایش تازهٔ این مدرک لازم است یا در گردش است. تأیید قبلی در سوابق محفوظ است.' : s === 'unassessed' ? 'مراجع این مدرک ثبت نشده است؛ اعتبار فنی آن سنجیده نشده است.' : ''
  return <>{held && <p className="bd-note"><Lock size={13} aria-hidden style={{ display: 'inline', verticalAlign: -2 }} /> {heldText(held)}.</p>}<p className="bd-note" style={{ background: `color-mix(in srgb, ${V_COLOR[s]} 13%, transparent)` }}>{s === 'valid' ? <ShieldCheck size={13} aria-hidden style={{ display: 'inline', verticalAlign: -2 }} /> : <AlertTriangle size={13} aria-hidden style={{ display: 'inline', verticalAlign: -2 }} />} <b>اعتبار فنی: {V_FA[s]}</b>{text && ` — ${text}`}{afdBehind(doc) && W(' نسخهٔ AFD موجود مربوط به ویرایش قبلی است؛ نسخهٔ تازه را بارگذاری کنید.')}</p></>
}
