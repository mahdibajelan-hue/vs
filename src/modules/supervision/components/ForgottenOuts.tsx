import { useMemo, useState } from 'react'
import { Check, Clock } from 'lucide-react'
import { formatJalali } from '../../../lib/jalali'
import { useSupervisionStore } from '../store/useSupervisionStore'
import { fa, weekdayFa } from '../lib/svMonth'
import type { SvAttendance } from '../types'
import { Flash } from './common'
import { TimeField } from './TimeField'

const HOUR = 3600_000
/** a day with a phone «ورود» whose «خروج» can no longer come */
export const isForgotten = (r: SvAttendance, maxHours: number, now = Date.now()) =>
  r.source === 'gps' && r.status === 'present' && !!r.checkIn && !r.checkOut && now - new Date(`${r.day}T${r.checkIn}:00+03:30`).getTime() > maxHours * HOUR

/** خروج‌های ثبت‌نشده — the head confirms the hour the person wrote, or writes one; until then the day has no overtime. */
export function ForgottenOuts({ from, to }: { from: string; to: string }) {
  const att = useSupervisionStore((s) => s.att)
  const people = useSupervisionStore((s) => s.people)
  const max = useSupervisionStore((s) => s.settings.maxOpenHours)
  const hand = useSupervisionStore((s) => s.canHand())
  const isLocked = useSupervisionStore((s) => s.isLocked)
  const decideOut = useSupervisionStore((s) => s.decideOut)
  const [time, setTime] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const list = useMemo(() => Object.values(att).filter((r) => r.day >= from && r.day <= to && isForgotten(r, max) && !isLocked(r.day)).sort((a, b) => Number(!!b.outClaim) - Number(!!a.outClaim) || b.day.localeCompare(a.day)), [att, from, to, max, isLocked])
  if (!list.length) return msg?.ok ? <Flash msg={msg} /> : null
  const save = async (r: SvAttendance, t: string) => {
    const k = r.personId + r.day, who = people.find((p) => p.id === r.personId)?.fullName ?? ''
    setBusy(k); setMsg(null)
    const x = await decideOut(r.personId, r.day, t)
    setBusy('')
    setMsg(x.ok ? { ok: true, text: `خروج ${who} در ${fa(formatJalali(r.day))} ساعت ${fa(t)} ثبت شد.` } : { ok: false, text: x.error ?? '' })
  }
  return (
    <section className="sv-integ lv-warn no-print sv-outs" aria-label="خروج‌های ثبت‌نشده">
      <div className="sv-integ-head"><Clock size={17} /><b>خروج ثبت نشده</b><span>{fa(list.length)} روز؛ تا تعیین ساعت خروج، ساعت موظفی و بدون اضافه‌کار حساب می‌شود</span></div>
      <ul>
        {list.map((r) => {
          const k = r.personId + r.day, p = people.find((x) => x.id === r.personId), t = time[k] ?? r.outClaim ?? p?.shiftEnd ?? ''
          return (
            <li key={k}>
              <span><b>{p?.fullName ?? '؟'}</b><small>{weekdayFa(r.day)} {fa(formatJalali(r.day))} · ورود {fa(r.checkIn!)}{r.outClaim ? ` · خودش نوشته: ${fa(r.outClaim)}${r.outClaimNote ? ` («${r.outClaimNote}»)` : ''}` : ' · خودش هنوز ساعتی ننوشته'}</small></span>
              {hand && <span className="sv-outs-act"><TimeField label={`ساعت خروج ${p?.fullName ?? ''}`} value={t} onChange={(v) => setTime({ ...time, [k]: v })} />
                <button className="im-btn im-btn-primary im-btn-sm" disabled={!t || busy === k} onClick={() => void save(r, t)}><Check size={14} /> {r.outClaim && t === r.outClaim ? 'تأیید' : 'ثبت خروج'}</button></span>}
            </li>
          )
        })}
      </ul>
      <Flash msg={msg} />
    </section>
  )
}
