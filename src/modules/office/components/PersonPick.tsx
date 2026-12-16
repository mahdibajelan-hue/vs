import { useMemo } from 'react'
import { useOfficeStore } from '../store/useOfficeStore'
import { UserPick } from '../minutes/pickers'
import type { DirPerson } from '../minutes/useMinutesStore'

/** a user of the system, searched by name, position or organisation (chair, secretary) */
export function PersonPick({ value, onChange, label, disabled }: { value: string | null; onChange: (id: string | null, name: string | null) => void; label: string; disabled?: boolean }) {
  const directory = useOfficeStore((s) => s.directory)
  const dir = useMemo<DirPerson[]>(() => directory.map((d) => ({ user_id: d.user_id, name: d.name, job: d.job, org: d.org, phone: d.phone })), [directory])
  return <UserPick dir={dir} label={label} value={value} disabled={disabled} onChange={(id, p) => onChange(id, p?.name ?? (id ? dir.find((x) => x.user_id === id)?.name ?? null : null))} placeholder="نام، سمت یا سازمان را بنویسید…" />
}
