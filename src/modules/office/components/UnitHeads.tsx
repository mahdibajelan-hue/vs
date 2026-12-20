import { useEffect, useState } from 'react'
import { Building2, Loader2, X } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { useOfficeStore } from '../store/useOfficeStore'
import { PersonPick } from './PersonPick'
import { Field, Note } from './ui'

/** units the executive usually names; any other name may be typed */
const UNIT_HINTS = ['امور مالی', 'امور پیمان‌ها', 'امور حقوقی', 'مدیریت پروژه', 'مهندسی', 'تأمین کالا', 'HSE', 'تحصیل اراضی', 'برنامه‌ریزی و کنترل پروژه', 'اداری و منابع انسانی']
interface Row { user_id: string; unit: string; name: string }

/**
 * «مسئولان واحدها»: the people (finance, contracts, legal, project managers, …) who set up their own meetings in
 * «جلسات من» — calendar, invitations by Bale and SMS — and write minutes. Their minutes are filed under their unit for
 * the executive. Named by the executive or a system admin; others see the list only.
 */
export function UnitHeads() {
  const st = useOfficeStore()
  const boss = st.role === 'executive' || st.role === 'admin'
  const [rows, setRows] = useState<Row[] | null>(null)
  const [pick, setPick] = useState<{ id: string | null; unit: string }>({ id: null, unit: '' })
  const [busy, setBusy] = useState(false)
  const [ok, setOk] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = async () => {
    const { data } = await supabase.from('ofc_units').select('user_id, unit')
    setRows(((data ?? []) as { user_id: string; unit: string }[]).map((r) => ({ ...r, name: st.directory.find((d) => d.user_id === r.user_id)?.name ?? '—' })).sort((a, b) => a.unit.localeCompare(b.unit, 'fa') || a.name.localeCompare(b.name, 'fa')))
  }
  useEffect(() => { void load() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [st.directory])
  const act = async (fn: () => PromiseLike<{ error: { message: string } | null }>, done: string) => {
    setBusy(true); setOk(null); setErr(null)
    const { error } = await fn()
    if (error) setErr(error.message.replace(/^.*?ERROR:\s*/, '')); else { setOk(done); setPick({ id: null, unit: '' }); await load() }
    setBusy(false)
  }

  return (
    <section className="ofc-card">
      <div className="ofc-card-head"><b><Building2 size={16} aria-hidden /> مسئولان واحدها</b><small>{rows ? `${rows.length.toLocaleString('fa-IR')} نفر` : ''}</small></div>
      <p className="ofc-hint">این افراد «جلسات من» (تقویم جلسات خودشان و ارسال دعوت‌نامه با بله و پیامک) و ثبت صورت‌جلسه را دارند. صورت‌جلسه‌هایشان با نام واحدشان برای مجری طرح دسته‌بندی می‌شود. دیگران فقط صورت‌جلسه‌هایی را می‌بینند و امضا می‌کنند که در آن حاضرند.</p>
      {rows === null ? <p className="ofc-hint"><Loader2 size={14} className="animate-spin" /> در حال خواندن…</p>
        : rows.length === 0 ? <p className="ofc-hint">هنوز کسی تعیین نشده است.</p>
        : <ul className="ofc-units">{rows.map((r) => (
            <li key={r.user_id}><b>{r.name}</b><span>{r.unit}</span>
              {boss && <button type="button" className="ofc-x" disabled={busy} aria-label={`برداشتن ${r.name}`} onClick={() => void act(() => supabase.rpc('ofc_unit_remove', { p_user: r.user_id }), `${r.name} از فهرست برداشته شد`)}><X size={14} /></button>}
            </li>))}</ul>}
      {boss ? (
        <div className="ofc-form">
          <Field label="فرد"><PersonPick label="مسئول واحد" value={pick.id} onChange={(id) => setPick((p) => ({ ...p, id }))} /></Field>
          <Field label="واحد" hint="از فهرست بردارید یا نام واحد را بنویسید">
            <input className="ofc-input" list="ofc-unit-hints" value={pick.unit} maxLength={80} onChange={(e) => setPick((p) => ({ ...p, unit: e.target.value }))} placeholder="مثلاً امور مالی" />
            <datalist id="ofc-unit-hints">{UNIT_HINTS.map((u) => <option key={u} value={u} />)}</datalist>
          </Field>
          <div className="ofc-row is-wide">
            <button type="button" className="ofc-btn is-primary" disabled={busy || !pick.id || pick.unit.trim().length < 2}
              onClick={() => void act(() => supabase.rpc('ofc_unit_set', { p_user: pick.id, p_unit: pick.unit.trim() }), 'مسئول واحد ثبت شد')}>
              {busy && <Loader2 size={14} className="animate-spin" />} افزودن / تغییر واحد
            </button>
          </div>
        </div>
      ) : <p className="ofc-hint">تعیین مسئولان واحدها با مجری طرح یا مدیر سامانه است.</p>}
      <Note ok={ok} err={err} />
    </section>
  )
}
