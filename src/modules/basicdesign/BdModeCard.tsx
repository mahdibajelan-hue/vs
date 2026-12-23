import { useState } from 'react'
import { ListChecks, MessagesSquare } from 'lucide-react'
import { useExecutionStore } from '../execution/store/useExecutionStore'
import type { BdMode } from './bdFlow'
import './basicdesign.css'
import { W, WT, streamPatch, streamSettings } from './words'

const MODES: { k: BdMode; icon: typeof ListChecks; title: string; text: string }[] = WT([
  { k: 'status', icon: ListChecks, title: 'فقط ثبت وضعیت', text: 'کامنت‌ها بیرون از سامانه رد و بدل می‌شوند. مشاور طراح یا کارفرما وضعیت هر مدرک را وارد می‌کند و با تأیید کارفرما وزن آن می‌نشیند. پیوست فایل اختیاری است.' },
  { k: 'comments', icon: MessagesSquare, title: 'گردش کامل با کامنت', text: 'فایل هر مدرک همراه ترانسمیتال بارگذاری می‌شود. کارفرما در سامانه کامنت می‌گذارد و وضعیت را تعیین می‌کند، و مشاور طراح به هر کامنت پاسخ می‌دهد.' },
])

/** how the employer reviews the documents of this project; a transmittal keeps the mode it was issued in */
export function BdModeCard({ projectId, can }: { projectId: string; can: boolean }) {
  const ex = useExecutionStore()
  const mode: BdMode = streamSettings(ex.settings(projectId)).bdMode === 'comments' ? 'comments' : 'status'
  const [msg, setMsg] = useState('')
  const pick = async (k: BdMode) => { if (k !== mode) setMsg(await ex.saveSettings(projectId, streamPatch({ bdMode: k })) ? 'ذخیره شد؛ ترانسمیتال‌های بعدی با این روش صادر می‌شوند.' : 'ذخیره نشد.') }
  return (
    <fieldset className="im-card bd-modes" disabled={!can}>
      <legend className="sr-only">روش بررسی مدارک</legend>
      <h2>{W('روش بررسی مدارک توسط کارفرما')}</h2>
      <div>
        {MODES.map((m) => (
          <label key={m.k} className={mode === m.k ? 'on' : undefined}>
            <input type="radio" name="bd-mode" checked={mode === m.k} onChange={() => void pick(m.k)} />
            <m.icon size={18} aria-hidden /><b>{m.title}</b><span>{m.text}</span>
          </label>
        ))}
      </div>
      <p className="im-helper" role="status" style={{ margin: 0 }}>{msg || (can ? 'هر ترانسمیتال تا پایان با همان روشی بررسی می‌شود که با آن صادر شده است.' : 'تغییر روش بررسی با مدیر پروژه است.')}</p>
    </fieldset>
  )
}
