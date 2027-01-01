import { useCallback, useEffect, useState } from 'react'
import { Eye, UserPlus } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { friendlyErrorMessage } from '../../../lib/friendlyError'
import { useAuthStore } from '../../../store/useAuthStore'
import { useSupervisionStore } from '../store/useSupervisionStore'
import { Flash } from './common'

interface Row { user_id: string; full_name: string; title: string; sees_all: boolean; reason: string; choice: 'own' | 'all' | null; is_person: boolean }

/** چه کسی همه را می‌بیند — for the system admin: per person, only their own attendance or everybody's (sv_access) */
export function WhoSeesCard() {
  const admin = !!useAuthStore((s) => s.profile?.isAdmin)
  const projectId = useSupervisionStore((s) => s.projectId)
  const load = useSupervisionStore((s) => s.load)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const read = useCallback(async () => {
    if (!projectId || !admin) return
    const { data, error } = await supabase.rpc('sv_access_list', { p_project: projectId })
    if (error) setMsg({ ok: false, text: friendlyErrorMessage(error) }); else setRows((data ?? []) as Row[])
  }, [projectId, admin])
  useEffect(() => { setRows(null); void read() }, [read])
  if (!admin || !projectId) return null

  const set = async (r: Row, scope: Row['choice'], person = false) => {
    setBusy(r.user_id); setMsg(null)
    const { error } = await supabase.rpc('sv_access_set', { p_project: projectId, p_user: r.user_id, p_scope: scope, p_person: person })
    if (error) setMsg({ ok: false, text: friendlyErrorMessage(error) })
    else {
      setMsg({ ok: true, text: person ? `«${r.full_name}» به فهرست حضور این پروژه اضافه شد و ورود و خروج خودش را ثبت می‌کند.` : `دسترسی «${r.full_name}» ذخیره شد؛ از ورود بعدی او به ماژول اعمال می‌شود.` })
      await read(); if (person) void load(projectId)
    }
    setBusy('')
  }
  return (
    <div className="im-card">
      <h2 style={{ fontSize: 16, fontWeight: 900, margin: '0 0 6px' }}><Eye size={17} style={{ display: 'inline', verticalAlign: -3 }} /> چه کسی حضور همه را می‌بیند؟</h2>
      <p className="sv-note" style={{ margin: '0 0 12px', lineHeight: 1.9 }}>با «فقط خودش»، شخص فقط ورود و خروج، کارکرد و وعده‌های خودش را در این پروژه می‌بیند، حتی اگر مجوز بیشتری داشته باشد. مدیر سامانه همیشه همه را می‌بیند.</p>
      <Flash msg={msg} />
      {!rows ? <div className="im-skeleton" style={{ height: 90 }} /> : !rows.length ? <p className="sv-note">این ماژول برای کس دیگری باز نیست.</p> : (
        <div className="im-table-wrap"><table className="im-table">
          <thead><tr><th>نام</th><th>اکنون می‌بیند</th><th>انتخاب شما</th><th>حضور خودش</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.user_id}>
              <td><b>{r.full_name}</b>{r.title && <div className="sv-note" style={{ fontSize: 11 }}>{r.title}</div>}</td>
              <td>{r.sees_all ? <><b className="sv-warn">همه را</b><div className="sv-note" style={{ fontSize: 11 }}>{r.reason}</div></> : 'فقط خودش را'}</td>
              <td><select data-entry value={r.choice ?? ''} disabled={!!busy} aria-label={`دسترسی ${r.full_name}`} onChange={(e) => void set(r, (e.target.value || null) as Row['choice'])}><option value="">طبق سمت و مجوز</option><option value="own">فقط خودش</option><option value="all">همه</option></select></td>
              <td>{r.is_person ? 'ثبت می‌شود' : <button className="im-btn im-btn-ghost im-btn-sm" disabled={!!busy} onClick={() => void set(r, r.choice ?? 'own', true)}><UserPlus size={14} aria-hidden /> افزودن به فهرست حضور</button>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  )
}
