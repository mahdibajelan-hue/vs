import { useEffect, useState } from 'react'
import { BadgeCheck, Loader2, PenLine, ShieldAlert } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { DOC_CLASS, enroll } from '../../../lib/esign'

/**
 * «امضای الکترونیکی من»: activation by the person (identity on file, a proven way of reaching them, and the commitment to
 * keep their sign-in and second-step factors to themselves), its state, and the classes of documents they may sign.
 */
export function MyEsign() {
  const [st, setSt] = useState<{ e: { status: string; activated_at: string; reason: string | null } | null; a: string[]; text: string } | null>(null)
  const [ok, setOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const load = async () => {
    const { data: u } = await supabase.auth.getUser()
    const id = u.user?.id
    if (!id) return
    const [e, a, s] = await Promise.all([
      supabase.from('esg_enrollment').select('status, activated_at, reason').eq('user_id', id).maybeSingle(),
      supabase.from('esg_authority').select('doc_class').eq('user_id', id).is('revoked_at', null),
      supabase.rpc('esg_commitment_text'),
    ])
    if (e.error && /esg_enrollment/.test(e.error.message)) { setSt(null); return } // the server has no trust center yet
    setSt({ e: e.data as { status: string; activated_at: string; reason: string | null } | null, a: ((a.data ?? []) as { doc_class: string }[]).map((x) => x.doc_class), text: (s.data as string) ?? '' })
  }
  useEffect(() => { void load() }, [])
  if (!st) return null
  const go = async () => { setBusy(true); setErr(''); try { await enroll(); await load() } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) } }
  const active = st.e?.status === 'active'
  return (
    <section className="mye">
      <h3><PenLine size={16} aria-hidden /> امضای الکترونیکی من</h3>
      {active ? (
        <p className="mye-state is-ok"><BadgeCheck size={16} aria-hidden /> فعال از {new Date(st.e!.activated_at).toLocaleDateString('fa-IR')}{st.a.length ? ` · اختیار امضای اسناد ${st.a.map((c) => DOC_CLASS[c] ?? c).join('، ')}` : ''}</p>
      ) : st.e ? (
        <p className="mye-state is-bad"><ShieldAlert size={16} aria-hidden /> {st.e.status === 'suspended' ? 'تعلیق شده' : 'ابطال شده'}{st.e.reason ? ` — ${st.e.reason}` : ''}. برای فعال‌سازی دوباره با مدیر سامانه تماس بگیرید.</p>
      ) : (
        <>
          <p className="mye-hint">با فعال‌سازی، امضاهای شما در فرین به حساب و عوامل احراز هویت خود شما بسته می‌شود. برای اسناد مالی فعال‌سازی لازم است.</p>
          <blockquote className="mye-text">{st.text}</blockquote>
          <label className="mye-ok"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> متن تعهد را خواندم و می‌پذیرم.</label>
          <button type="button" className="mye-btn" disabled={!ok || busy} onClick={() => void go()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <PenLine size={15} aria-hidden />} فعال‌سازی امضای الکترونیکی</button>
        </>
      )}
      {err && <p className="mye-err" role="alert">{err}</p>}
    </section>
  )
}
