import { useState } from 'react'
import { Check, Loader2, Printer, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { deepLink } from '../../lib/openRecord'
import type { Offer } from './lib/own'
import { useAssistant } from './store'

/** what waits for the person's yes: nothing is written before the button is pressed, and then with the person's own rights */
export function Offers({ offer: o, q }: { offer: Offer; q: string }) {
  const [state, setState] = useState<'' | 'busy' | 'done' | 'bad' | 'no'>('')
  const run = async (f: () => Promise<boolean>) => { if (state === 'busy') return; setState('busy'); setState(await f().catch(() => false) ? 'done' : 'bad') }
  if (o.kind === 'report') return <div className="fa-chips"><button type="button" className="is-main" disabled={state === 'busy'} onClick={() => void run(async () => (await import('./lib/onePage')).printPage(o.page))}><Printer size={14} aria-hidden />باز کردن برای چاپ</button>{state === 'bad' && <span className="fa-err" role="alert">پنجرهٔ چاپ باز نشد؛ اجازهٔ پنجرهٔ بازشو را به مرورگر بدهید.</span>}</div>
  if (o.kind === 'draft' && o.draft.kind !== 'action') return <div className="fa-chips"><button type="button" className="is-main" onClick={() => { if (window.matchMedia('(max-width: 767px)').matches) useAssistant.getState().setOpen(false); deepLink({ module: o.draft.kind === 'risk' ? 'risk' : 'issues', recordId: '', draft: { title: o.draft.title.slice(0, 120), description: o.draft.title, owner: o.draft.owner, due: o.draft.due, level: o.draft.level }, masterProjectId: o.projectId }) }}>باز کردن فرم ثبت {o.draft.kind === 'risk' ? 'ریسک' : 'مسئله'}</button></div>
  if (state === 'done') return <p className="fa-done" role="status"><Check size={15} aria-hidden />ثبت شد.{o.kind === 'watch' ? ' با «دیده‌بان‌های من» نتیجه را بپرسید.' : ' در اقدام‌های پروژه دیده می‌شود.'}</p>
  if (state === 'no') return <p className="fa-notes" role="status">ثبت نشد.</p>
  const save = async () => {
    if (o.kind === 'watch') return !(await supabase.from('asst_watches').insert({ ...o.row, said: q.slice(0, 290) })).error
    if (o.kind !== 'draft') return false
    const [{ rastaActionToRow }, { useAuthStore }] = await Promise.all([import('../reporting/lib/reportingData'), import('../../store/useAuthStore')])
    const { error } = await supabase.from('rasta_actions').insert({ ...rastaActionToRow(o.projectId, { title: o.draft.title, ...(o.draft.due ? { dueDate: o.draft.due } : {}), priority: 'medium', source: 'management_report' }), created_by: useAuthStore.getState().profile?.id ?? null })
    return !error
  }
  return <div className="fa-chips">
    <button type="button" className="is-main" disabled={state === 'busy'} onClick={() => void run(save)}>{state === 'busy' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Check size={14} aria-hidden />}ثبت شود</button>
    <button type="button" disabled={state === 'busy'} onClick={() => setState('no')}>نه</button>
    {state === 'bad' && <span className="fa-err" role="alert">ثبت نشد؛ شاید اجازهٔ ثبت در این پروژه را نداشته باشید.</span>}
  </div>
}

/** was this watch of use, and its removal */
export function WatchTools({ id }: { id: string }) {
  const [said, setSaid] = useState<'' | 'useful' | 'useless' | 'gone' | 'bad'>(''), [sure, setSure] = useState(false)
  const rate = async (k: 'useful' | 'useless') => { const { data } = await supabase.from('asst_watches').select(k).eq('id', id).maybeSingle(), n = Number((data as Record<string, number> | null)?.[k] ?? 0); const { error } = await supabase.from('asst_watches').update({ [k]: n + 1 }).eq('id', id); setSaid(error ? 'bad' : k) }
  if (said === 'gone') return <small role="status">برداشته شد</small>
  return <span className="fa-watch">
    {said === 'bad' && <small className="fa-err" role="alert">ذخیره نشد</small>}
    {said === 'useful' || said === 'useless' ? <small role="status">{said === 'useful' ? 'خوب است، نگه می‌دارم' : 'اگر به کار نمی‌آید بردارید'}</small> : <><button type="button" className="fa-src" aria-label="مفید بود" title="مفید بود" onClick={() => void rate('useful')}><ThumbsUp size={14} aria-hidden /></button><button type="button" className="fa-src" aria-label="مفید نبود" title="مفید نبود" onClick={() => void rate('useless')}><ThumbsDown size={14} aria-hidden /></button></>}
    {sure ? <button type="button" className="fa-src" onClick={async () => { const { error } = await supabase.from('asst_watches').delete().eq('id', id); setSaid(error ? 'bad' : 'gone') }}>برداشته شود</button> : <button type="button" className="fa-src" aria-label="برداشتن دیده‌بان" title="برداشتن دیده‌بان" onClick={() => setSure(true)}><Trash2 size={14} aria-hidden /></button>}
  </span>
}
