import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useLandStore } from '../store/useLandStore'
import type { Analysis } from '../lib/kpis'
import { fmtKmRange } from '../lib/dates'
import { parcelHeading } from '../lib/facilities'
import { LAND_TYPE_LABEL, OWNERSHIP_LABEL } from '../lib/labels'
import { Drawer, ConfirmDialog, LevelBadge, StatusBadge } from './ui'
import { SummaryTab } from './parcel/SummaryTab'
import { WorkflowTab } from './parcel/WorkflowTab'
import { OwnersTab } from './parcel/OwnersTab'
import { DocsTab } from './parcel/DocsTab'
import { ScheduleTab } from './parcel/ScheduleTab'
import { LinksTab } from './parcel/LinksTab'
import { LegalTab } from './parcel/LegalTab'
import { PlotsTab } from './parcel/PlotsTab'
import { FinanceTab } from './parcel/FinanceTab'
import { ApprovalStrip } from './ApprovalStrip'
import { useAuthStore } from '../platform'
import { APPROVAL_LABEL, ROLE_LABEL, canEditData, canWorkSteps, isReviewer } from '../lib/approval'
import { Lock } from 'lucide-react'

const TABS = [
  { key: 'summary', label: 'خلاصه' },
  { key: 'workflow', label: 'مراحل' },
  { key: 'owners', label: 'مالکین' },
  { key: 'plots', label: 'قطعات (UTM)' },
  { key: 'finance', label: 'مالی و قیمت' },
  { key: 'docs', label: 'اسناد' },
  { key: 'legal', label: 'مواعد قانونی' },
  { key: 'schedule', label: 'برنامه' },
  { key: 'links', label: 'اتصال' },
] as const
export type ParcelTab = (typeof TABS)[number]['key']

/** What this person may do with the parcel, worked out once for the drawer and for the page. */
function useParcelRights(a: Analysis) {
  const p = a.parcel
  const role = useLandStore((s) => s.data?.myRole ?? null)
  const isAdmin = !!useAuthStore((s) => s.profile?.isAdmin)
  const caps = useLandStore((s) => s.data?.caps)
  const editable = canEditData(p, role, isAdmin, caps?.edit ?? true)
  return { role, editable, steps: canWorkSteps(role, isAdmin, caps?.edit ?? true), canDelete: editable && ((caps?.delete ?? true) || p.isDemo) }
}

