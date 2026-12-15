import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import type { DirPerson, Proj } from './useMinutesStore'

const norm = (s: string) => s.replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/‌/g, ' ').toLowerCase().trim()
const match = (p: DirPerson, q: string) => !q || norm(`${p.name} ${p.job ?? ''} ${p.org ?? ''}`).includes(norm(q))

/** pick one user of the system (searchable); `allowNone` shows a «—» choice */
export function UserPick({ dir, value, onChange, label, disabled, allowNone = true, placeholder = 'جستجوی نام، سمت یا سازمان…' }: {
  dir: DirPerson[]; value: string | null; onChange: (id: string | null, p?: DirPerson) => void; label: string; disabled?: boolean; allowNone?: boolean; placeholder?: string
}) {
  const users = useMemo(() => dir.filter((p) => p.user_id), [dir])
  const cur = users.find((p) => p.user_id === value)
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', off)
    return () => document.removeEventListener('mousedown', off)
  }, [open])
  const list = users.filter((p) => match(p, q)).slice(0, 60)
  return (
    <div className="mn-pick" ref={box}>
      <button type="button" className="ofc-input mn-pick-btn" aria-label={label} aria-haspopup="listbox" aria-expanded={open} disabled={disabled} onClick={() => { setOpen((o) => !o); setQ('') }}>
        <span className={cur ? '' : 'is-empty'}>{cur ? cur.name : '— انتخاب —'}</span>{cur?.job && <small>{cur.job}</small>}<ChevronDown size={14} aria-hidden />
      </button>
      {open && (
        <div className="mn-pick-pop" role="listbox" aria-label={label}>
          <label className="mn-pick-q"><Search size={14} aria-hidden /><input autoFocus value={q} placeholder={placeholder} onChange={(e) => setQ(e.target.value)} /></label>
          <ul>
            {allowNone && <li><button type="button" onClick={() => { onChange(null); setOpen(false) }}>— بدون انتخاب —</button></li>}
            {list.map((p) => (
              <li key={p.user_id}><button type="button" role="option" aria-selected={p.user_id === value} onClick={() => { onChange(p.user_id, p); setOpen(false) }}>
                <b>{p.name}</b><small>{[p.job, p.org].filter(Boolean).join(' · ')}</small>{p.user_id === value && <Check size={14} aria-hidden />}
              </button></li>
            ))}
            {!list.length && <li className="mn-pick-none">کسی با این نام پیدا نشد</li>}
          </ul>
        </div>
      )}
    </div>
  )
}

/** pick several users (chips) */
export function UsersPick({ dir, value, onChange, label, disabled, exclude = [] }: { dir: DirPerson[]; value: string[]; onChange: (ids: string[]) => void; label: string; disabled?: boolean; exclude?: (string | null)[] }) {
  const name = (id: string) => dir.find((p) => p.user_id === id)?.name ?? '—'
  return (
    <div className="mn-chips">
      {value.map((id) => <span key={id} className="mn-chip">{name(id)}{!disabled && <button type="button" aria-label={`حذف ${name(id)}`} onClick={() => onChange(value.filter((x) => x !== id))}><X size={12} /></button>}</span>)}
      {!disabled && <UserPick dir={dir.filter((p) => p.user_id && !value.includes(p.user_id) && !exclude.includes(p.user_id))} value={null} label={label} allowNone={false}
        onChange={(id) => { if (id) onChange([...value, id]) }} />}
    </div>
  )
}

/** pick projects from the user's own list (toggle chips with search) */
export function ProjectsPick({ all, value, onChange, disabled }: { all: Proj[]; value: string[]; onChange: (ids: string[]) => void; disabled?: boolean }) {
  const [q, setQ] = useState('')
  const list = all.filter((p) => !q || norm(`${p.name} ${p.short_code}`).includes(norm(q)))
  return (
    <div className="mn-projects">
      {all.length > 6 && <label className="mn-pick-q"><Search size={14} aria-hidden /><input value={q} placeholder="جستجوی پروژه…" onChange={(e) => setQ(e.target.value)} aria-label="جستجوی پروژه" /></label>}
      <div className="mn-chips">
        {list.map((p) => {
          const on = value.includes(p.id)
          return <button key={p.id} type="button" className={`mn-proj ${on ? 'is-on' : ''}`} aria-pressed={on} disabled={disabled}
            onClick={() => onChange(on ? value.filter((x) => x !== p.id) : [...value, p.id])}>{on && <Check size={13} aria-hidden />}{p.name}{p.short_code && <small>{p.short_code}</small>}</button>
        })}
        {!all.length && <span className="ofc-hint">پروژه‌ای در دسترس شما نیست.</span>}
      </div>
    </div>
  )
}
