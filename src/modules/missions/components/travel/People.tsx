import { useState } from 'react'
import { BadgeCheck, Pencil, Plus, Trash2, UserPlus, UserRound, X } from 'lucide-react'
import { JalaliDateInput } from '../../platform'
import { faNum, shamsi, todayIso } from '../../lib/fa'
import { checkParticipant, cleanDigits, type Participant, type ParticipantProblem } from '../../lib/travel'
import { addCompanion, removeCompanion, updateCompanion } from '../../repo/travelRepo'
import { useTravelStore } from '../../store/useTravelStore'
import { useMissionStore } from '../../store/useMissionStore'
import { Avatar, Field, Pill } from '../ui'

/** Identity read from the user centre: shown, never typed in the mission form. */
export function IdentityCard({ p, title = 'مشخصات متقاضی' }: { p: Pick<Participant, 'fullName' | 'personnelCode' | 'nationalId' | 'birthDate' | 'phone' | 'position' | 'orgUnit'>; title?: string }) {
  const missing = !p.personnelCode || !p.nationalId
  return (
    <div className="ms-card-flat p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-[13px] font-extrabold"><UserRound size={15} aria-hidden /> {title}</p>
        <Pill tone={missing ? 'warn' : 'good'}>{missing ? 'مشخصات پرسنلی ناقص است' : <><BadgeCheck size={12} aria-hidden /> از مدیریت کاربران</>}</Pill>
      </div>
      <dl className="grid gap-x-6 gap-y-2 text-[12.5px] sm:grid-cols-3">
        {([['نام و نام خانوادگی', p.fullName], ['کد پرسنلی', p.personnelCode], ['کد ملی', p.nationalId], ['تاریخ تولد', p.birthDate ? shamsi(p.birthDate) : ''], ['سمت', p.position], ['واحد سازمانی', p.orgUnit], ['شمارهٔ تماس', p.phone]] as [string, string][]).map(([k, v]) => (
          <div key={k}><dt className="ms-muted text-[11px] font-bold">{k}</dt><dd className="font-bold" dir="auto">{v ? faNum(v) : <span className="ms-muted font-normal">ثبت نشده</span>}</dd></div>
        ))}
      </dl>
      <p className="ms-muted mt-3 text-[11px] leading-6">این اطلاعات از «مدیریت کاربران» خوانده می‌شود و در این فرم قابل ویرایش نیست. برای اصلاح به مدیر سامانه اطلاع دهید.</p>
    </div>
  )
}

type Manual = { fullName: string; personnelCode: string; nationalId: string; birthDate: string | null; phone: string; position: string; orgUnit: string }
const EMPTY: Manual = { fullName: '', personnelCode: '', nationalId: '', birthDate: null, phone: '', position: '', orgUnit: '' }