/** The nine sections of a parcel's file with their own forms and locks — the same in the drawer and in the page of a computer. */
export function ParcelBody({ a, open, onOpen }: { a: Analysis; /** the open section, when the page around it also opens sections */ open?: ParcelTab; onOpen?: (t: ParcelTab) => void }) {
  const [own, setOwn] = useState<ParcelTab>('summary')
  const tab = open ?? own, setTab = onOpen ?? setOwn
  const p = a.parcel
  const { role, editable, steps } = useParcelRights(a)
  // the parcel's own data locks once it is sent for review; the steps and the plan keep moving after approval (payment, undertaking …);
  // legal officers may still record the legal dates; the finance tab locks its price part itself (payments go on)
  const readOnly = tab === 'workflow' || tab === 'schedule' ? !steps : tab === 'legal' ? !editable && role !== 'employer_legal' : tab === 'finance' ? false : !editable
  return (
    <>
        <div className="la-tabs sticky top-0 z-10 border-b px-3" style={{ borderColor: 'var(--la-line)', background: 'var(--la-surface)' }} role="tablist">
          {TABS.map((t) => {
            const alarms = t.key === 'legal' ? a.clocks.filter((c) => c.status === 'overdue' || c.status === 'due_soon').length : 0
            return <button key={t.key} className="la-tab" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}>{t.label}{alarms > 0 && <span className="la-num rounded-full px-1.5 text-[10.5px] font-bold" style={{ background: '#ef4444', color: '#fff' }}>{alarms.toLocaleString('fa-IR')}</span>}</button>
          })}
        </div>
        {readOnly && (
          <div role="alert" className="mx-5 mt-4 flex gap-3 rounded-xl p-3.5" style={{ background: 'color-mix(in srgb, #f59e0b 12%, var(--la-surface))', border: '1px solid color-mix(in srgb, #f59e0b 45%, transparent)' }}>
            <Lock size={17} style={{ color: '#f59e0b', flexShrink: 0, marginTop: 2 }} aria-hidden />
            <p className="m-0 text-[12.5px] leading-7">
              <b>امکان تغییر اطلاعات این قطعه وجود ندارد.</b>{' '}
              {isReviewer(role) && role
                ? `نقش شما «${ROLE_LABEL[role]}» است و فقط بررسی، تأیید یا برگشت‌دادن را در مرحلهٔ خودتان انجام می‌دهید؛ ورود و اصلاح داده با پیمانکار است.`
                : p.approvalStatus !== 'draft'
                  ? `قطعه در مرحلهٔ «${APPROVAL_LABEL[p.approvalStatus]}» است و اطلاعاتش قفل شده؛ برای اصلاح باید «برگشت برای اصلاح» یا «بازگشایی» شود. پیشبرد مراحل و ثبت پرداخت همچنان ممکن است.`
                  : 'برای ورود و اصلاح اطلاعات تملک، مجوز ویرایش این ماژول یا نقش پیمانکار لازم است.'}
            </p>
          </div>
        )}
        <fieldset key={tab} className="la-rise" disabled={readOnly} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
          {tab === 'summary' && <SummaryTab a={a} />}
          {tab === 'workflow' && <WorkflowTab a={a} />}
          {tab === 'owners' && <OwnersTab a={a} />}
          {tab === 'finance' && <FinanceTab a={a} />}
          {tab === 'docs' && <DocsTab a={a} />}
          {tab === 'legal' && <LegalTab a={a} />}
          {tab === 'schedule' && <ScheduleTab a={a} />}
          {tab === 'links' && <LinksTab a={a} />}
          {tab === 'plots' && <PlotsTab a={a} />}
        </fieldset>
    </>
  )
}

/** «حذف قطعه», where the person may. */
export function DeleteParcel({ a, onGone }: { a: Analysis; onGone: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const del = useLandStore((s) => s.deleteParcel), p = a.parcel
  if (!useParcelRights(a).canDelete) return null
  return (
    <>
      <button className="la-btn la-btn-danger la-btn-sm me-auto" onClick={() => setConfirm(true)}><Trash2 size={13} /> حذف قطعه</button>
      {confirm && (
        <ConfirmDialog
          title="حذف قطعه"
          confirmLabel="حذف قطعه"
          description={<>قطعهٔ <b>{p.code}</b> با مراحل، مالکین و اسناد ثبت‌شده‌اش حذف می‌شود. ریسک/مسئلهٔ منتقل‌شده در ماژول‌های دیگر باقی می‌ماند.</>}
          onClose={() => setConfirm(false)}
          onConfirm={async () => { await del(p.id); setConfirm(false); if (!useLandStore.getState().data?.parcels.some((x) => x.id === p.id)) onGone() }}
        />
      )}
    </>
  )
}

/** Side panel for one parcel — opened by clicking a block on the map, the ribbon or any list. */
export function ParcelDrawer({ a, onClose }: { a: Analysis; onClose: () => void }) {
  const p = a.parcel, rights = useParcelRights(a)
  return (
      <Drawer
        onClose={onClose}
        title={p.kind === 'station' ? <span>{parcelHeading(p)}</span> : <span className="la-km">{fmtKmRange(p.kmStart, p.kmEnd)}</span>}
        badge={<>{a.status !== 'critical' && <StatusBadge status={a.status} payRisk={a.payRisk} />}<LevelBadge level={a.crit.level} score={a.crit.score} assessed={a.assessed} /></>}
        subtitle={`${p.code}${p.title ? ` · ${p.title}` : ''} · ${OWNERSHIP_LABEL[p.ownershipClass]} · ${LAND_TYPE_LABEL[p.landType]}`}
        footer={rights.canDelete ? <DeleteParcel a={a} onGone={onClose} /> : undefined}
      >
        <ApprovalStrip p={p} />
        <ParcelBody a={a} />
      </Drawer>
  )
}
