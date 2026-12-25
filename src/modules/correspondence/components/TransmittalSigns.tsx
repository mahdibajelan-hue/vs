import { useCallback, useEffect, useState } from 'react'
import { PenLine, ShieldCheck } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { friendlyErrorMessage } from '../../../lib/friendlyError'
import { tehranDateTime } from '../../../lib/today'
import { useAuthStore } from '../../../store/useAuthStore'
import { METHOD_FA, isPicture, type PaperSign } from '../lib/signBoxes'
import type { CorLetter } from '../types'

/** who issued a transmittal and who received it, with their signatures; the issuer of one from before puts his own on it here */
export function TransmittalSigns({ letter: l }: { letter: CorLetter }) {
  const me = useAuthStore((s) => s.profile?.id), [signs, setSigns] = useState<(PaperSign & { user_id: string })[] | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const load = useCallback(async () => { const { data } = await supabase.rpc('cor_letter_signs', { p_id: l.id }); setSigns(Array.isArray(data) ? data as (PaperSign & { user_id: string })[] : []) }, [l.id])
  useEffect(() => { setSigns(null); void load() }, [load])
  if (!signs) return <div className="im-skeleton" style={{ height: 104, borderRadius: 12 }} />
  const sign = async () => { setBusy(true); setErr(''); const { error } = await supabase.rpc(l.sourceModule === 'dd_transmittal' ? 'ex_dd_sign_mine' : 'ex_bd_sign_mine', { p_kind: 'tr_issue', p_ref: l.sourceId }); setBusy(false); if (error) setErr(friendlyErrorMessage(error)); else await load() }
  const box = (kind: 'tr_issue' | 'tr_receive', head: string, name: string) => {
    const x = signs.find((q) => q.kind === kind), pic = isPicture(x?.image)
    return <div className={pic ? '' : 'is-bare'}><small>{head}</small>
      <span className="cor-sign-pic">{pic ? <img src={x!.image!} alt={`امضای ${x!.name}`} /> : <i>{x ? 'بدون نمونه‌امضا' : kind === 'tr_issue' ? 'امضا درج نشده' : 'هنوز دریافت نشده'}</i>}</span>
      <b>{x?.name || name || '—'}</b>{x?.title && <span>{x.title}</span>}
      {x && <span className="cor-sign-at">{x.method && <ShieldCheck size={12} aria-hidden />}{tehranDateTime(x.at)}{x.method && METHOD_FA[x.method] && ` · ${METHOD_FA[x.method]}`}</span>}
      {kind === 'tr_issue' && !pic && l.createdBy === me && l.status !== 'void' && <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => void sign()}><PenLine size={13} /> درج امضای من</button>}</div>
  }
  return <section className="cor-sec"><h3>امضاها</h3><div className="cor-signs">{box('tr_issue', 'صادرکننده', l.fromName)}{box('tr_receive', 'دریافت‌کننده', '')}</div>{err && <p className="im-err" role="alert">{err}</p>}</section>
}
