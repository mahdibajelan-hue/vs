import { useEffect, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { baleState } from '../../lib/account'
import { useProfileModal } from '../../store/useProfileModal'

/**
 * In a module, where linking Bale used to be: whether the person is linked to «ندا», and a button to the profile, where
 * the one link of all of Farin is made. `compact`: a one-line reminder shown only while not linked.
 */
export function NedaPointer({ compact, what }: { compact?: boolean; what?: string }) {
  const show = useProfileModal((s) => s.show)
  const [linked, setLinked] = useState<boolean | null>(null)
  useEffect(() => { void baleState().then((s) => setLinked(s.configured ? s.linked : null)) }, [])
  if (linked === null || (compact && linked)) return null
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2.5 text-[12.5px] leading-6" style={{ borderColor: 'var(--border-soft)' }}>
      <MessageCircle size={16} className="shrink-0" style={{ color: linked ? '#16a34a' : 'var(--color-brand-400, #38bdf8)' }} aria-hidden />
      <span className="min-w-0 flex-1">
        {linked ? <>حساب بلهٔ شما به ربات «ندا» وصل است{what ? `؛ ${what} همان‌جا به شما می‌رسد` : ''}.</>
          : <>برای دریافت {what ?? 'پیام‌های فرین'} در <b>بله</b>، یک بار از «پروفایل من» به ربات «ندا» وصل شوید.</>}
      </span>
      <button type="button" className="rounded-lg border px-3 py-1.5 text-[12px] font-bold transition-colors hover:bg-white/5" style={{ borderColor: 'var(--border-soft)' }} onClick={() => show('neda')}>
        {linked ? 'مدیریت اتصال' : 'اتصال به ندا'}
      </button>
    </div>
  )
}
