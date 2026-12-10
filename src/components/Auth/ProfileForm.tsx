import { useEffect, useRef, useState } from 'react'
import { Camera, Check, ChevronDown, KeyRound, Loader2, PenLine, User } from 'lucide-react'
import { useAuthStore } from '../../store/useAuthStore'
import { supabase } from '../../lib/supabaseClient'
import { PasswordField } from './AuthGate'
import { SignaturePad } from '../common/SignaturePad'
import { loadMySignature, saveMySignature } from '../../lib/userSignature'
import { cleanSignatureImage, prepareAvatar } from '../../lib/imageTools'

export function ProfileForm({ mode, onSaved }: { mode: 'forced' | 'edit'; onSaved?: () => void }) {
  const profile = useAuthStore((s) => s.profile)
  const refreshProfile = useAuthStore((s) => s.refreshProfile)
  const updatePassword = useAuthStore((s) => s.updatePassword)

  const [fullName, setFullName] = useState(profile?.fullName ?? '')
  const [positionTitle, setPositionTitle] = useState(profile?.positionTitle ?? '')
  const [phone, setPhone] = useState(profile?.phone ?? '')
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl ?? '')
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passError, setPassError] = useState('')
  const [passInfo, setPassInfo] = useState('')
  const [savingPass, setSavingPass] = useState(false)
  const [passOpen, setPassOpen] = useState(false)

  // Sample signature — printed under the user's mission reports. Saved on its own (not part of «ذخیره تغییرات»).
  const [signature, setSignature] = useState<string | null>(null)
  const [signatureLoaded, setSignatureLoaded] = useState(false)
  const [savingSignature, setSavingSignature] = useState(false)
  const [signatureError, setSignatureError] = useState('')
  useEffect(() => {
    loadMySignature().then(async (s) => {
      setSignature(s)
      setSignatureLoaded(true)
      // A signature saved by an older version may carry black blocks around it (transparent margins flattened to black):
      // repair it once and save the clean copy so new reports are signed with it.
      if (s) {
        try {
          const cleaned = await cleanSignatureImage(s)
          if (cleaned) {
            await saveMySignature(cleaned)
            setSignature(cleaned)
          }
        } catch {
          /* leave the stored image as is */
        }
      }
    })
  }, [])

  if (!profile) return null

  const handleSignature = async (png: string) => {
    setSavingSignature(true)
    setSignatureError('')
    try {
      await saveMySignature(png)
      setSignature(png)
    } catch (e) {
      setSignatureError(e instanceof Error ? e.message : 'ثبت امضا انجام نشد')
    }
    setSavingSignature(false)
  }

  const handleAvatarPick = async (file: File) => {
    setUploading(true)
    setError('')
    let body: Blob = file
    try {
      // Square crop without black/transparent borders, 320 px, flattened on white (~30 KB).
      body = await prepareAvatar(file)
    } catch {
      /* undecodable (e.g. HEIC in an old browser): upload the original */
    }
    const processed = body !== file
    const path = `${profile.id}/avatar.${processed ? 'jpg' : file.name.split('.').pop() ?? 'jpg'}`
    const { error: upErr } = await supabase.storage.from('avatars').upload(path, body, { upsert: true, contentType: processed ? 'image/jpeg' : file.type })
    setUploading(false)
    if (upErr) {
      setError('خطا در آپلود عکس — ' + upErr.message)
      return
    }
    const { data } = supabase.storage.from('avatars').getPublicUrl(path)
    setAvatarUrl(`${data.publicUrl}?t=${Date.now()}`)
  }

  const submit = async () => {
    if (!fullName.trim() || !positionTitle.trim()) {
      setError('نام و سمت را وارد کنید')
      return
    }
    setSaving(true)
    setError('')
    const { error: err } = await supabase
      .from('profiles')
      .update({
        full_name: fullName.trim(),
        position_title: positionTitle.trim(),
        phone: phone.trim(),
        avatar_url: avatarUrl,
        profile_completed: true,
      })
      .eq('id', profile.id)
    setSaving(false)
    if (err) {
      setError('خطا در ذخیره — ' + err.message)
      return
    }
    await refreshProfile()
    onSaved?.()
  }

  const submitPassword = async () => {
    setPassError('')
    setPassInfo('')
    if (newPassword.length < 6) {
      setPassError('رمز عبور باید حداقل ۶ کاراکتر باشد')
      return
    }
    if (newPassword !== confirmPassword) {
      setPassError('رمز عبور و تکرار آن یکسان نیستند')
      return
    }
    setSavingPass(true)
    const res = await updatePassword(newPassword)
    setSavingPass(false)
    if (!res.ok) {
      setPassError(res.error ?? 'خطا در تغییر رمز عبور')
      return
    }
    setPassInfo('رمز عبور با موفقیت تغییر کرد')
    setNewPassword('')
    setConfirmPassword('')
    setPassOpen(false)
  }

  const initials = (fullName || profile.fullName || '').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('')
  return (
    <div className="pf space-y-4">
      {/* photo: a round frame with a coloured ring; the camera badge says it can be changed */}
      <div className="flex flex-col items-center gap-1.5">
        <button type="button" onClick={() => fileRef.current?.click()} className="pf-avatar" aria-label={avatarUrl ? 'تغییر عکس' : 'افزودن عکس'}>
          <span className="pf-avatar-in">
            {avatarUrl ? <img src={avatarUrl} alt="" /> : initials ? <b>{initials}</b> : <User size={30} aria-hidden />}
          </span>
          <span className="pf-avatar-cam" aria-hidden>{uploading ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}</span>
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleAvatarPick(f); e.target.value = '' }} />
        <p className="text-[11px] text-muted">{avatarUrl ? 'تغییر عکس' : 'افزودن عکس (اختیاری)'}</p>
      </div>

      <section className="pf-card">
        <label className="pf-field">
          <span>نام و نام خانوادگی <i>*</i></span>
          <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="input" placeholder="مثلاً مهدی باجلان" />
        </label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="pf-field">
            <span>سمت در پروژه <i>*</i></span>
            <input value={positionTitle} onChange={(e) => setPositionTitle(e.target.value)} className="input" placeholder="مثلاً ناظر کارگاهی" />
          </label>
          <label className="pf-field">
            <span>شماره تماس</span>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="input" placeholder="09xxxxxxxxx" dir="ltr" inputMode="tel" />
          </label>
        </div>
      </section>

      <section className="pf-card pf-card-sign">
        <p className="pf-card-title"><PenLine size={14} aria-hidden /> امضای نمونه</p>
        <p className="text-[11px] leading-5 text-muted">پای فرم‌ها و گزارش‌هایی که امضا می‌کنید درج می‌شود؛ فقط خودتان آن را می‌بینید.</p>
        {signatureLoaded ? <SignaturePad value={signature} onSave={handleSignature} saving={savingSignature} /> : <Loader2 size={14} className="animate-spin text-muted" />}
        {signatureError && <p className="text-xs text-red-400">{signatureError}</p>}
      </section>

      {error && <p className="text-xs text-red-400">{error}</p>}
      <button onClick={submit} disabled={saving} className="pf-primary">
        {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
        {mode === 'forced' ? 'ذخیره و ادامه' : 'ذخیره تغییرات'}
      </button>

      {/* the password was already chosen at the first sign-in: changing it stays one tap away, folded */}
      <div className="pf-pass">
        <button type="button" className="pf-pass-toggle" aria-expanded={passOpen} onClick={() => setPassOpen(!passOpen)}>
          <KeyRound size={14} aria-hidden /> تغییر رمز عبور <ChevronDown size={14} className={passOpen ? 'rotate-180' : ''} aria-hidden />
        </button>
        {passOpen && (
          <div className="space-y-3 pt-3">
            <PasswordField label="رمز عبور جدید" value={newPassword} onChange={setNewPassword} placeholder="حداقل ۶ کاراکتر" />
            <PasswordField label="تکرار رمز عبور جدید" value={confirmPassword} onChange={setConfirmPassword} />
            {passError && <p className="text-xs text-red-400">{passError}</p>}
            <button onClick={submitPassword} disabled={savingPass || !newPassword} className="w-full rounded-xl border px-5 py-2.5 text-sm font-medium text-secondary hover:bg-white/5 disabled:opacity-50 transition-colors" style={{ borderColor: 'var(--border-soft)' }}>
              {savingPass ? 'در حال ذخیره...' : 'ثبت رمز جدید'}
            </button>
          </div>
        )}
        {passInfo && <p className="pt-2 text-xs text-green-500">{passInfo}</p>}
      </div>
    </div>
  )
}
