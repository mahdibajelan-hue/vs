import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Check, ChevronDown, Loader2 } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { faNum } from '../lib/format'
import { MODULE_FA, roleFa } from '../lib/people'
interface Row { user_id: string; person: string; project_id: string; project: string | null; module: string; role: string; expected: string; source: string }

/**
 * «نقش ناهماهنگ با سمت»: module roles that differ from what the person's position gives (usually set by hand in a
 * module, or left from an older position). Each can be put back in line with the position, or all at once; a role
 * set by hand on purpose is simply left as it is.
 */
export function RoleDrift({ onChanged }: { onChanged?: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(() => { void supabase.rpc('um_role_drift').then(({ data, error }) => { if (!error) setRows((data ?? []) as Row[]) }) }, [])
  useEffect(load, [load])
  if (!rows?.length) return null
  const key = (r: Row) => `${r.user_id}|${r.project_id}|${r.module}`
  const fix = async (list: Row[]) => {
    setBusy(list.length > 1 ? 'all' : key(list[0])); setErr(null)
    try {
      for (const r of list) {
        const { error } = await supabase.rpc('um_fix_role_drift', { p_user: r.user_id, p_project: r.project_id, p_module: r.module })
        if (error) throw new Error(error.message)
      }
      load(); onChanged?.()
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(null) }
  }
  return (
    <section className="uc-drift" aria-label="نقش‌های ناهماهنگ با سمت">
      <button type="button" className="uc-drift-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <AlertTriangle size={16} aria-hidden />
        <span><b>{faNum(rows.length)} نقش ماژول با سمت فرد نمی‌خواند</b><small>معمولاً دستی در ماژول تعیین شده یا از سمت قبلی مانده است</small></span>
        <ChevronDown size={16} aria-hidden className={open ? 'is-open' : ''} />
      </button>
      {open && <>
        <ul className="uc-drift-list">{rows.map((r) => (
          <li key={key(r)}>
            <span className="uc-drift-who"><b>{r.person}</b><small>{r.project ?? '—'} · {MODULE_FA[r.module as keyof typeof MODULE_FA] ?? r.module}</small></span>
            <span className="uc-drift-roles"><s>{roleFa(r.role)}</s><span aria-hidden>←</span><b>{roleFa(r.expected)}</b></span>
            <button type="button" className="uc-btn" disabled={busy !== null} onClick={() => void fix([r])}>
              {busy === key(r) ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Check size={14} aria-hidden />} هماهنگ با سمت
            </button>
          </li>
        ))}</ul>
        <div className="uc-drift-foot">
          <small>اگر نقشی عمداً متفاوت تعیین شده، آن را دست نزنید؛ فقط مواردی را هماهنگ کنید که اشتباه مانده‌اند.</small>
          <button type="button" className="uc-btn" disabled={busy !== null} onClick={() => { if (window.confirm(`همهٔ ${faNum(rows.length)} نقش مطابق سمت افراد شود؟`)) void fix(rows) }}>
            {busy === 'all' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Check size={14} aria-hidden />} هماهنگ کردن همه
          </button>
        </div>
        {err && <p className="uc-drift-err" role="alert">{err}</p>}
      </>}
    </section>
  )
}
