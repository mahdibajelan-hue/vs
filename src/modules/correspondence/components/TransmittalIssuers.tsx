import { useCallback, useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { useAuthStore } from '../../../store/useAuthStore'
import { Chip, Section } from '../../finance/components/fn'
import { explainCor } from '../store/useCorStore'

type Side = { head: string[]; people: { id: string; name: string; has_sign: boolean }[]; pool: { id: string; name: string }[] }
const SIDES = [['basic', 'طراحی پایه', 'مدیر پروژهٔ مشاور طراح'], ['detail', 'طراحی تفصیلی', 'مدیر پروژهٔ پیمانکار']] as const
/** who may issue the transmittals of a project: the makers' project manager by position, and the persons the administrator names here */
export function TransmittalIssuers({ projectId }: { projectId: string }) {
  const admin = useAuthStore((s) => !!s.profile?.isAdmin), [x, setX] = useState<Record<'basic' | 'detail', Side> | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const load = useCallback(async () => { const { data, error } = await supabase.rpc('ex_tr_look', { p_project: projectId }); if (error) setErr(explainCor(error.message)); else setX(data as Record<'basic' | 'detail', Side>) }, [projectId])
  useEffect(() => { setX(null); setErr(''); void load() }, [load])
  const save = async (k: 'basic' | 'detail', ids: string[]) => { setBusy(true); setErr(''); const { error } = await supabase.rpc('ex_tr_save', { p_project: projectId, p_stream: k, p_users: ids }); if (error) setErr(explainCor(error.message)); else await load(); setBusy(false) }
  return (
    <Section title="صادرکنندگان ترانسمیتال" hint="فقط این اشخاص ترانسمیتال صادر می‌کنند؛ هر کدام با رمز یک‌بارمصرف خود و با درج امضای خود. فهرست را مدیر سامانه تعیین می‌کند.">
      {!x ? !err && <div className="im-skeleton" style={{ height: 84, borderRadius: 12 }} /> : <ul className="cor-people">{SIDES.map(([k, label, post]) => { const s = x[k], rest = s.pool.filter((p) => !s.people.some((q) => q.id === p.id)); return (
        <li key={k}><span><b>{label}</b><small>{s.head.length ? `${s.head.join('، ')} (${post})` : `${post} در «مدیریت کاربران» تعیین نشده است`}</small></span>
          <span className="cor-chips cor-issuers">{s.people.map((p) => <Chip key={p.id} tone={p.has_sign ? 'good' : 'warn'}>{p.name}{!p.has_sign && ' · بدون نمونه‌امضا'}{admin && <button type="button" disabled={busy} aria-label={`حذف ${p.name}`} onClick={() => void save(k, s.people.filter((q) => q.id !== p.id).map((q) => q.id))}><X size={12} /></button>}</Chip>)}
            {!s.people.length && !s.head.length && <Chip tone="bad">کسی مجاز نیست</Chip>}
            {admin && <select value="" disabled={busy || !rest.length} aria-label={`افزودن صادرکنندهٔ ${label}`} onChange={(e) => { if (e.target.value) void save(k, [...s.people.map((q) => q.id), e.target.value]) }}><option value="">{rest.length ? 'افزودن شخص…' : 'شخص دیگری نیست'}</option>{rest.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}</span></li>) })}</ul>}
      {err && <p className="im-err" role="alert">{err}</p>}
    </Section>
  )
}
