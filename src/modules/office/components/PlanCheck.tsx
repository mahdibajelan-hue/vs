import { AlertTriangle, Check, ShieldCheck } from 'lucide-react'
import { BLOCK_KIND, numFa } from '../lib/labels'
import type { planOverlaps } from '../lib/schedule'

type Overlap = ReturnType<typeof planOverlaps>[number]
export interface Clash { kind: string; title: string }
const CLASH_FA: Record<string, string> = { overlap: 'هم‌زمان با جلسهٔ دیگر', buffer: 'فاصلهٔ کمتر از حاشیهٔ زمانی', mission: 'هم‌زمان با مأموریت', off_hours: 'زمان کاری' }
const dur = (m: number) => (m < 60 ? `${numFa(m)} دقیقه` : m % 60 ? `${numFa(Math.floor(m / 60))} ساعت و ${numFa(m % 60)} دقیقه` : `${numFa(m / 60)} ساعت`)

/**
 * The question the office answers before a meeting takes time that the base daily plan keeps for something else, or
 * that clashes with another meeting or a mission: each band it overlaps (with its hours and the minutes taken) and each
 * clash, then «are you sure?». Nothing is saved until the person confirms; changing the time asks again.
 */
export function PlanCheck({ overlaps, clashes, ok, onOk, note }: { overlaps: Overlap[]; clashes: Clash[]; ok: boolean; onOk: (v: boolean) => void; note?: string | null }) {
  if (!overlaps.length && !clashes.length) return null
  const hard = clashes.some((c) => c.kind === 'overlap' || c.kind === 'mission')
  const total = overlaps.reduce((n, o) => n + o.minutes, 0)
  return (
    <div className={`ofc-plancheck ${hard ? 'is-bad' : 'is-warn'} ${ok ? 'is-ok' : ''}`} role="alert">
      <b className="ofc-plancheck-h"><AlertTriangle size={16} aria-hidden /> {hard ? 'این زمان با برنامهٔ دیگری تداخل دارد' : 'این زمان در برنامهٔ پایهٔ روز برای کار دیگری کنار گذاشته شده است'}</b>
      {overlaps.length > 0 && <ul>
        {overlaps.map((o) => (
          <li key={o.from + o.kind}><i style={{ background: BLOCK_KIND[o.kind]?.c ?? '#94a3b8' }} aria-hidden />
            <span>از ساعت <b>{numFa(o.from)}</b> تا <b>{numFa(o.to)}</b> برای «{o.label || BLOCK_KIND[o.kind]?.fa}» در نظر گرفته شده است</span>
            <em>{dur(o.minutes)} هم‌پوشانی</em></li>
        ))}
      </ul>}
      {clashes.length > 0 && <ul>
        {clashes.map((c, i) => <li key={i} className="is-clash"><i aria-hidden /><span><b>{CLASH_FA[c.kind] ?? 'تداخل'}:</b> {c.title}</span></li>)}
      </ul>}
      {note && <p className="ofc-plancheck-note">{note}</p>}
      <div className="ofc-plancheck-q">
        <span>{overlaps.length ? `این جلسه ${dur(total)} از برنامهٔ پایه را می‌گیرد.` : ''} آیا مطمئنید که می‌خواهید در این زمان برنامه بگذارید؟</span>
        <button type="button" className={`ofc-btn is-sm ${ok ? 'is-ok' : ''}`} aria-pressed={ok} onClick={() => onOk(!ok)}>
          {ok ? <><Check size={14} /> تأیید شد</> : <><ShieldCheck size={14} /> بله، در این زمان ثبت شود</>}
        </button>
      </div>
    </div>
  )
}