/** Companions: a colleague with a Farin account (identity read live) or a person typed by hand (validated). */
export function CompanionsEditor({ missionId, participants, canEdit }: { missionId: string; participants: Participant[]; canEdit: boolean }) {
  const people = useMissionStore((s) => s.people)
  const run = useTravelStore((s) => s.run)
  const [pick, setPick] = useState('')
  const [form, setForm] = useState<Manual | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const [problems, setProblems] = useState<ParticipantProblem[]>([])
  const [busy, setBusy] = useState(false)
  const companions = participants.filter((p) => p.role === 'companion')
  const taken = new Set(participants.map((p) => p.userId).filter(Boolean))
  const nextSort = Math.max(0, ...participants.map((p) => p.sort)) + 1

  async function addAccount() {
    if (!pick) return
    setBusy(true)
    if (await run(() => addCompanion(missionId, { userId: pick, sort: nextSort }))) setPick('')
    setBusy(false)
  }
  async function saveManual() {
    if (!form) return
    const p = { ...form, nationalId: cleanDigits(form.nationalId), phone: cleanDigits(form.phone) }
    const errs = checkParticipant({ userId: null, ...p }, todayIso())
    setProblems(errs)
    if (errs.length) return
    setBusy(true)
    const ok = await run(() => (editId ? updateCompanion(editId, p) : addCompanion(missionId, { userId: null, ...p, sort: nextSort })))
    setBusy(false)
    if (ok) { setForm(null); setEditId(null) }
  }
  const err = (f: ParticipantProblem['field']) => problems.find((x) => x.field === f)?.text

  return (
    <div className="flex flex-col gap-3">
      {companions.length === 0 ? (
        <p className="ms-muted text-[12.5px] leading-7">همراهی ثبت نشده است. اگر همکار یا فرد دیگری با شما سفر می‌کند، اینجا اضافه کنید تا بلیت و اقلام هزینهٔ او هم محاسبه شود.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {companions.map((c) => (
            <li key={c.id} className="ms-card-flat flex flex-wrap items-center gap-3 p-3">
              <Avatar name={c.fullName || '؟'} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 text-[13px] font-bold">{c.fullName || '—'} {c.userId ? <Pill tone="good">کاربر سامانه</Pill> : <Pill>ثبت دستی</Pill>}</span>
                <span className="ms-muted block text-[11px] leading-6">
                  {[c.position, c.personnelCode && `کد پرسنلی ${faNum(c.personnelCode)}`, c.nationalId && `کد ملی ${faNum(c.nationalId)}`, c.phone && faNum(c.phone)].filter(Boolean).join(' · ') || 'مشخصات پرسنلی در مدیریت کاربران ثبت نشده است'}
                </span>
              </span>
              {canEdit && (
                <span className="flex gap-1">
                  {!c.userId && <button className="ms-btn ms-btn-ghost ms-btn-sm" aria-label={`ویرایش ${c.fullName}`} onClick={() => { setEditId(c.id); setProblems([]); setForm({ fullName: c.fullName, personnelCode: c.personnelCode, nationalId: c.nationalId, birthDate: c.birthDate, phone: c.phone, position: c.position, orgUnit: c.orgUnit }) }}><Pencil size={14} aria-hidden /></button>}
                  <button className="ms-btn ms-btn-ghost ms-btn-sm" aria-label={`حذف ${c.fullName}`} disabled={busy} onClick={() => run(() => removeCompanion(c.id))}><Trash2 size={14} aria-hidden /></button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && !form && (
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          <Field label="همکار دارای حساب کاربری">
            <select className="ms-select" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">انتخاب از فهرست کاربران…</option>
              {people.filter((p) => !taken.has(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}{p.position ? ` — ${p.position}` : ''}</option>)}
            </select>
          </Field>
          <button className="ms-btn" disabled={!pick || busy} onClick={addAccount}><UserPlus size={14} aria-hidden /> افزودن</button>
          <button className="ms-btn ms-btn-ghost" onClick={() => { setEditId(null); setProblems([]); setForm({ ...EMPTY }) }}><Plus size={14} aria-hidden /> همراه بدون حساب</button>
        </div>
      )}

      {canEdit && form && (
        <div className="ms-card-flat p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[13px] font-extrabold">{editId ? 'ویرایش همراه' : 'همراه بدون حساب کاربری'}</p>
            <button className="ms-btn ms-btn-ghost ms-btn-sm" aria-label="بستن" onClick={() => { setForm(null); setEditId(null) }}><X size={14} aria-hidden /></button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="نام و نام خانوادگی *" hint={err('fullName')}><input className="ms-input" aria-invalid={!!err('fullName') || undefined} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
            <Field label="کد ملی *" hint={err('nationalId')}><input className="ms-input" dir="ltr" inputMode="numeric" maxLength={10} aria-invalid={!!err('nationalId') || undefined} value={form.nationalId} onChange={(e) => setForm({ ...form, nationalId: cleanDigits(e.target.value) })} /></Field>
            <Field label="تاریخ تولد *" hint={err('birthDate')}><JalaliDateInput value={form.birthDate ?? ''} onChange={(v) => setForm({ ...form, birthDate: v || null })} /></Field>
            <Field label="شمارهٔ تماس *" hint={err('phone')}><input className="ms-input" dir="ltr" inputMode="tel" aria-invalid={!!err('phone') || undefined} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="09121234567" /></Field>
            <Field label="کد پرسنلی (در صورت وجود)"><input className="ms-input" dir="ltr" value={form.personnelCode} onChange={(e) => setForm({ ...form, personnelCode: e.target.value })} /></Field>
            <Field label="سمت"><input className="ms-input" value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} /></Field>
            <Field label="واحد سازمانی / شرکت" className="sm:col-span-2"><input className="ms-input" value={form.orgUnit} onChange={(e) => setForm({ ...form, orgUnit: e.target.value })} /></Field>
          </div>
          {problems.length > 0 && <p role="alert" className="mt-3 text-[12px] leading-7" style={{ color: 'var(--ms-bad)' }}>{problems.map((p) => p.text).join(' ')}</p>}
          <div className="mt-3 flex justify-end"><button className="ms-btn ms-btn-primary" disabled={busy} onClick={saveManual}>{editId ? 'ذخیرهٔ تغییرات' : 'افزودن همراه'}</button></div>
        </div>
      )}
    </div>
  )
}
