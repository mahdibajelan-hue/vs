import { useEffect, useState } from 'react'
import { Archive, Loader2, Trash2 } from 'lucide-react'
import { Modal } from '../../../components/common/Modal'
import type { UcUser } from '../types'
import { displayName, faNum } from '../lib/format'
import { useUserCenterStore } from '../store/useUserCenterStore'
import { useAuthStore } from '../../../store/useAuthStore'
import { Avatar, StatusBadge, useToast } from './ui'

/** the module a table belongs to, by its name's prefix, for «سابقه در: …» */
const AREA: [RegExp, string][] = [
  [/^(ms|mission)/, 'مأموریت و بازدید'], [/^ofc/, 'دفتر مجری'], [/^la_/, 'تملک اراضی'], [/^im_/, 'مسائل و اقدامات'], [/^rm_/, 'ریسک'],
  [/^(chg|cm)_/, 'مدیریت تغییرات'], [/^fin_/, 'مالی'], [/^est_/, 'برآورد'], [/^mtl_/, 'مصالح'], [/^comp/, 'شایستگی'],
  [/^schedule/, 'زمان‌بندی'], [/^(joints|lines|spools|equipment3d)/, 'پایپینگ و جوش'], [/^daily/, 'گزارش روزانه'],
  [/^(pf_|portfolios|programs)/, 'سبد و برنامه‌ها'], [/^rp_/, 'مسیریابی خط لوله'], [/^(project|projects|master)/, 'پروژه‌ها'],
  [/^organizations/, 'سازمان‌ها'], [/^(rasta|audit|personality|plc|zz)/, 'سایر بخش‌ها'],
]
const areaOf = (tbl: string) => { if (tbl === 'auth.sign_in') return 'ورود و کار در سامانه'; const t = tbl.replace(/^public\./, '').replace(/^auth\./, ''); return AREA.find(([re]) => re.test(t))?.[1] ?? 'سایر بخش‌ها' }

/**
 * «حذف کاربر». A user with no records anywhere is deleted completely (profile and sign-in account). A user with history
 * is removed from the user lists instead: sign-in is closed and admin rights go, while old records keep their name.
 */
export function DeleteUserDialog({ user, onClose, onDeleted }: { user: UcUser; onClose: () => void; onDeleted: () => void }) {
  const userRefs = useUserCenterStore((s) => s.userRefs)
  const deleteUser = useUserCenterStore((s) => s.deleteUser)
  const myId = useAuthStore((s) => s.profile?.id)
  const notify = useToast()
  const [refs, setRefs] = useState<{ tbl: string; n: number }[] | null | undefined>(undefined)
  const [reason, setReason] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const isSelf = user.id === myId
  useEffect(() => { void userRefs(user.id).then(setRefs) }, [user.id, userRefs])

  const areas = [...new Map((refs ?? []).map((r) => [areaOf(r.tbl), 0])).keys()]
  const full = refs !== undefined && refs !== null && refs.length === 0
  const word = 'حذف'
  const canGo = !busy && !isSelf && refs !== undefined && confirm.trim() === word

  const go = async () => {
    setBusy(true)
    const res = await deleteUser(user.id, full ? 'delete' : 'archive', reason)
    setBusy(false)
    if (!res.ok) { notify(res.error ?? 'حذف انجام نشد', 'bad'); return }
    notify(res.warning ?? (full ? `حساب «${displayName(user)}» به‌طور کامل حذف شد` : `«${displayName(user)}» از فهرست کاربران حذف شد و دیگر نمی‌تواند وارد شود`), res.warning ? 'warn' : 'ok')
    onDeleted()
  }

  return (
    <Modal panelClassName="uc-modal" title="حذف کاربر" subtitle={displayName(user)} onClose={() => !busy && onClose()} width="max-w-md" isDirty={!!confirm || !!reason}>
      <div className="uc-root" dir="rtl">
        <div className="mb-4 flex items-center gap-3">
          <Avatar user={user} size={40} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-bold">{displayName(user)}</p>
            <p className="uc-eyebrow truncate" dir="ltr" style={{ textAlign: 'right' }}>{user.email}</p>
          </div>
          <StatusBadge status={user.accountStatus} />
        </div>

        {isSelf ? (
          <p className="rounded-xl px-3 py-2 text-[12.5px] leading-7" style={{ background: 'color-mix(in srgb, var(--uc-warn) 12%, transparent)', color: 'var(--uc-warn)' }}>حساب خودتان را نمی‌توانید حذف کنید.</p>
        ) : refs === undefined ? (
          <p className="uc-eyebrow flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> بررسی سوابق این کاربر در سامانه…</p>
        ) : full ? (
          <div className="rounded-xl p-3 text-[12.5px] leading-7" style={{ background: 'color-mix(in srgb, var(--uc-bad) 9%, transparent)', border: '1px solid color-mix(in srgb, var(--uc-bad) 30%, transparent)' }}>
            <p className="flex items-center gap-2 font-bold" style={{ color: 'var(--uc-bad)' }}><Trash2 size={15} /> حذف کامل</p>
            <p>این کاربر در هیچ بخشی سابقه‌ای ندارد. حساب ورود و مشخصات او به‌طور کامل پاک می‌شود و این کار برگشت ندارد.</p>
          </div>
        ) : (
          <div className="rounded-xl p-3 text-[12.5px] leading-7" style={{ background: 'color-mix(in srgb, var(--uc-warn) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--uc-warn) 30%, transparent)' }}>
            <p className="flex items-center gap-2 font-bold" style={{ color: 'var(--uc-warn)' }}><Archive size={15} /> حذف از فهرست کاربران</p>
            <p>
              {refs === null ? 'سوابق این کاربر خوانده نشد.' : (refs.length === 1 && refs[0].tbl === 'auth.sign_in' ? <>این کاربر پیش‌تر وارد سامانه شده است و ممکن است در بخش‌ها سابقه داشته باشد.</> : <>این کاربر {faNum(refs.filter((r) => r.tbl !== 'auth.sign_in').reduce((a, r) => a + r.n, 0))} سابقه در {areas.filter((a) => a !== 'ورود و کار در سامانه').join('، ')} دارد.</>)} برای اینکه آن سوابق (درخواست‌ها، امضاها، گزارش‌ها) با نام او بمانند، حسابش پاک نمی‌شود؛
              از فهرست کاربران برداشته می‌شود، ورودش بسته می‌شود و دسترسی مدیر سامانه از او گرفته می‌شود. در صورت نیاز می‌توانید بعداً او را بازگردانید.
            </p>
          </div>
        )}

        {!isSelf && refs !== undefined && (
          <>
            <div className="mt-4">
              <label className="uc-label">دلیل حذف</label>
              <input className="uc-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثلاً: پایان همکاری، حساب تکراری، ساخته‌شده به اشتباه" />
            </div>
            <div className="mt-3">
              <label className="uc-label">برای تأیید، کلمهٔ «{word}» را بنویسید</label>
              <input className="uc-input" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="تأیید حذف" />
            </div>
          </>
        )}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button className="uc-btn" disabled={busy} onClick={onClose}>انصراف</button>
          {!isSelf && <button className="uc-btn uc-btn-danger" disabled={!canGo} onClick={() => void go()}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : full ? <Trash2 size={14} /> : <Archive size={14} />} {full ? 'حذف کامل کاربر' : 'حذف از فهرست کاربران'}
          </button>}
        </div>
      </div>
    </Modal>
  )
}
