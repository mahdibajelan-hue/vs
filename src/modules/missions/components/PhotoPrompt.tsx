import { useRef, useState } from 'react'
import { Camera, ImageUp, Loader2, X } from 'lucide-react'
import { prepareAvatar, supabase, useAuthStore } from '../platform'
import { MsModal } from './MsModal'

const SEEN = 'ms-photo-asked'
const LATER = 'ms-photo-later'
// storage can be missing or throw (private mode, blocked site data): the reminder then simply shows again
const read = (s: () => Storage, k: string) => { try { return s().getItem(k) } catch { return null } }
const write = (s: () => Storage, k: string) => { try { s().setItem(k, '1') } catch { /* private mode */ } }
const LOCAL = () => localStorage, SESSION = () => sessionStorage

/**
 * Until the signed-in user has a profile photo: the first visit asks in a dialog, every later visit shows a slim
 * reminder (hidden only for the rest of the browser session by «بعداً»). The photo is the same one the whole system
 * uses (profiles.avatar_url, bucket «avatars»), so it appears in the mission list and everywhere else.
 */
export function PhotoPrompt() {
  const profile = useAuthStore((s) => s.profile)
  const refreshProfile = useAuthStore((s) => s.refreshProfile)
  const input = useRef<HTMLInputElement>(null)
  const [dialog, setDialog] = useState(() => !read(LOCAL, SEEN))
  const [later, setLater] = useState(() => !!read(SESSION, LATER))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!profile || profile.avatarUrl) return null

  async function pick(file: File) {
    if (!file.type.startsWith('image/')) { setError('فقط فایل تصویر مجاز است.'); return }
    setBusy(true); setError('')
    try {
      let body: Blob = file
      try { body = await prepareAvatar(file) } catch { /* undecodable here: upload the original */ }
      const processed = body !== file
      const path = `${profile!.id}/avatar.${processed ? 'jpg' : file.name.split('.').pop() ?? 'jpg'}`
      const up = await supabase.storage.from('avatars').upload(path, body, { upsert: true, contentType: processed ? 'image/jpeg' : file.type })
      if (up.error) throw new Error(up.error.message)
      const url = `${supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl}?t=${Date.now()}`
      const { error: e } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', profile!.id)
      if (e) throw new Error(e.message)
      await refreshProfile()
      write(LOCAL, SEEN)
      setDialog(false)
    } catch (e) {
      setError(`بارگذاری انجام نشد: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const picker = <input ref={input} type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void pick(f) }} />
  const close = () => { write(LOCAL, SEEN); setDialog(false) }

  if (dialog) {
    return (
      <MsModal title="عکس پروفایل خود را بارگذاری کنید" subtitle="یک بار، برای همهٔ سامانه" onClose={close} width="max-w-md">
        <div className="flex flex-col items-center gap-4 py-2 text-center">
          <span className="inline-flex h-16 w-16 items-center justify-center rounded-full" style={{ background: 'var(--ms-accent-soft)', color: 'var(--ms-accent)' }}><Camera size={28} aria-hidden /></span>
          <p className="ms-ink2 text-[13px] leading-7">عکس شما کنار مأموریت‌ها، تأییدها و کارتابل همکاران نمایش داده می‌شود تا درخواست‌ها سریع‌تر شناخته شوند. یک عکس چهره با زمینهٔ روشن کافی است؛ خودکار مربعی و کوچک می‌شود.</p>
          {error && <p role="alert" className="text-[12px]" style={{ color: 'var(--ms-bad)' }}>{error}</p>}
          <div className="flex flex-wrap justify-center gap-2">
            <button className="ms-btn ms-btn-primary" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <ImageUp size={15} aria-hidden />} انتخاب عکس</button>
            <button className="ms-btn ms-btn-ghost" disabled={busy} onClick={close}>بعداً</button>
          </div>
          {picker}
        </div>
      </MsModal>
    )
  }
  if (later) return null
  return (
    <div className="ms-no-print mb-3 flex flex-wrap items-center gap-3 rounded-xl px-4 py-2.5 text-[12.5px]" role="status" style={{ background: 'var(--ms-accent-soft)', border: '1px solid color-mix(in srgb, var(--ms-accent) 30%, transparent)' }}>
      <Camera size={16} style={{ color: 'var(--ms-accent)' }} aria-hidden />
      <span className="min-w-0 flex-1">هنوز عکس پروفایل ندارید؛ لطفاً زودتر یک عکس بارگذاری کنید تا کنار مأموریت‌های شما نمایش داده شود.</span>
      {error && <span role="alert" style={{ color: 'var(--ms-bad)' }}>{error}</span>}
      <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <ImageUp size={14} aria-hidden />} بارگذاری عکس</button>
      <button className="ms-btn ms-btn-ghost ms-btn-sm" aria-label="بعداً یادآوری کن" title="بعداً (در ورود بعدی دوباره یادآوری می‌شود)" onClick={() => { write(SESSION, LATER); setLater(true) }}><X size={14} aria-hidden /></button>
      {picker}
    </div>
  )
}
