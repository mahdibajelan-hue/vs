import { useEffect, useState } from 'react'
import { Hash } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { useExecutionStore } from '../execution/store/useExecutionStore'
import { T } from './words'

interface Next { tag: string; code: string; auto: string }
/** the next transmittal number of the project, as the database will give it */
export function useNextCode(projectId: string, seen: unknown = 0): Next | null {
  const [n, setN] = useState<Next | null>(null)
  useEffect(() => { let live = true; void supabase.rpc(T('ex_bd_next_code'), { p_project: projectId }).then(({ data }) => { if (live) setN(data as Next | null) }); return () => { live = false } }, [projectId, seen])
  return n
}
/** the project's part of the numbers: made from its name, or the short name the project settings give; both registers use the same */
export function TagCard({ projectId, can }: { projectId: string; can: boolean }) {
  const ex = useExecutionStore(), saved = ex.settings(projectId).trPrefix ?? '', [v, setV] = useState(saved), [msg, setMsg] = useState(''), next = useNextCode(projectId, saved)
  const tag = v.trim().toUpperCase(), ok = !tag || /^[A-Z0-9][A-Z0-9-]{0,22}[A-Z0-9]$/.test(tag)
  if (!next) return null
  return (
    <section className="im-card bd-form">
      <h2 style={{ fontSize: 16, fontWeight: 900, margin: 0 }}><Hash size={16} aria-hidden style={{ display: 'inline', verticalAlign: -3 }} /> شمارهٔ ترانسمیتال</h2>
      <p className="im-helper" style={{ margin: 0 }}>شماره خودکار ساخته می‌شود: نام کوتاه پروژه و سپس شمارهٔ سری پشت سر هم. ترانسمیتال بعدی: <b dir="ltr" style={{ unicodeBidi: 'isolate' }}>{next.code}</b></p>
      <div className="bd-row"><label className="ex-lab" style={{ display: 'grid', gap: 4 }}>نام کوتاه پروژه (لاتین)<input dir="ltr" value={v} disabled={!can} maxLength={24} placeholder={next.auto} onChange={(e) => { setV(e.target.value.toUpperCase().replace(/[\s_/]+/g, '-')); setMsg('') }} style={{ width: 240 }} /></label>
        {can && <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={!ok || tag === saved} onClick={() => void ex.saveSettings(projectId, { trPrefix: tag }).then((r) => setMsg(r ? 'ذخیره شد؛ شمارهٔ ترانسمیتال‌های قبلی تغییر نمی‌کند.' : 'ذخیره نشد.'))}>ذخیره</button>}</div>
      <p className={ok ? 'im-helper' : 'ex-bad'} style={{ margin: 0 }}>{msg || (ok ? 'اگر خالی بماند، نام کوتاه از کد یا نام رسمی پروژه ساخته می‌شود.' : 'فقط حروف لاتین، عدد و خط تیره، از ۲ تا ۲۴ نویسه.')}</p>
    </section>)
}
