import { useMemo, type CSSProperties } from 'react'
import { AlertTriangle, ExternalLink, HardHat } from 'lucide-react'
import type { Joint } from '../types'
import { useCountedJoints } from '../line/useCountedJoints'
import { usePdtStore } from '../store/usePdtStore'
import { useModuleStore } from '../../../store/useModuleStore'
import { deriveFinalStatus } from '../lib/progressEngine'
import { jointStageStateAsOf } from '../lib/jointHistory'
import { countJoints } from '../line/counted'
import { dayOf } from '../line/lineModel'
import { todayTehran } from '../../../lib/today'
import { buildJoints, kmByStage, physicalProgress, STAGE_COLOR, STAGE_FA, STAGE_ORDER } from '../lib/twinCore'
import type { Official } from '../hooks/useOfficial'
import { fa } from '../../../lib/faNum'
import { openLineWork } from '../lib/openLineWork'

const WEEK = 7 * 86400000

/**
 * For the site engineer and the project manager: how much of the line is built, stage by stage, in km — next to the
 * execution module's official construction progress, so a gap between what is recorded on the route and what is reported
 * is visible at once. `joints` may be «as of» an earlier date (timeline).
 */
export function ConstructionPanel({ joints, official }: { joints: Joint[]; official: Official }) {
  const st = usePdtStore(), counted = useCountedJoints()
  const routeKm = st.route.lengthMeters / 1000
  const km = kmByStage(joints, st.settings.stockLengthM)
  const phys = physicalProgress(joints)
  const weekAgo = useMemo(() => {
    const iso = new Date(Date.now() - WEEK).toISOString()
    return physicalProgress(counted.map((j) => { const s = jointStageStateAsOf(j, iso); return { ...j, ...s, finalStatus: deriveFinalStatus(s) } }))
  }, [counted])
  // what the execution module alone says, to tell the reader how much is left from the records once made in the twin itself
  const read = useMemo(() => kmByStage(countJoints(buildJoints(st.route.lengthMeters, st.settings.stockLengthM, []), st.field, dayOf(todayTehran())), st.settings.stockLengthM), [st.route.lengthMeters, st.settings.stockLengthM, st.field])
  const all = kmByStage(counted, st.settings.stockLengthM), older = STAGE_ORDER.filter((s) => all[s] - read[s] >= .05)
  const lost = (st.field?.unplaced ?? 0), outside = (st.field?.joints ?? []).filter((j) => j.km <= 0 || j.km > routeKm + .02).length
  const cons = official.metrics?.epc.cons ?? null
  const ncrJoints = joints.filter((j) => j.finalStatus === 'ncr').length
  const gap = cons ? phys - cons.actual : null

  return (
    <div className="tw-panel glass-panel">
      <div className="tw-ph"><span className="tw-ph-ico"><HardHat size={16} /></span><h3>پیشرفت ساخت</h3><small>{st.scrubDate ? 'نمای تاریخ گذشته' : 'وضعیت امروز'}</small></div>
      <button type="button" className="tw-cta" onClick={openLineWork}><ExternalLink size={16} /> ثبت کار روزانه در ماژول اجرا</button>
      <p className="tw-hint">پیشرفت این صفحه خودکار از صورت‌جلسه‌های ارسال‌شدهٔ ماژول اجرا خوانده می‌شود و این‌جا چیزی وارد نمی‌شود.</p>

      <div className="tw-dual">
        <div className="tw-num is-acc"><small>پیشرفت فیزیکی (روی مسیر)</small><b>{fa(phys, 1)}٪</b><em>{phys - weekAgo >= 0.05 ? `▲ ${fa(phys - weekAgo, 1)} در هفتهٔ اخیر` : 'بدون تغییر در هفتهٔ اخیر'}</em></div>
        <div className="tw-num"><small>پیشرفت ساخت (ماژول اجرا)</small><b>{official.loading ? '…' : cons ? `${fa(cons.actual, 1)}٪` : '—'}</b><em>{cons?.planned != null ? `برنامه ${fa(cons.planned, 1)}٪` : 'رقم رسمی پروژه'}</em></div>
      </div>
      {gap != null && Math.abs(gap) >= 5 && <p className="tw-gap">{fa(Math.abs(gap), 1)} واحد اختلاف بین کار روی مسیر و پیشرفت رسمی ماژول اجرا؛ {gap < 0 ? 'پیشرفت رسمی کارهای دیگر پروژه را هم می‌شمارد، یا صورت‌جلسهٔ بخشی از کار خط هنوز ارسال نشده است.' : 'پیشرفت رسمی از کار ثبت‌شده روی مسیر عقب‌تر است.'}</p>}

      <section className="tw-sec">
        <h4>کیلومتر انجام‌شده از {fa(routeKm, 1)} کیلومتر</h4>
        <div className="tw-bars">
          {STAGE_ORDER.map((s) => (
            <div key={s} className="tw-bar" style={{ '--c': STAGE_COLOR[s], '--w': `${routeKm ? Math.min(100, (km[s] / routeKm) * 100) : 0}%` } as CSSProperties}>
              <span>{STAGE_FA[s]}</span><i /><b>{fa(km[s], 1)} km</b>
            </div>
          ))}
        </div>
        {older.length > 0 && <p className="tw-hint">بخشی از این رقم‌ها از ثبت‌های پیشین همین ماژول مانده است و در ماژول اجرا صورت‌جلسه ندارد: {older.map((s) => `${STAGE_FA[s]} ${fa(all[s] - read[s], 1)}`).join('، ')} کیلومتر.</p>}
        {lost > 0 && <p className="tw-gap">جای {fa(lost)} سرجوش ماژول اجرا روی خط معلوم نیست، چون لولهٔ آن‌ها در هیچ صورت‌جلسهٔ ریسه نیامده است؛ این سرجوش‌ها این‌جا شمرده نشده‌اند.</p>}
        {outside > 0 && <p className="tw-gap">{fa(outside)} سرجوش ماژول اجرا بیرون از طول این مسیر است و شمرده نشده است.</p>}
      </section>

      <section className="tw-sec">
        <h4><AlertTriangle size={13} /> کیفیت</h4>
        <div className="tw-dual">
          <div className="tw-num"><small>سرجوش برگشتی</small><b style={{ color: ncrJoints ? 'var(--bad)' : undefined }}>{fa(ncrJoints)}</b><em>نیازمند تعمیر یا مردود</em></div>
          <div className="tw-num"><small>NCR باز</small><b>{official.ncrOpen == null ? '—' : fa(official.ncrOpen)}</b><em>ماژول اجرا (رسمی)</em></div>
        </div>
        <button type="button" className="tw-btn" onClick={() => useModuleStore.getState().enterModule('execution')}><ExternalLink size={13} /> ثبت و پیگیری NCR در ماژول مدیریت اجرا</button>
      </section>

      <p className="tw-hint">هر {fa(st.settings.stockLengthM)} متر یک سرجوش؛ {fa(st.joints.length)} سرجوش روی {fa(routeKm, 1)} کیلومتر. پیشرفت فیزیکی = میانگین وزنی پنج فعالیت هر سرجوش (جوش ۳۰، NDT ۲۰، پوشش ۲۰، پایین‌آوری ۱۵، خاک‌ریزی ۱۵).</p>
    </div>
  )
}
