import { useEffect, useState } from 'react'
import { Pencil, Save, X } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { friendlyErrorMessage } from '../../../lib/friendlyError'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { formatJalali } from '../../../lib/jalali'
import { Field, Section, useToast } from './ui'

/**
 * Personnel identity (user_hr_info): the source the missions module reads the applicant's and companions' identity from.
 * Only a system administrator may change it (RLS: is_admin_user()); the person sees their own row read-only.
 */
interface Hr { personnel_code: string; national_id: string; birth_date: string | null; org_unit: string }
const EMPTY: Hr = { personnel_code: '', national_id: '', birth_date: null, org_unit: '' }
const digits = (s: string) => s.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/\D/g, '')

function validNationalId(s: string): boolean {
  if (!/^\d{10}$/.test(s) || /^(\d)\1{9}$/.test(s)) return false
  const sum = [...s.slice(0, 9)].reduce((a, c, i) => a + Number(c) * (10 - i), 0) % 11
  return sum < 2 ? Number(s[9]) === sum : Number(s[9]) === 11 - sum
}

export function PersonnelSection({ userId, canEdit }: { userId: string; canEdit: boolean }) {
  const notify = useToast()
  const [hr, setHr] = useState<Hr>(EMPTY)
  const [form, setForm] = useState<Hr>(EMPTY)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    supabase.from('user_hr_info').select('personnel_code,national_id,birth_date,org_unit').eq('user_id', userId).maybeSingle().then(({ data }) => {
      if (!live) return
      const v = data ? { personnel_code: data.personnel_code ?? '', national_id: data.national_id ?? '', birth_date: data.birth_date ?? null, org_unit: data.org_unit ?? '' } : EMPTY
      setHr(v); setForm(v)
    })
    return () => { live = false }
  }, [userId])

  const nid = digits(form.national_id)
  const nidError = nid && !validNationalId(nid) ? 'کد ملی معتبر نیست (۱۰ رقم با رقم کنترل).' : ''

  const save = async () => {
    if (nidError) return
    setBusy(true)
    const row = { user_id: userId, personnel_code: form.personnel_code.trim(), national_id: nid, birth_date: form.birth_date || null, org_unit: form.org_unit.trim() }
    const { error } = await supabase.from('user_hr_info').upsert(row, { onConflict: 'user_id' })
    setBusy(false)
    if (error) return notify(error.message.includes('personnel_code') ? 'این کد پرسنلی برای کاربر دیگری ثبت شده است.' : friendlyErrorMessage(error), 'bad')
    const v = { personnel_code: row.personnel_code, national_id: row.national_id, birth_date: row.birth_date, org_unit: row.org_unit }
    setHr(v); setForm(v); setEditing(false)
    notify('مشخصات پرسنلی ذخیره شد')
  }

  const row = (label: string, value: string) => (
    <div className="flex items-start justify-between gap-4 py-2.5" style={{ borderBottom: '1px solid var(--uc-line)' }}>
      <dt className="uc-eyebrow shrink-0 pt-0.5" style={{ minWidth: 110 }}>{label}</dt>
      <dd className="m-0 min-w-0 flex-1 text-[13px] font-medium">{value || <span style={{ color: 'var(--uc-muted)' }}>ثبت نشده</span>}</dd>
    </div>
  )

  return (
    <Section
      title="مشخصات پرسنلی"
      hint="در فرم‌های مأموریت و گزارش‌های رسمی به‌صورت خودکار استفاده می‌شود"
      action={canEdit && !editing ? <button className="uc-btn uc-btn-sm" onClick={() => setEditing(true)}><Pencil size={13} /> ویرایش</button> : null}
    >
      {editing ? (
        <div className="uc-rise">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="کد پرسنلی"><input className="uc-input" dir="ltr" style={{ textAlign: 'left' }} value={form.personnel_code} onChange={(e) => setForm({ ...form, personnel_code: e.target.value })} /></Field>
            <Field label="کد ملی" error={nidError}><input className="uc-input" dir="ltr" inputMode="numeric" maxLength={10} style={{ textAlign: 'left' }} value={form.national_id} onChange={(e) => setForm({ ...form, national_id: digits(e.target.value) })} /></Field>
            <Field label="تاریخ تولد"><JalaliDateInput value={form.birth_date ?? ''} onChange={(v) => setForm({ ...form, birth_date: v || null })} /></Field>
            <Field label="واحد سازمانی"><input className="uc-input" value={form.org_unit} onChange={(e) => setForm({ ...form, org_unit: e.target.value })} /></Field>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button className="uc-btn" disabled={busy} onClick={() => { setForm(hr); setEditing(false) }}><X size={14} /> انصراف</button>
            <button className="uc-btn uc-btn-primary" disabled={busy || !!nidError} onClick={save}><Save size={14} /> {busy ? 'در حال ذخیره…' : 'ذخیره'}</button>
          </div>
        </div>
      ) : (
        <dl className="m-0">
          {row('کد پرسنلی', hr.personnel_code)}
          {row('کد ملی', hr.national_id)}
          {row('تاریخ تولد', hr.birth_date ? formatJalali(hr.birth_date) : '')}
          {row('واحد سازمانی', hr.org_unit)}
        </dl>
      )}
    </Section>
  )
}
