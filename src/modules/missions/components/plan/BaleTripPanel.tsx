import { useState } from 'react'
import { Loader2, MessageCircle, Moon, Sun } from 'lucide-react'
import { baleBriefNow } from '../../repo/travelRepo'
import { shamsi } from '../../lib/fa'
import { useMissionStore } from '../../store/useMissionStore'
import { NedaPointer } from '../../../../components/common/NedaPointer'

/**
 * What Bale does during the trip, in one line: the plan of the day at 07:30 and, at 20:00, a reminder of the stations
 * still without a report — both with a link back to this plan. Stations are reported here, on the calendar. The system
 * admin can send either message to themselves now, to see it.
 */
export function BaleTripPanel({ missionId }: { missionId: string }) {
  const isAdmin = useMissionStore((s) => !!s.user?.isAdmin)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const trial = async (kind: 'morning' | 'night') => {
    setBusy(kind); setMsg(null)
    try {
      const r = await baleBriefNow(missionId, kind)
      setMsg(r.sent ? { ok: true, text: `در بلهٔ شما فرستاده شد (روز ${shamsi(r.day ?? '')}).` } : { ok: false, text: r.reason === 'all_reported' ? 'همهٔ ایستگاه‌های آن روز گزارش دارند؛ یادآوری شب لازم نیست.' : r.reason === 'no_stations' ? 'برای آن روز ایستگاهی در برنامه نیست.' : 'پیامی فرستاده نشد.' })
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) } finally { setBusy(null) }
  }
  return (
    <div className="ms-bale-line">
      <p className="flex items-start gap-2 text-[12px] leading-6">
        <MessageCircle size={15} className="mt-1 shrink-0" style={{ color: 'var(--ms-accent)' }} aria-hidden />
        <span><b>یادآوری در بله:</b> ساعت ۷:۳۰ برنامهٔ روز و ساعت ۲۰ فهرست ایستگاه‌هایی که هنوز گزارش ندارند، با لینک همین صفحه، برای متقاضی و همراهان فرستاده می‌شود. گزارش هر ایستگاه را با زدن روی آن در تقویم ثبت کنید.</span>
      </p>
      <NedaPointer compact what="برنامهٔ روز و یادآوری‌های سفر" />
      {isAdmin && (
        <details className="mt-1">
          <summary className="ms-muted cursor-pointer text-[11px]">آزمایش پیام‌ها (فقط مدیر سامانه)</summary>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="ms-btn ms-btn-sm" disabled={!!busy} onClick={() => trial('morning')}>{busy === 'morning' ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Sun size={13} aria-hidden />} پیام ۷:۳۰ را برای من بفرست</button>
            <button className="ms-btn ms-btn-sm" disabled={!!busy} onClick={() => trial('night')}>{busy === 'night' ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Moon size={13} aria-hidden />} پیام ۲۰ را برای من بفرست</button>
          </div>
          {msg && <p role={msg.ok ? 'status' : 'alert'} className="mt-1 text-[11.5px]" style={{ color: msg.ok ? 'var(--ms-good)' : 'var(--ms-bad)' }}>{msg.text}</p>}
        </details>
      )}
    </div>
  )
}
