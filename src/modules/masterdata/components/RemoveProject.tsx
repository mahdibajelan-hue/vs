import { useState } from 'react'
import { supabase } from '../../../lib/supabaseClient'
import { useMasterDataStore } from '../store/useMasterDataStore'
import type { MasterProject } from '../types'
import { faNum } from './md'

/** Taking a project off: one that holds records is archived; only an empty one (made by mistake) is deleted, after its code is typed. */
export function RemoveProject({ project }: { project: MasterProject }) {
  const update = useMasterDataStore((s) => s.updateProject), remove = useMasterDataStore((s) => s.deleteProject)
  const [held, setHeld] = useState<{ tables: number; rows: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')
  const code = project.projectCode || project.officialName
  const look = async () => {
    setBusy(true); setError('')
    const { data, error: e } = await supabase.rpc('md_project_records', { p_project: project.id })
    setBusy(false)
    if (e) setError('سوابق پروژه خوانده نشد؛ دوباره تلاش کنید.')
    else setHeld(data as { tables: number; rows: number })
  }
  if (!held) return <div><button className="md-btn md-btn-sm md-btn-ghost md-btn-danger" style={{ borderColor: 'transparent' }} disabled={busy} onClick={() => void look()}>{busy ? 'در حال شمارش سوابق…' : 'بایگانی یا حذف پروژه'}</button>{error && <p role="alert" className="text-[12.5px] text-red-400">{error}</p>}</div>
  return (
    <div className="flex flex-col gap-2 text-[13px]" role="group" aria-label="بایگانی یا حذف پروژه">
      {held.rows > 0
        ? <p>این پروژه {faNum(held.rows)} سابقه در {faNum(held.tables)} بخش دارد و حذف نمی‌شود. با بایگانی، همهٔ سوابق می‌ماند و وضعیت پروژه «بایگانی‌شده» می‌شود.</p>
        : <label className="flex flex-col gap-1">این پروژه هیچ سابقه‌ای ندارد. برای حذف، «{code}» را بنویسید.<input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} /></label>}
      <div className="flex gap-2">
        {held.rows > 0
          ? <button className="md-btn md-btn-sm" disabled={busy || project.status === 'archived'} onClick={async () => { setBusy(true); await update(project.id, { status: 'archived' }); setBusy(false); setHeld(null) }}>{project.status === 'archived' ? 'بایگانی شده است' : 'بایگانی پروژه'}</button>
          : <button className="md-btn md-btn-sm md-btn-danger" disabled={busy || typed.trim() !== code.trim()} onClick={async () => { setBusy(true); if (!(await remove(project.id))) setBusy(false) }}>حذف پروژهٔ خالی</button>}
        <button className="md-btn md-btn-sm md-btn-ghost" onClick={() => { setHeld(null); setTyped('') }}>انصراف</button>
      </div>
    </div>
  )
}
